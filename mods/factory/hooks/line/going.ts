import type { EngineInterface } from 'claude-code'

import type { Going, Station } from '../../types'

const KEY = { plugin: 'factory', key: 'going' } as const

/**
 * How long after a turn a prompt that waited for its end may take to begin:
 * the person's own hooks see it first, and may run for half a minute.
 */
const BEGINS_WITHIN_MS = 60_000

/** Notes that Claude is being asked something; answers what names the asking. */
export async function noteAsked(
  $: EngineInterface,
  station: Station,
  asked: Pick<Going, 'what' | 'typed'>,
): Promise<string> {
  const id = crypto.randomUUID()

  await $.state.set(KEY, { ...asked, id, station, is: 'asked' })

  return id
}

/**
 * Notes that Claude was never set going, unless it was asked something else
 * since. A turn that began meanwhile was another's.
 */
export async function noteMissed($: EngineInterface, id: string): Promise<void> {
  const { value, version } = await $.state.get(KEY)

  if (value?.id === id) {
    await $.state.set(KEY, { ...value, is: 'missed' }, { ifVersion: version })
  }
}

/** Notes that the prompt was taken: it runs, or it is in the queue. */
export async function noteTaken($: EngineInterface, id: string): Promise<void> {
  const { value, version } = await $.state.get(KEY)

  if (value?.id === id && value.is === 'asked') {
    await $.state.set(KEY, { ...value, isTaken: true }, { ifVersion: version })
  }
}

/** Notes that Claude is at work: what was missed is behind it. */
export async function noteBegun($: EngineInterface): Promise<void> {
  const { value } = await $.state.get(KEY)

  if (value) await $.state.set(KEY, { ...value, is: 'begun' })
}

/**
 * Looks, a good while after a turn, whether what waited for its end began. The
 * prompt of a typed command counts as taken once it is in the queue, and
 * Escape empties that without a word. One not answered yet is on its way
 * still, however long that takes: its own answer tells what became of it.
 */
export async function lookForBegun($: EngineInterface): Promise<void> {
  const { value } = await $.state.get(KEY)

  if (value?.is !== 'asked') return

  $.clock.after(BEGINS_WITHIN_MS, () => {
    void $.state
      .get(KEY)
      .then(({ value: now }) =>
        now?.id === value.id && now.is === 'asked' && now.isTaken
          ? noteMissed($, value.id)
          : undefined,
      )
      .catch(() => undefined)
  })
}

/** Forgets it: with the line as it was, or, by `what`, once it is settled. */
export async function forgetGoing(
  $: EngineInterface,
  what?: Going['what'],
): Promise<void> {
  const { value } = await $.state.get(KEY)

  if (value && (what === undefined || value.what === what)) {
    await $.state.set(KEY, null)
  }
}

/**
 * Whether Claude is at work: in a turn of the main conversation, or with one of
 * the factory's own agents, which go on beside it after a turn has ended.
 */
export async function isClaudeAtWork($: EngineInterface): Promise<boolean> {
  const { value: turn } = await $.state.get({ plugin: 'factory', key: 'turn' })

  if (turn?.isRunning) return true

  const agents = await $.agent.list().catch(() => [])

  return agents.some(
    ({ type, status }) => type.startsWith('factory:') && status === 'running',
  )
}
