import type { EngineInterface } from 'claude-code'

import { readLine } from '../line/keep'
import { keepThrough, placeOf } from '../line/place'

/**
 * Runs EnterWorktree. A line goes with the session, whatever git says of the
 * folder it arrives in; without one the move is the session's own affair.
 */
export async function moveWithLine<T>(
  $: EngineInterface,
  run: () => Promise<T>,
): Promise<T> {
  const left = await placeOf($).catch(() => null)

  if (!left || left.isLost) return keepThrough($, null, run)

  const { kind } = await readLine($, left)

  return kind === 'none' ? run() : keepThrough($, left, run)
}
