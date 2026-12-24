import type { EngineInterface } from 'claude-code'

import type { Line, Place, Station, Strays } from '../../types'
import { readBrief, readDesign } from '../docs/files'
import { freshStrays, resetBaseline } from '../guard/watch'
import { stationPrompt } from '../guide/text'
import {
  dropApprovals,
  endLine,
  readLine,
  recordApproval,
  writeLine,
} from './keep'
import type { Damage, Kept } from './keep'
import { TITLES, approveStation, backTo, startLine } from './moves'
import type { Moved } from './moves'
import { placeOf } from './place'

/** What the person can do to the line, by a command or a button. */
export type Action =
  | { do: 'start'; idea: string }
  | { do: 'approve' | 'end' | 'accept' }
  | { do: 'back'; to: string }

type Approvable = 'brief' | 'design'

/** Tries at a move that others keep getting ahead of. */
const MOST_TRIES = 5

/** The most files one answer names. */
const MOST_NAMED = 20

const NO_LINE =
  'There is no factory line in this project. Start one with your app idea, like this: /factory a tip calculator for groups of friends'

const FAILED =
  'The factory could not do that: its files or records could not be read or written. See where the line is with /factory status, then try again.'

const TOO_MANY =
  'The project has too many files to check for code written early.'

const ENDS_IT =
  '/factory end ends the line and lifts the block, and your files stay.'

const DAMAGED: Record<Damage, string> = {
  file: `The factory's file .factory/line.json can't be read, so app code stays blocked. ${ENDS_IT}`,
  record: `The factory's record of this line can't be read, so app code stays blocked. ${ENDS_IT}`,
  store:
    "The factory can't read its own records just now, so app code stays blocked. Try again in a moment.",
  approved: `The approved files under .factory/ can't be read, so app code stays blocked. Make sure they open, then try again. Or ${ENDS_IT}`,
  place:
    "The factory can't tell which project this folder belongs to, so app code stays blocked. Ask Claude to leave the worktree it is in, then try again.",
}

/** What the person is told where there is no line that can be read. */
export const withoutLine = (kept: Exclude<Kept, { kind: 'line' }>): string =>
  kept.kind === 'none' ? NO_LINE : DAMAGED[kept.what]

export const isApprovable = (station: Station): station is Approvable =>
  station === 'brief' || station === 'design'

/** `a`, `a and b`, or `a, b and c`. */
const listed = (names: string[]) =>
  names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`

const filesListed = (paths: string[]) =>
  listed(
    paths.length > MOST_NAMED
      ? [...paths.slice(0, MOST_NAMED), `${paths.length - MOST_NAMED} more`]
      : paths,
  )

/** The strays as the person is told of them, or `''` where there are none. */
export function straysTold({ paths, isWatchOff }: Strays): string {
  if (isWatchOff) {
    return paths.length === 0
      ? TOO_MANY
      : `${TOO_MANY} These had changed before that: ${filesListed(paths)}.`
  }

  return paths.length === 0
    ? ''
    : `These files outside .factory/ changed before the design was approved: ${filesListed(paths)}. Have Claude undo them, or keep them with /factory accept.`
}

/**
 * Makes a move on the line as it is now and keeps it, once more where the
 * line moved meanwhile. `change` may be asked again, of a newer line.
 */
export async function moveLine(
  $: EngineInterface,
  place: Place,
  without: (kept: Exclude<Kept, { kind: 'line' }>) => string,
  change: (line: Line) => Moved | Promise<Moved>,
): Promise<Moved> {
  for (let tries = 0; tries < MOST_TRIES; tries++) {
    const kept = await readLine($, place)

    if (kept.kind !== 'line') return { refused: without(kept) }

    const moved = await change(kept.line)

    if ('refused' in moved) return moved
    if (await writeLine($, place.home, moved.line, kept.version)) return moved
  }

  return {
    refused: 'The line kept changing meanwhile, so nothing was done. Try again.',
  }
}

/** Forgets a critique, which is of one line's design. */
async function forgetCritique($: EngineInterface): Promise<void> {
  await $.state.set({ plugin: 'factory', key: 'critique' }, null)
}

/**
 * Has Claude start on the station. It is not waited for. In the Claude app a
 * prompt sent while a command is answered is refused, so it is sent after.
 */
function setGoing($: EngineInterface, line: Line, home: string, act: string) {
  const text = stationPrompt(line, home)

  void $.prompt
    .submit({ text, consent: `The person's own /factory ${act}` })
    .catch(() =>
      $.clock.after(1, () => {
        void $.prompt.submit({ text }).catch(() => undefined)
      }),
    )
}

async function start(
  $: EngineInterface,
  place: Place,
  idea: string,
): Promise<string> {
  const moved = startLine(idea)

  if ('refused' in moved) return moved.refused

  const { line } = moved

  for (let tries = 0; tries < MOST_TRIES; tries++) {
    const kept = await readLine($, place)

    if (kept.kind === 'damaged') return DAMAGED[kept.what]
    if (kept.kind === 'line') {
      return `This project already has a factory line, "${kept.line.name}", at ${TITLES[kept.line.station]}. A project has one line at a time: see it with /factory status, or end it with /factory end before starting another.`
    }

    if (await writeLine($, place.home, line, kept.version)) {
      await resetBaseline($, place).catch(() => undefined)
      await forgetCritique($).catch(() => undefined)
      setGoing($, line, place.home, 'start')

      return `The factory line "${line.name}" has started, at Brief. Claude may ask you a few questions, then writes .factory/brief.md for you to approve. App code waits until you have approved the brief and then the design.`
    }
  }

  return FAILED
}

