import type { EngineInterface } from 'claude-code'

const LOOK_FIRST = 'It became ready just now. Have a look first, then'

export const TOO_SOON = `${LOOK_FIRST} type /factory approve again.`

export const PRESSED_TOO_SOON = `${LOOK_FIRST} press Approve again.`

/** How soon after becoming ready an approval must have been sent before it. */
const TOO_SOON_MS = 3000

const KEY = { plugin: 'factory', key: 'readied' } as const

/** Notes that a station has just become ready for the person. */
export async function noteReady($: EngineInterface): Promise<void> {
  await $.state.set(KEY, { at: await $.clock.now(), isTurnOver: false })
}

/**
 * Notes that approving the brief made the design ready: a second approve sent
 * with the first comes at once, from a keyboard too, and waits for no turn.
 */
export async function noteReadyByApprove($: EngineInterface): Promise<void> {
  const at = await $.clock.now()

  await $.state.set(KEY, { at, isTurnOver: true, isByApprove: true })
}

/** Counts from the end of the turn, when what waited for it is run. */
export async function noteTurnEnd($: EngineInterface): Promise<void> {
  const { value } = await $.state.get(KEY)

  if (value && !value.isTurnOver) {
    await $.state.set(KEY, { at: await $.clock.now(), isTurnOver: true })
  }
}

/** The milliseconds left in which an approval still comes too soon. */
export async function tooSoonFor($: EngineInterface): Promise<number> {
  const { value } = await $.state.get(KEY)

  return value ? value.at + TOO_SOON_MS - (await $.clock.now()) : 0
}

/**
 * Whether a station became ready too short a while ago to be looked at;
 * with `isByApprove`, only where approving the brief made it so.
 */
export async function isJustReady(
  $: EngineInterface,
  isByApprove = false,
): Promise<boolean> {
  const { value } = await $.state.get(KEY)

  if (!value || (isByApprove && !value.isByApprove)) return false

  return (await tooSoonFor($)) > 0
}
