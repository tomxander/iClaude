import type { EngineInterface, PromptOrigin } from 'claude-code'

import type { Line } from '../../types'
import { screenNames } from '../docs/files'
import { freshStrays } from '../guard/watch'
import { act, isApprovable, straysTold, withoutLine } from './act'
import type { Action } from './act'
import { readLine } from './keep'
import { TITLES } from './moves'
import { placeOf } from './place'

/** What `/factory <args>` asks for; all but `status` is the person's. */
export function actionOf(args: string): Action | { do: 'status' } {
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

/** Where the line is, in a sentence or two of the person's. */
function whereIs({ name, station, status, systemVersion }: Line, screens: number) {
  const at = `The factory line "${name}" is at ${TITLES[station]}.`
  const isReady = status[station] === 'ready'

  switch (station) {
    case 'brief':
      return isReady
        ? `${at} The brief is ready for you in .factory/brief.md. Read it, then run /factory approve, or tell Claude what to change.`
        : `${at} Claude is working on .factory/brief.md. You approve it before the design starts.`
    case 'design':
      return isReady
        ? `${at} ${screens} ${screens === 1 ? 'screen is' : 'screens are'} ready for you, version ${systemVersion}. Open them from .factory/design/screens/ in a browser, then run /factory approve, or tell Claude what to change.`
        : `${at} Claude is working on the flows, the design system and the mockups, ${screens} so far. You approve them before any app code is written.`
    default:
      return `${at} The brief and design are approved, and app code can be written. To change the design, run /factory back design.`
  }
}

async function status($: EngineInterface): Promise<string> {
  const place = await placeOf($)
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return withoutLine(kept)

  const { line } = kept

  if (!isApprovable(line.station)) return whereIs(line, 0)

  const screens = await screenNames($, place.home).catch(() => [])
  const strays = await freshStrays($, place).then(straysTold, () => '')

  return [whereIs(line, screens.length), strays].filter(Boolean).join(' ')
}

/** Answers `/factory`, refusing to move the line for anyone but the person. */
export async function runFactory(
  $: EngineInterface,
  args: string,
  origin: PromptOrigin,
): Promise<string> {
  const action = actionOf(args)

  if (action.do === 'status') {
    return status($).catch(
      () => 'The factory could not read where the line is. Try again.',
    )
  }

  if (!isPerson(origin) || (await isClaudes($, origin))) {
    return `Only the person moves the factory line, so nothing was done. Type /factory ${args.trim()} yourself.`
  }

  return act($, action)
}
