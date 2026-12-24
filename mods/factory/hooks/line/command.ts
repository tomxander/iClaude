import type { EngineInterface, PromptOrigin } from 'claude-code'

import type { Line } from '../../types'
import { screenNames } from '../docs/files'
import { freshStrays } from '../guard/watch'
import { HOW_TO_LOOK } from '../guide/text'
import { act, straysTold, unfinished, unknownWord, withoutLine } from './act'
import type { Action } from './act'
import { readLine } from './keep'
import type { Lapse } from './keep'
import { TITLES, isApprovable } from './moves'
import { placeOf } from './place'
import { isJustReady } from './readied'

const TOO_SOON =
  'It became ready just now. Have a look first, then type /factory approve again.'

/** What `/factory <args>` asks for; what is no `Action` anyone may ask. */
export function actionOf(
  args: string,
): Action | { do: 'status' } | { do: 'unknown'; word: string } {
  const idea = args.trim()
  const [first = '', second = '', ...more] = idea.toLowerCase().split(/\s+/)

  if (more.length === 0 && first === 'back') return { do: 'back', to: second }

  if (second === '') {
    switch (first) {
      case '':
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
 * Whether this is a session that a Claude session started by a command:
 * `claude -p "/factory approve"` in Claude's shell reads as `sdk` too.
 */
async function isClaudes(
  $: EngineInterface,
  { kind }: PromptOrigin,
): Promise<boolean> {
  return (
    kind === 'sdk' &&
    (await $.env.get('CLAUDE_CODE_CHILD_SESSION')) !== undefined
  )
}

/** Why the person is asked to approve once more. */
const LAPSED: Record<Lapse, string> = {
  changed:
    'It changed after you approved it, so it needs your approval again, unless you undo the change.',
  unrecorded:
    'This machine has no record of your approval, so it needs it once more.',
}

const OR_CHANGE = 'Then type /factory approve, or tell Claude what to change.'

/** Where the line is, in a sentence or two of the person's. */
function whereIs(
  { name, station, status, systemVersion }: Line,
  screens: number,
  lapse: Lapse | undefined,
): string {
  const at = `The factory line "${name}" is at ${TITLES[station]}.`

  if (!isApprovable(station)) {
    return `${at} The brief and design are approved, and app code can be written. To change the design, type /factory back design.`
  }
  if (status[station] !== 'ready') return `${at} ${unfinished(station)}`

  const why = lapse ? `${LAPSED[lapse]} ` : ''

  return station === 'brief'
    ? `${at} ${why}Read .factory/brief.md, or ask Claude to show it here. ${OR_CHANGE}`
    : `${at} ${why}${screens} ${screens === 1 ? 'screen is' : 'screens are'} ready, version ${systemVersion}: open them from .factory/design/screens/ in a browser, or ask Claude to describe them. ${HOW_TO_LOOK} ${OR_CHANGE}`
}

async function status($: EngineInterface): Promise<string> {
  const place = await placeOf($)
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return withoutLine(kept)

  const { line, lapse } = kept

  if (!isApprovable(line.station)) return whereIs(line, 0, lapse)

  const screens = await screenNames($, place.home).catch(() => [])
  const strays = await freshStrays($, place).then(straysTold, () => '')

  return [whereIs(line, screens.length, lapse), strays].filter(Boolean).join(' ')
}

/** Answers `/factory`, refusing to move the line for anyone but the person. */
export async function runFactory(
  $: EngineInterface,
  args: string,
  origin: PromptOrigin,
): Promise<string> {
  const action = actionOf(args)

  if (action.do === 'status' || action.do === 'unknown') {
    const answer =
      action.do === 'status' ? status($) : unknownWord($, action.word)

    return answer.catch(
      () => 'The factory could not read where the line is. Try again.',
    )
  }

  if (!isPerson(origin) || (await isClaudes($, origin))) {
    return `Only the person moves the factory line, so nothing was done. Type /factory ${args.trim()} yourself.`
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
