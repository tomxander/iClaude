import type { EngineInterface } from 'claude-code'

/** How soon after becoming ready an approval must have been sent before it. */
const TOO_SOON_MS = 3000

const KEY = { plugin: 'factory', key: 'readied' } as const

/** Notes that a station has just become ready for the person. */
export async function noteReady($: EngineInterface): Promise<void> {
  await $.state.set(KEY, { at: await $.clock.now(), isTurnOver: false })
}

/** Counts from the end of the turn, when what waited for it is run. */
export async function noteTurnEnd($: EngineInterface): Promise<void> {
  const { value } = await $.state.get(KEY)

  if (value && !value.isTurnOver) {
    await $.state.set(KEY, { at: await $.clock.now(), isTurnOver: true })
  }
}

/** Whether a station became ready too short a while ago to be looked at. */
export async function isJustReady($: EngineInterface): Promise<boolean> {
  const { value } = await $.state.get(KEY)

  return value !== undefined && (await $.clock.now()) - value.at < TOO_SOON_MS
}
