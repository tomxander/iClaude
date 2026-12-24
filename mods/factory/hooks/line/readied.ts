import type { EngineInterface } from 'claude-code'

const LOOK_FIRST = 'Have a look first, then'

const READY_NOW = 'It became ready just now.'

export const TOO_SOON = `${READY_NOW} ${LOOK_FIRST} type /factory approve again.`


/** How soon after becoming ready an approval must have been sent before it. */
const TOO_SOON_MS = 3000

const KEY = { plugin: 'factory', key: 'readied' } as const
const ACCEPTED = { plugin: 'factory', key: 'accepted' } as const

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

/** Notes that a button accepted files: Approve is now drawn in its place. */
export async function noteAccepted($: EngineInterface): Promise<void> {
  await $.state.set(ACCEPTED, await $.clock.now())
}

/** The milliseconds left of the hold that began `at`; 0 or less once over. */
async function leftSince(
  $: EngineInterface,
  at: number | undefined,
): Promise<number> {
  return at === undefined ? 0 : at + TOO_SOON_MS - (await $.clock.now())
}

/**
 * Why a press of Approve comes too soon to be meant, and for how many
 * milliseconds still; undefined where it does not.
 */
export async function pressedTooSoon(
  $: EngineInterface,
): Promise<{ text: string; ms: number } | undefined> {
  const readied = await leftSince($, (await $.state.get(KEY)).value?.at)
  const accepted = await leftSince($, (await $.state.get(ACCEPTED)).value)
  const ms = Math.max(readied, accepted)

  if (ms <= 0) return undefined

  const why = readied > 0 ? READY_NOW : 'You accepted files just now.'

  return { text: `${why} ${LOOK_FIRST} press Approve again.`, ms }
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

  return (await leftSince($, value.at)) > 0
}
