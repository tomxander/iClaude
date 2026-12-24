import type { EngineInterface } from 'claude-code'

import { keepThrough } from '../line/place'
import { prepare } from './watch'

/**
 * Runs EnterWorktree. A line goes with the session, whatever git says of the
 * folder it arrives in, and the files there are taken as they are.
 */
export async function moveWithLine<T>(
  $: EngineInterface,
  run: () => Promise<T>,
): Promise<T> {
  const ran = await keepThrough($, run)

  await prepare($).catch(() => undefined)

  return ran
}
