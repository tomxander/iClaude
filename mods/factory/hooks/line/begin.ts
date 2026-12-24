import type { EngineInterface } from 'claude-code'

import { moveLine, withoutLine } from './act'
import { isTurnOfAsked, isWaiting, noteBegun } from './going'
import { reviseStation } from './moves'
import { placeOf } from './place'

/**
 * Notes that Claude begins with what it was asked last. A wish may have waited
 * for a turn that handed the design over: then the design is at work again.
 */
export async function beginWish($: EngineInterface): Promise<void> {
  const { value: going } = await $.state.get({
    plugin: 'factory',
    key: 'going',
  })

  if (isWaiting(going)) {
    await moveLine($, await placeOf($), withoutLine, line =>
      line.station === 'design' ? reviseStation(line) : { refused: '' },
    ).catch(() => undefined)
  }

  await noteBegun($)
}

/** Does that where the turn that begins with `text` is the one. */
export async function beginTurn(
  $: EngineInterface,
  text: string,
): Promise<void> {
  if (await isTurnOfAsked($, text)) await beginWish($)
}
