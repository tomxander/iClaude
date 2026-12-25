import type { EngineInterface, PromptOrigin } from 'claude-code'

import type { Letter, Line, StateName, SystemPart, View } from '../../types'
import { STATES } from '../docs/flows'
import { statesOf } from '../checks/design-checks'
import { quoted } from '../guide/unseen'
import { withoutLine } from '../line/act'
import { isPerson } from '../line/command'
import { critiqueOf } from '../line/critique'
import { LETTERS, variantsOf } from '../line/design-acts'
import { readLine } from '../line/keep'
import { placeOf } from '../line/place'
import { critiqueInText, isStale } from './critique-tab'
import { forgetFaults } from './pictures'
import { screensInOrder } from './screens-tab'
import { OPENS_AT_DESIGN } from './studio'
import { readSystem, systemInText } from './system-tab'
import { showPane, togglePane } from './toggle'
import { STATE_TITLES, look, viewOf } from './view'

const NO_LINE =
  'The studio needs a factory line for now. Start one with your app idea, like this: /factory a tip calculator for groups of friends'

const NO_SCREENS =
  'There are no screens to look at yet. Claude is making the design.'

const SHOWN = 'Studio shown. /studio hides it.'

const TABS: readonly View['tab'][] = ['screens', 'flows', 'system', 'critique']

/** What the desktop app's studio calls its own, as the tabs it is elsewhere. */
const MODES: Record<string, Partial<View>> = {
  design: { tab: 'screens' },
  preview: { tab: 'flows' },
  variants: { tab: 'screens', mode: 'variants' },
  check: { tab: 'critique' },
}

/** What a word alone shows, where it names a tab. */
const tabNamed = (word: string): Partial<View> | undefined =>
  Object.hasOwn(MODES, word)
    ? MODES[word]
    : TABS.includes(word as View['tab'])
      ? { tab: word as View['tab'] }
      : undefined

/** The parts of the System tab, by what a person may call them. */
const SYSTEM_PARTS = new Map<string, SystemPart>([
  ['colour', 'colour'],
  ['colours', 'colour'],
  ['color', 'colour'],
  ['colors', 'colour'],
  ['type', 'type'],
  ['fonts', 'type'],
  ['space', 'space'],
  ['spacing', 'space'],
  ['shape', 'shape'],
  ['radius', 'shape'],
  ['shadow', 'shape'],
  ['motion', 'shape'],
  ['components', 'components'],
])

const WIDTHS: Record<string, View['width']> = { phone: 390, desktop: 1440 }

/** Said once, to who typed the command where the keys are. */
const KEYS_TOO =
  'Studio shown. Ctrl+X then Tab moves the keys there. /studio hides it.'

let areKeysTold = false

const isLetter = (word: string): word is Letter =>
  (LETTERS as readonly string[]).includes(word)

const isState = (word: string): word is StateName =>
  (STATES as readonly string[]).includes(word)

/**
 * What the words after `/studio` have it show: a tab, or in any order a
 * screen, one of its variants, a state, a width and a part of a long one. A
 * screen's name goes before what else it may mean.
 */
function wordsMean(
  args: string,
  screens: string[],
): { change: Partial<View> } | { refused: string } {
  const words = args.trim().split(/\s+/).filter(Boolean)
  const [first = ''] = words
  let change: Partial<View> = {}

  const tab = words.length === 1 ? tabNamed(first) : undefined

  // A screen may be called `check`, and is what is meant then.
  if (tab && (first === tab.tab || !screens.includes(first))) {
    return { change: tab }
  }
  if (words.length === 2 && first === 'system' && !screens.includes(first)) {
    const part = SYSTEM_PARTS.get(words[1]!)

    return part
      ? { change: { tab: 'system', part } }
      : {
          refused: `The System tab has no ${quoted(words[1]!)}. Type /studio system colour, type, space, shape or components.`,
        }
  }

  // The part a number names is the word after `part`.
  let isPart = false

  for (const word of words) {
    if (isPart && /^[1-9]\d?$/.test(word)) {
      change = { ...change, section: Number(word) - 1 }
      isPart = false
    } else if (screens.includes(word)) change = { ...change, screen: word }
    else if (word in WIDTHS) change = { ...change, width: WIDTHS[word]! }
    else if (isState(word)) change = { ...change, state: word }
    else if (isLetter(word) || word === 'original') {
      change = { ...change, pick: word }
    } else if (word === 'part') isPart = true
    else {
      return {
        refused: `There is no ${quoted(word)} in the studio. Type /studio design, preview, variants or check, or a screen: ${screens.join(', ') || 'there are none yet'}.`,
      }
    }
  }

  if (isPart) {
    return { refused: 'Which part? Type its number, like this: /studio part 2' }
  }

  return { change: words.length === 0 ? {} : { tab: 'screens', ...change } }
}

