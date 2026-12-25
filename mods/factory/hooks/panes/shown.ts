import type { EngineInterface } from 'claude-code'

import type { Place } from '../../types'
import { screenNames } from '../docs/files'
import { isElsewhere } from '../line/change-design'
import { variantsIn } from '../line/design-acts'
import { judgingNow } from '../line/critique'
import { isClaudeAtWork } from '../line/going'
import type { Kept } from '../line/keep'
import { ownTry } from '../line/tried'
import type { Shown } from './content'

/**
 * What the panes say of a line. Reading it has a pane drawn again as the
 * strays, a press or Claude's turns change.
 */
export async function shownOf(
  $: EngineInterface,
  { home }: Place,
  kept: Kept & { kind: 'line' },
): Promise<Shown> {
  const { value: strays = { paths: [], isWatchOff: false } } =
    await $.state.get({ plugin: 'factory', key: 'strays' })
  const { value: unchecked } = await $.state.get({
    plugin: 'factory',
    key: 'unchecked',
  })
  const { value: pressed } = await $.state.get({
    plugin: 'factory',
    key: 'pressed',
  })
  const { value: going } = await $.state.get({
    plugin: 'factory',
    key: 'going',
  })

  const { station, status } = kept.line
  // The person's own change has it at work, and nobody else.
  const isOwnTry = (await ownTry($, home, kept)) !== undefined

  return {
    kept,
    screens: (await screenNames($, home).catch(() => [])).length,
    strays,
    unchecked:
      kept.line.station === 'design' &&
      unchecked?.systemVersion === kept.line.systemVersion
        ? unchecked.text
        : undefined,
    ignored:
      kept.line.station === 'design' &&
      unchecked?.systemVersion === kept.line.systemVersion
        ? unchecked.ignored
        : undefined,
    pressed,
    isRunning: await isClaudeAtWork($),
    isElsewhere:
      station === 'design' && !isOwnTry && (await isElsewhere($, kept.line)),
    undecided:
      station === 'design' && status.design === 'ready'
        ? await variantsIn($, home)
        : [],
    isOwnTry,
    judging: await judgingNow($),
    going: going?.station === kept.line.station ? going : undefined,
  }
}
