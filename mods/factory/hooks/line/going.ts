import type { EngineInterface } from 'claude-code'

import type { Going, Line, Station, Wish } from '../../types'

const KEY = { plugin: 'factory', key: 'going' } as const
const TURN = { plugin: 'factory', key: 'turn' } as const

/** What Claude is asked, and what the person can type for it. */
export type Asked = Pick<Going, 'what' | 'typed' | 'wish'>

/** What the person wants of the design and Claude has not begun with. */
export const isWaiting = (going: Going | null | undefined): boolean =>
  going?.wish !== undefined && going.is === 'asked'

/** The same, or what Claude is at work on in the turn that runs. */
export const isWished = (
  going: Going | null | undefined,
  isRunning: boolean,
): going is Going & { wish: Wish } =>
  going?.wish !== undefined &&
  (going.is === 'asked' || (going.is === 'begun' && isRunning))

/** Why a design with a wish of the person's open can't be approved. */
export const notMadeYet = ({ what }: Wish): string =>
  `Claude has not made ${what} yet. Approve the design once it is done.`

/** The wish that keeps the design from being approved, or undefined. */
export async function openWish(
  $: EngineInterface,
): Promise<Wish | undefined> {
  const { value: going } = await $.state.get(KEY)
  const { value: turn } = await $.state.get(TURN)

  return isWished(going, turn?.isRunning === true) ? going.wish : undefined
}

/**
 * How long after a turn a prompt that waited for its end may take to begin:
 * the person's own hooks see it first, and may run for half a minute.
 */
const BEGINS_WITHIN_MS = 60_000

/** Notes that Claude is being asked something; answers what names the asking. */
export async function noteAsked(
  $: EngineInterface,
  station: Station,
  asked: Asked,
): Promise<string> {
  const id = crypto.randomUUID()
  const { value: turn } = await $.state.get(TURN)

  await $.state.set(KEY, {
    ...asked,
    id,
    station,
    is: 'asked',
    turn: turn?.count ?? 0,
  })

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

/**
 * Notes that the prompt was taken: it runs, or it is in the queue. Answers
 * whether a wish began so, in a turn whose words did not tell.
 */
export async function noteTaken(
  $: EngineInterface,
  id: string,
): Promise<boolean> {
  const { value, version } = await $.state.get(KEY)

  if (value?.id !== id || value.is !== 'asked') return false

  await $.state.set(KEY, { ...value, isTaken: true }, { ifVersion: version })

  const { value: turn } = await $.state.get(TURN)

  return (
    value.wish !== undefined &&
    turn?.isRunning === true &&
    turn.count > value.turn
  )
}

/**
 * Whether the turn that begins with `text` is that of what was asked last. A
 * wish is told from what else waited: another prompt may go before it.
 */
export async function isTurnOfAsked(
  $: EngineInterface,
  text: string,
): Promise<boolean> {
  const { value } = await $.state.get(KEY)

  return (
    value !== undefined &&
    value !== null &&
    (value.wish === undefined ||
      value.isTaken === true ||
      text.includes(value.wish.sent))
  )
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

/** Forgets what the line as it was left behind; not a wish still to be made. */
export async function forgetWithLine(
  $: EngineInterface,
  line: Line | null,
): Promise<void> {
  const { value } = await $.state.get(KEY)

  if (!isWaiting(value) || line?.station !== value?.station) {
    await forgetGoing($)
  }
}

/** Forgets it: all of it, or, by `what`, once it is settled. */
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
  const { value: turn } = await $.state.get(TURN)

  if (turn?.isRunning) return true

  const agents = await $.agent.list().catch(() => [])

  return agents.some(
    ({ type, status }) => type.startsWith('factory:') && status === 'running',
  )
}
