import type { EngineInterface, PromptOrigin } from 'claude-code'

import type { StateName, View } from '../../types'
import { STATES } from '../docs/flows'
import { quoted } from '../guide/unseen'
import { withoutLine } from '../line/act'
import { isPerson } from '../line/command'
import { readLine } from '../line/keep'
import { placeOf } from '../line/place'
import { screensInOrder } from './screens-tab'
import { OPENS_AT_DESIGN } from './studio'
import { showPane, togglePane } from './toggle'
import { look } from './view'

const NO_LINE =
  'The studio needs a factory line for now. Start one with your app idea, like this: /factory a tip calculator for groups of friends'

const NO_SCREENS =
  'There are no screens to look at yet. Claude is making the design.'

const SHOWN = 'Studio shown. /studio hides it.'

/** Tabs that are to come. */
const TO_COME: Record<string, string> = { system: 'System', critique: 'Critique' }

const WIDTHS: Record<string, View['width']> = { phone: 390, desktop: 1440 }

const isState = (word: string): word is StateName =>
  (STATES as readonly string[]).includes(word)

/**
 * What the words after `/studio` have it show: a tab, or a screen, a state and
 * a width in any order. A screen's name goes before what else it may mean.
 */
function wordsMean(
  args: string,
  screens: string[],
): { change: Partial<View> } | { refused: string } {
  const words = args.trim().split(/\s+/).filter(Boolean)
  const [first = ''] = words
  let change: Partial<View> = {}

  if (words.length === 1 && (first === 'screens' || first === 'flows')) {
    return { change: { tab: first } }
  }

  for (const word of words) {
    if (screens.includes(word)) change = { ...change, screen: word }
    else if (word in WIDTHS) change = { ...change, width: WIDTHS[word]! }
    else if (isState(word)) change = { ...change, state: word }
    else if (word in TO_COME) {
      return {
        refused: `The studio has no ${TO_COME[word]} tab yet. Type /studio screens or /studio flows.`,
      }
    } else {
      return {
        refused: `There is no ${quoted(word)} in the studio. Type /studio screens, /studio flows, or a screen: ${screens.join(', ') || 'there are none yet'}.`,
      }
    }
  }

  return { change: words.length === 0 ? {} : { tab: 'screens', ...change } }
}

/** Shows, hides or turns the studio, for the person's own command alone. */
export async function runStudio(
  $: EngineInterface,
  args: string,
  origin: PromptOrigin,
): Promise<string> {
  const place = await placeOf($)
  const kept = await readLine($, place)

  if (kept.kind === 'none') return NO_LINE
  if (kept.kind === 'damaged') return withoutLine(kept)
  if (kept.line.station === 'brief') return OPENS_AT_DESIGN

  const screens = await screensInOrder($, place.home)
  const meant = wordsMean(args.toLowerCase(), screens)

  if ('refused' in meant) return meant.refused

  const inText =
    screens.length === 0
      ? NO_SCREENS
      : `The studio can't be shown here. The screens open in a browser:\n${screens
          .map(name => `${place.home}/.factory/design/screens/${name}.html`)
          .join('\n')}`

  if (!isPerson(origin)) return inText

  const isNamed = Object.keys(meant.change).length > 0

  if (isNamed) {
    await look($, meant.change)

    return (await showPane($, 'studio')) ? SHOWN : inText
  }

  switch (await togglePane($, 'studio')) {
    case 'shown':
      return SHOWN
    case 'hidden':
      return 'Studio hidden.'
    case 'unplaced':
      return inText
  }
}
