import type { EngineInterface } from 'claude-code'

import type { Going, Held, Line, Station, Wish } from '../../types'
import { noteJudgeTaken } from './critique'

const KEY = { plugin: 'factory', key: 'going' } as const
const TURN = { plugin: 'factory', key: 'turn' } as const
const HELD = { plugin: 'factory', key: 'held' } as const

/** What Claude is asked, and what the person can type for it. */
export type Asked = Pick<Going, 'what' | 'typed' | 'wish'> & {
  id?: string // where who asks notes it too
}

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

/** Of what is asked, that which changes nothing of the design and holds up nothing. */
export const isAside = (what: string | undefined): boolean =>
  what === 'browser' || what === 'critique'

/** Why a design with a wish of the person's open can't be approved. */
export const notMadeYet = ({ what }: Wish): string =>
  `Claude has not made ${what} yet. Approve the design once it is done.`

/** The wish that keeps the design from being approved, or undefined. */
export async function openWish(
  $: EngineInterface,
): Promise<Wish | undefined> {
  const { value: going } = await $.state.get(KEY)

  // As the panes tell it: the designer goes on beside a turn that has ended.
  return isWished(going, await isClaudeAtWork($)) ? going.wish : undefined
}

/** Notes that Claude is being asked something; answers what names the asking. */
export async function noteAsked(
  $: EngineInterface,
  station: Station,
  asked: Asked,
): Promise<string> {
  const id = asked.id ?? crypto.randomUUID()
  const { value: turn } = await $.state.get(TURN)
  const { value: before } = await $.state.get(KEY)

  // Asked anew, or something else instead: the first try is not to be heard of.
  if (before?.is === 'missed') await letGo($, before.id)

  await $.state.set(KEY, {
    ...asked,
    id,
    station,
    is: 'asked',
    turn: turn?.count ?? 0,
  })

  return id
}

/** Keeps what Claude is to be told until the turn of what was asked begins. */
export async function hold(
  $: EngineInterface,
  held: Omit<Held, 'turn'>,
): Promise<void> {
  const { value: turn } = await $.state.get(TURN)

  for (;;) {
    const { value = [], version } = await $.state.get(HELD)
    const { isSet } = await $.state.set(
      HELD,
      [...value, { ...held, turn: turn?.count ?? 0 }],
      { ifVersion: version },
    )

    if (isSet) return
  }
}

/** Takes what was held for `id`, for one alone to tell it. */
export async function letGo(
  $: EngineInterface,
  id: string,
): Promise<Held | undefined> {
  for (;;) {
    const { value = [], version } = await $.state.get(HELD)
    const held = value.find(each => each.id === id)

    if (!held) return undefined

    const { isSet } = await $.state.set(
      HELD,
      value.filter(each => each.id !== id),
      { ifVersion: version },
    )

    if (isSet) return held
  }
}

/** All that is held for prompts that wait. */
export async function allHeld($: EngineInterface): Promise<Held[]> {
  return (await $.state.get(HELD)).value ?? []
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
 * whether its turn began without being told, for its words were changed.
 */
export async function noteTaken(
  $: EngineInterface,
  id: string,
): Promise<boolean> {
  await noteJudgeTaken($, id)

  const { value, version } = await $.state.get(KEY)
  const isAsked = value?.id === id && value.is === 'asked'

  if (isAsked) {
    await $.state.set(KEY, { ...value, isTaken: true }, { ifVersion: version })
  }

  const { value: turn } = await $.state.get(TURN)
  const held = (await allHeld($)).find(each => each.id === id)
  const since = held?.turn ?? (isAsked && value.wish ? value.turn : undefined)

  return (
    since !== undefined && turn?.isRunning === true && turn.count > since
  )
}

/** Notes that Claude is at work: what was missed is behind it. */
export async function noteBegun($: EngineInterface): Promise<void> {
  const { value } = await $.state.get(KEY)

  if (value) await $.state.set(KEY, { ...value, is: 'begun' })
}

/**
 * Forgets what the line as it was left behind; not a wish still to be made or a
 * critique still to begin, nor that one was dropped, which the person is to
 * hear of.
 */
export async function forgetWithLine(
  $: EngineInterface,
  line: Line | null,
): Promise<void> {
  const { value } = await $.state.get(KEY)

  // What changes nothing of the design is as true of the line as it is now.
  const isOpen =
    (value?.wish !== undefined || isAside(value?.what)) && value?.is !== 'begun'

  if (!isOpen || line?.station !== value?.station) {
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

  try {
    const agents = await $.agent.list()

    return agents.some(
      ({ type, status }) => type.startsWith('factory:') && status === 'running',
    )
  } catch {
    // Not known, which is taken for none.
    return false
  }
}