/** What was asked for that the screen to be shown does not have. */
async function lacks(
  $: EngineInterface,
  home: string,
  screens: string[],
  { screen: named, state, pick }: Partial<View>,
  isAtDesign: boolean,
): Promise<{ refused: string } | { note?: string }> {
  const { screen: shown } = await viewOf($)
  const screen =
    named ?? (shown && screens.includes(shown) ? shown : screens[0])

  if (screen === undefined) return {}
  if (pick !== undefined && pick !== 'original') {
    const picks = isAtDesign ? await variantsOf($, home, screen) : []

    if (!picks.includes(pick)) {
      return { refused: `${screen} has no variant ${pick.toUpperCase()}.` }
    }
  }
  if (state === undefined) return {}

  const folder = pick && pick !== 'original' ? 'variants' : 'screens'
  const name = folder === 'screens' ? screen : `${screen}-${pick}`
  const states = statesOf(
    await $.fs
      .read(`${home}/.factory/design/${folder}/${name}.html`)
      .catch(() => ''),
  )

  return states.includes(state) || states.length === 0
    ? {}
    : {
        note: `${screen} has no ${state} state, so ${STATE_TITLES[states[0]!]} is shown.`,
      }
}

/** Where every screen is, and each of its variants there is to choose. */
async function pathsOf(
  $: EngineInterface,
  home: string,
  screens: string[],
  isAtDesign: boolean,
): Promise<string> {
  const paths: string[] = []

  for (const name of screens) {
    paths.push(`screens/${name}.html`)
    if (isAtDesign) {
      paths.push(
        ...(await variantsOf($, home, name)).map(
          letter => `variants/${name}-${letter}.html`,
        ),
      )
    }
  }

  return paths.map(path => `${home}/.factory/design/${path}`).join('\n')
}

/** What the tab says, for where it can't be drawn; none for the pictures. */
async function tabInText(
  $: EngineInterface,
  home: string,
  tab: View['tab'] | undefined,
  { station, systemVersion }: Line,
): Promise<string | undefined> {
  if (tab === 'system') return systemInText(await readSystem($, home))
  if (tab !== 'critique') return undefined

  const value = await critiqueOf($, home)

  return critiqueInText(value, {
    isOpen: station === 'design',
    isStale: await isStale($, home, value, systemVersion),
    now: await $.clock.now(),
  })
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

  const isAtDesign = kept.line.station === 'design'
  const lacking = await lacks($, place.home, screens, meant.change, isAtDesign)

  if ('refused' in lacking) return lacking.refused

  const inText =
    (await tabInText($, place.home, meant.change.tab, kept.line)) ??
    (screens.length === 0
      ? NO_SCREENS
      : `The studio can't be shown here. The screens open in a browser:\n${await pathsOf($, place.home, screens, isAtDesign)}`)

  if (!isPerson(origin)) return inText

  const shown = async () => {
    const surfaces = await $.session.surfaces().catch(() => [])
    const hasKeys =
      !areKeysTold &&
      origin.kind === 'composer' &&
      surfaces.length === 1 &&
      surfaces[0] === 'terminal'

    if (hasKeys) areKeysTold = true

    return [hasKeys ? KEYS_TOO : SHOWN, lacking.note].filter(Boolean).join(' ')
  }

  // Claude may have put a browser there, or the person mended what failed.
  forgetFaults()
  if (Object.keys(meant.change).length > 0) {
    await look($, meant.change)

    return (await showPane($, 'studio')) ? shown() : inText
  }

  switch (await togglePane($, 'studio')) {
    case 'shown':
      return shown()
    case 'hidden':
      return 'Studio hidden.'
    case 'unplaced':
      return inText
  }
}
