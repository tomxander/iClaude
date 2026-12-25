import type { EngineInterface, PromptOrigin } from 'claude-code'

import type { Line } from '../../types'
import { screenNames } from '../docs/files'
import { freshStrays } from '../guard/watch'
import { HOW_TO_LOOK } from '../guide/text'
import { act, straysTold, unfinished, unknownWord, withoutLine } from './act'
import type { Action } from './act'
import { togglePane } from '../panes/toggle'
import { notMadeYet, openWish } from './going'
import { readLine } from './keep'
import type { Lapse } from './keep'
import { TITLES, isApprovable } from './moves'
import type { Approvable } from './moves'
import { placeOf } from './place'
import { TOO_SOON, isJustReady } from './readied'

/** What `/factory <args>` asks for; what is no `Action` anyone may ask. */
export function actionOf(
  args: string,
): Action | { do: 'show' | 'status' } | { do: 'unknown'; word: string } {
  const idea = args.trim()
  const [first = '', second = '', ...more] = idea.toLowerCase().split(/\s+/)

  if (more.length === 0 && first === 'back') return { do: 'back', to: second }

  if (second === '') {
    switch (first) {
      case '':
        return { do: 'show' }
      case 'status':
        return { do: 'status' }
      case 'approve':
      case 'accept':
      case 'end':
        return { do: first }
      default:
        // Too little to go on for an app, and likely a slip.
        return { do: 'unknown', word: first }
    }
  }

  return { do: 'start', idea }
}

/** Whether the person sent it: at the terminal, or through a Claude app. */
export const isPerson = ({ kind }: PromptOrigin): boolean =>
  kind === 'composer' || kind === 'bridge' || kind === 'sdk'

/**
 * Whether a Claude session started this one by a command: what is sent or
 * pressed there may be Claude's. `claude -p "/factory approve"` in its shell
 * reads as `sdk`, and what drives a session so can press a button in it.
 */
export async function isChildSession($: EngineInterface): Promise<boolean> {
  return (await $.env.get('CLAUDE_CODE_CHILD_SESSION')) !== undefined
}

/** What anyone else than the person is told who asks for a move. */
export const onlyThePerson = (args: string): string =>
  `Only the person moves the factory line, so nothing was done. Type /factory ${args} yourself.`

/** Why the person is asked to approve once more. */
export const LAPSED: Record<Lapse, string> = {
  changed:
    'It changed after you approved it, so it needs your approval again, unless you undo the change.',
  unrecorded:
    'This machine has no record of your approval, so it needs it once more.',
}

/** Where the person finds what they approve. */
export const WHERE_TO_LOOK: Record<Approvable, string> = {
  brief: 'Read .factory/brief.md, or ask Claude to show it here.',
  design:
    'Look through the screens with /studio, or open them from .factory/design/screens/ in a browser.',
}

/** The same in few words, for where there is little room. */
export const LOOK_FIRST: Record<Approvable, string> = {
  brief: 'Read .factory/brief.md first.',
  design: 'Look through it with /studio first.',
}

export const TO_REOPEN = 'To change the design, type /factory back design.'

/** What the person can do once the design is approved. */
const PAST_DESIGN = `The brief and design are approved, and app code can be written. ${TO_REOPEN}`

export const NOT_READ =
  'The factory could not read where the line is. Try again.'

const OR_CHANGE = 'Then type /factory approve, or tell Claude what to change.'

/** Where the line is, in a sentence or two of the person's. */
function whereIs(
  line: Line,
  screens: number,
  lapse: Lapse | undefined,
): string {
  const { name, station, status, systemVersion } = line
  const at = `The factory line "${name}" is at ${TITLES[station]}.`

  if (!isApprovable(station)) {
    return `${at} ${PAST_DESIGN}`
  }
  if (status[station] !== 'ready') return `${at} ${unfinished(line)}`

  const why = lapse ? `${LAPSED[lapse]} ` : ''

  return station === 'brief'
    ? `${at} ${why}${WHERE_TO_LOOK.brief} ${OR_CHANGE}`
    : `${at} ${why}${screens} ${screens === 1 ? 'screen is' : 'screens are'} ready, version ${systemVersion}. ${WHERE_TO_LOOK.design} ${HOW_TO_LOOK} ${OR_CHANGE}`
}

/**
 * Shows or hides the pane, for the person alone; the status where there is no
 * line to show or no place to show it.
 */
async function show($: EngineInterface, origin: PromptOrigin): Promise<string> {
  const place = await placeOf($)
  const kept = await readLine($, place)

  if (kept.kind === 'none' || !isPerson(origin)) return status($)

  const toggled = await togglePane($, 'factory')

  if (toggled === 'hidden') return 'Factory pane hidden.'
  if (toggled === 'unplaced') return status($)

  // After it is open, for it to be seen at once: this lists every file.
  if (kept.kind === 'line' && isApprovable(kept.line.station)) {
    await freshStrays($, place).catch(() => undefined)
  }

  return 'Factory pane shown. /factory hides it.'
}

async function status($: EngineInterface): Promise<string> {
  const place = await placeOf($)
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return withoutLine(kept)

  const { line, lapse } = kept

  if (!isApprovable(line.station)) return whereIs(line, 0, lapse)

  const screens = await screenNames($, place.home).catch(() => [])
  const strays = await freshStrays($, place).then(straysTold, () => '')
  const wish = line.station === 'design' ? await openWish($) : undefined

  return [
    wish
      ? `The factory line "${line.name}" is at ${TITLES[line.station]}. ${notMadeYet(wish)}`
      : whereIs(line, screens.length, lapse),
    strays,
  ].filter(Boolean).join(' ')
}

/** Answers `/factory`, refusing to move the line for anyone but the person. */
export async function runFactory(
  $: EngineInterface,
  args: string,
  origin: PromptOrigin,
): Promise<string> {
  const action = actionOf(args)

  switch (action.do) {
    case 'show':
      return show($, origin).catch(() => NOT_READ)
    case 'status':
      return status($).catch(() => NOT_READ)
    case 'unknown':
      return unknownWord($, action.word).catch(() => NOT_READ)
  }

  if (
    !isPerson(origin) ||
    (origin.kind === 'sdk' && (await isChildSession($)))
  ) {
    return onlyThePerson(args.trim())
  }

  // A keyboard's runs at once; an app's may have waited for the turn to end,
  // sent before there was anything to look at.
  if (
    action.do === 'approve' &&
    origin.kind !== 'composer' &&
    (await isJustReady($))
  ) {
    return TOO_SOON
  }

  return act($, action)
}