const isBlank = (text: string) => text.trim() === ''

/** The parts of what is to be approved that are empty or not there. */
async function missingFrom(
  $: EngineInterface,
  home: string,
  station: Approvable,
): Promise<string[]> {
  if (station === 'brief') {
    return isBlank(await readBrief($, home)) ? ['.factory/brief.md'] : []
  }

  const { flows, system, tokens, screens } = await readDesign($, home)
  const mockups = Object.entries(screens)
  const parts: [string, boolean][] = [
    ['design/flows.md', isBlank(flows)],
    ['design/system.md', isBlank(system)],
    ['design/tokens.css', isBlank(tokens)],
    ['design/screens/', mockups.length === 0],
    ...mockups.map(([name, html]): [string, boolean] => [
      `design/screens/${name}.html`,
      isBlank(html),
    ]),
  ]

  return parts.filter(([, isMissing]) => isMissing).map(([part]) => part)
}

async function approve($: EngineInterface, place: Place): Promise<string> {
  const { home } = place
  let asked: Station | undefined
  let unchecked = ''
  const moved = await moveLine($, place, withoutLine, async line => {
    const { station } = line
    const title = TITLES[station]

    if (!isApprovable(station)) {
      return {
        refused: `The line is at ${title}, where there is nothing to approve.`,
      }
    }

    // What the person said yes to is the station they saw.
    if (asked !== undefined && asked !== station) {
      return {
        refused: `The line moved to ${title} meanwhile. Look at it, then approve it.`,
      }
    }

    asked = station

    const next = approveStation(line)

    if ('refused' in next) {
      return {
        refused: `${next.refused} Claude is still working on it, and says when it is.`,
      }
    }

    const missing = await missingFrom($, home, station)

    if (missing.length > 0) {
      return {
        refused: `${title} can't be approved: ${listed(missing)} ${missing.length > 1 ? 'are' : 'is'} empty or missing. Ask Claude to finish it.`,
      }
    }

    const strays = await freshStrays($, place)

    if (strays.isWatchOff) unchecked = ` ${straysTold(strays)}`
    else if (strays.paths.length > 0) return { refused: straysTold(strays) }

    // A design is approved for the brief it was made from.
    if (station === 'brief') await dropApprovals($, home, 'design')
    // First, for the line never to claim an approval that is not on record.
    await recordApproval($, home, station)

    return next
  })

  if ('refused' in moved) return moved.refused

  const { line } = moved

  setGoing($, line, home, 'approve')

  return line.station === 'design'
    ? `Brief is approved. The line is at Design: Claude makes the flows, the design system and a mockup of every screen, then asks you to look.${unchecked}`
    : `Design is approved. The line is at Build: app code can be written now, and the design files are frozen. To change them, run /factory back design.${unchecked}`
}

async function back(
  $: EngineInterface,
  place: Place,
  to: string,
): Promise<string> {
  const moved = await moveLine($, place, withoutLine, async line => {
    if (to === '') {
      return {
        refused:
          'Say which station to go back to: /factory back brief or /factory back design.',
      }
    }

    const next = backTo(line, to)

    if (!('refused' in next) && isApprovable(next.line.station)) {
      await dropApprovals($, place.home, next.line.station)
    }

    return next
  })

  if ('refused' in moved) return moved.refused

  const { line } = moved
  const title = TITLES[line.station]

  if (isApprovable(line.station)) {
    await resetBaseline($, place).catch(() => undefined)
  }

  setGoing($, line, place.home, `back ${line.station}`)

  return isApprovable(line.station)
    ? `The line is back at ${title}, with its files as they were. App code waits until you approve ${line.station === 'brief' ? 'the brief and then the design' : 'the design'} again.`
    : `The line is back at ${title}.`
}

async function accept($: EngineInterface, place: Place): Promise<string> {
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return withoutLine(kept)
  if (!isApprovable(kept.line.station)) {
    return `The line is at ${TITLES[kept.line.station]}, where app code may be written, so there is nothing to accept.`
  }

  const { paths, isWatchOff } = await freshStrays($, place)

  if (paths.length === 0) {
    return isWatchOff
      ? TOO_MANY
      : 'No files outside .factory/ have changed, so there is nothing to accept.'
  }

  await resetBaseline($, place)

  return `Accepted: ${filesListed(paths)}. They no longer hold an approval back.`
}

async function end($: EngineInterface, place: Place): Promise<string> {
  // Read first even so: it settles a file that is not kept yet.
  const kept = await readLine($, place)

  if (kept.kind === 'none') return NO_LINE
  if (kept.kind === 'damaged' && ['store', 'place'].includes(kept.what)) {
    return DAMAGED[kept.what]
  }

  await endLine($, place)
  await forgetCritique($).catch(() => undefined)
  await $.state
    .set({ plugin: 'factory', key: 'strays' }, { paths: [], isWatchOff: false })
    .catch(() => undefined)

  const name = kept.kind === 'line' ? ` "${kept.line.name}"` : ''

  return `The factory line${name} has ended, and its rules with it: app code can be written. What it made stays in .factory/.`
}

/**
 * Does what the person asked of the line and answers what to show them. Who
 * asks is for the caller to know: this is never to run for anyone else.
 */
export async function act(
  $: EngineInterface,
  action: Action,
): Promise<string> {
  try {
    const place = await placeOf($)

    switch (action.do) {
      case 'start':
        return await start($, place, action.idea)
      case 'approve':
        return await approve($, place)
      case 'back':
        return await back($, place, action.to)
      case 'accept':
        return await accept($, place)
      case 'end':
        return await end($, place)
    }
  } catch {
    return FAILED
  }
}
