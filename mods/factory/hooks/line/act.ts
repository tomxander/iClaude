import type { EngineInterface } from 'claude-code'

import type { Line, Place, Station, Strays } from '../../types'
import {
  checkStation,
  noteUnchecked,
  numbered,
} from '../checks/station-checks'
import { foundIn, readDesign } from '../docs/files'
import type { Found } from '../docs/files'
import { freshStrays, listOf, resetBaseline } from '../guard/watch'
import { stationLine, stationPrompt } from '../guide/text'
import {
  dropApprovals,
  endLine,
  fingerprint,
  readLine,
  recordApproval,
  writeLine,
} from './keep'
import type { Damage, Kept } from './keep'
import {
  TITLES,
  approveStation,
  asItWas,
  backTo,
  isApprovable,
  startLine,
  waysBack,
} from './moves'
import type { Moved } from './moves'
import { placeOf } from './place'
import { TOO_SOON, isJustReady, noteReadyByApprove } from './readied'

/** What was shown to the person who approves, where a pane shows it. */
export type Seen = Pick<Line, 'station' | 'systemVersion'>

/** What the person can do to the line, by a command or a button. */
export type Action =
  | { do: 'start'; idea: string }
  | { do: 'approve'; seen?: Seen }
  | { do: 'accept'; seen?: string[] }
  | { do: 'end' }
  | { do: 'back'; to: string }

/** Tries at a move that others keep getting ahead of. */
const MOST_TRIES = 5

const EXAMPLE = '/factory a tip calculator for groups of friends'

const NO_LINE = `There is no factory line in this project. Start one with your app idea, like this: ${EXAMPLE}`

const NOT_STARTED =
  'Claude did not start by itself. Type: go on with the factory line'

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
    "The factory can't tell which project this folder belongs to, so app code stays blocked. Ask Claude to go back to the project's main folder, then try again.",
}

/** What the person is told where there is no line that can be read. */
export const withoutLine = (kept: Exclude<Kept, { kind: 'line' }>): string =>
  kept.kind === 'none' ? NO_LINE : DAMAGED[kept.what]

export const notFinished = (station: Station): string =>
  `The ${station} is not finished yet`

/** What the person can do of a station at work, busy or waiting. */
export const howToGoOn = (station: Station): string =>
  `If Claude has asked you something, answer it. If it has stopped, /factory back ${station} sets it going again.`

/** Why the person may not approve yet, whether Claude is busy or waits. */
export const unfinished = (station: Station): string =>
  `${notFinished(station)}. ${howToGoOn(station)}`

/** The strays as the person is told of them, or `''` where there are none. */
export function straysTold({ paths, isWatchOff }: Strays): string {
  if (isWatchOff) {
    return paths.length === 0
      ? TOO_MANY
      : `${TOO_MANY} These had changed before that: ${listOf(paths)}.`
  }

  return paths.length === 0
    ? ''
    : `These files outside .factory/ changed before the design was approved: ${listOf(paths)}. Have Claude undo them, or keep them with /factory accept.`
}

/**
 * Makes a move on the line as it is now and keeps it, once more where the
 * line moved meanwhile. `change` may be asked again, of a newer line.
 */
export async function moveLine(
  $: EngineInterface,
  place: Place,
  without: (kept: Exclude<Kept, { kind: 'line' }>) => string,
  change: (line: Line, kept: Kept & { kind: 'line' }) => Moved | Promise<Moved>,
): Promise<Moved> {
  for (let tries = 0; tries < MOST_TRIES; tries++) {
    const kept = await readLine($, place)

    if (kept.kind !== 'line') return { refused: without(kept) }

    const moved = await change(kept.line, kept)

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
 * Has Claude go on at the station. It gets the instructions as a note the
 * person does not see typed, and the person sees one short prompt; where the
 * note is not taken, the prompt carries it all. The prompt is not waited for:
 * in the Claude app one sent while a command is answered is refused, so it is
 * sent again after. Answers what was there of a design, as Claude was told.
 */
async function setGoing(
  $: EngineInterface,
  line: Line,
  home: string,
  act: string,
): Promise<Found | undefined> {
  const found =
    line.station === 'design'
      ? await readDesign($, home).then(
          files => foundIn(files, line),
          () => undefined,
        )
      : undefined
  const note = stationPrompt(line, home, found)
  const isNoted = await $.session
    .append({ message: { type: 'user', content: [{ type: 'text', text: note }] } })
    .then(
      ({ deny }) => deny === undefined,
      () => false,
    )
  const text = isNoted ? stationLine(line) : note
  const isSent = ({ drop }: { drop?: string }) => drop === undefined

  void $.prompt
    .submit({ text, consent: `The person's own /factory ${act}` })
    .then(isSent)
    .catch(
      () =>
        new Promise<boolean>(resolve => {
          $.clock.after(1, () => {
            void $.prompt
              .submit({ text })
              .then(isSent)
              .catch(() => false)
              .then(resolve)
          })
        }),
    )
    .then(async isGoing => {
      if (isGoing) return

      const content = [{ type: 'text' as const, text: NOT_STARTED }]

      await $.session.append({ message: { type: 'system', content } })
    })
    .catch(() => undefined)

  return found
}

/** What to type, where the person's idea begins as a command does. */
function commandMeant(line: Line, idea: string): string | undefined {
  const word = /^(approve|accept|status|end|back)\s/i.exec(idea)?.[1]

  if (word === undefined) return undefined

  return word.toLowerCase() === 'back'
    ? `To go back, type ${waysBack(line)}.`
    : `If you meant the command, type /factory ${word.toLowerCase()} on its own.`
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
      const meant = commandMeant(kept.line, idea)

      if (meant !== undefined) return meant

      return `This project already has a factory line, "${kept.line.name}", at ${TITLES[kept.line.station]}. A project has one line at a time: see it with /factory status, or end it with /factory end before starting another.`
    }

    if (await writeLine($, place.home, line, kept.version)) {
      await resetBaseline($, place).catch(() => undefined)
      await forgetCritique($).catch(() => undefined)
      await setGoing($, line, place.home, 'start')

      return `The factory line "${line.name}" has started, at Brief. Claude may ask you a few questions, then writes .factory/brief.md for you to approve. App code waits until you have approved the brief and then the design. Type /factory to see where it is.`
    }
  }

  return FAILED
}

/** Whether the line is no longer what the person was shown. */
export const isUnseen = (line: Line, seen: Seen | undefined): boolean =>
  seen !== undefined &&
  (line.station !== seen.station || line.systemVersion !== seen.systemVersion)

const movedOn = ({ station }: Line) =>
  `The line moved meanwhile and is at ${TITLES[station]}. Look at it as it is now, then approve it.`

/**
 * Whether the design was handed over on another machine and stands on the
 * brief as it is now: then it needs the person's approval and no more work.
 */
const wasHandedOver = (
  { lapse, claimed }: Kept & { kind: 'line' },
  briefPrint: string,
) =>
  lapse === 'unrecorded' &&
  (claimed?.status.design === 'ready' ||
    claimed?.status.design === 'approved') &&
  claimed.briefPrint === briefPrint

/** What follows the brief's approval, by what is there of a design. */
const DESIGN_BEGINS: Record<Found | 'nothing', string> = {
  nothing:
    'Claude makes the flows, the design system and a mockup of every screen, then asks you to look.',
  foreign:
    'The design files there are for another brief, so Claude replaces them, then asks you to look.',
  begun:
    'There are design files already: Claude finishes them, or replaces them if they are for another app, then asks you to look.',
  made: 'Claude asks what should change in the design you have.',
}

async function approve(
  $: EngineInterface,
  place: Place,
  seen: Seen | undefined,
): Promise<string> {
  const { home } = place
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return withoutLine(kept)

  const { line: before } = kept
  const { station } = before
  const title = TITLES[station]

  if (isUnseen(before, seen)) return movedOn(before)
  if (!isApprovable(station)) {
    return `The line is at ${title}, where there is nothing to approve.`
  }
  if (before.status[station] !== 'ready') return unfinished(station)
  // Asked after the line is read: it is noted before the line is written.
  if (seen === undefined && (await isJustReady($, true))) return TOO_SOON

  // Taken first: files changed from here on are not what is approved.
  const print = await fingerprint($, home, station)
  const { problems, unchecked } = await checkStation($, home, station)

  await noteUnchecked($, before.systemVersion, unchecked)

  if (problems.length > 0) {
    return `${title} can’t be approved yet. Ask Claude to fix this:\n${numbered(problems)}${unchecked ? `\n${unchecked}` : ''}`
  }

  const strays = await freshStrays($, place)

  if (!strays.isWatchOff && strays.paths.length > 0) return straysTold(strays)

  const isWhole =
    station === 'brief' &&
    wasHandedOver(kept, print) &&
    (await checkStation($, home, 'design')).problems.length === 0
  let isDone = false
  const moved = await moveLine($, place, withoutLine, async (line, now) => {
    if (isUnseen(line, before) || line.status[station] !== 'ready') {
      return { refused: movedOn(line) }
    }

    const next = approveStation(line)

    if ('refused' in next) return next

    isDone = isWhole && wasHandedOver(now, print)
    if (isDone) await noteReadyByApprove($)

    // A design is approved for the brief it was made from.
    if (station === 'brief') await dropApprovals($, home, 'design')
    // First, for the line never to claim an approval that is not on record.
    await recordApproval($, home, station, print)

    if (station !== 'brief') return next

    const approved = { ...next.line, briefPrint: print }

    return { line: isDone ? asItWas(approved) : approved }
  })

  if ('refused' in moved) return moved.refused

  const notes = [strays.isWatchOff ? straysTold(strays) : '', unchecked ?? '']
    .map(note => note && ` ${note}`)
    .join('')

  if (isDone) {
    return `Brief is approved. The design is already here and complete, so it only needs your approval: type /factory approve once more.${notes}`
  }

  const found = await setGoing($, moved.line, home, 'approve')

  if (station === 'design') {
    return `Design is approved. The line is at Build, and Claude starts building now. The design files are frozen; /factory back design reopens them.${notes}`
  }

  return `Brief is approved. The line is at Design. ${DESIGN_BEGINS[found ?? 'nothing']}${notes}`
}

async function back(
  $: EngineInterface,
  place: Place,
  to: string,
): Promise<string> {
  const kept = await readLine($, place)

  // Nothing moves, so nothing is dropped: Claude only takes it up again.
  if (
    kept.kind === 'line' &&
    kept.line.station === to &&
    kept.line.status[to] === 'working'
  ) {
    await setGoing($, kept.line, place.home, `back ${to}`)

    return `${TITLES[to]} goes on from where it was, with its files as they are.`
  }

  const moved = await moveLine($, place, withoutLine, async line => {
    if (to === '') return { refused: `Say where to: ${waysBack(line)}.` }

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
  if (line.station === 'brief') await forgetCritique($).catch(() => undefined)

  await setGoing($, line, place.home, `back ${line.station}`)

  return isApprovable(line.station)
    ? `The line is back at ${title}, with its files as they were. App code waits until you approve ${line.station === 'brief' ? 'the brief and then the design' : 'the design'}.`
    : `The line is back at ${title}.`
}

/** Keeps the files that changed; of a button, only those it was drawn with. */
async function accept(
  $: EngineInterface,
  place: Place,
  seen?: string[],
): Promise<string> {
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return withoutLine(kept)
  if (!isApprovable(kept.line.station)) {
    return `The line is at ${TITLES[kept.line.station]}, where app code may be written, so there is nothing to accept.`
  }

  const { paths, isWatchOff } = await freshStrays($, place)

  if (paths.length === 0) {
    return isWatchOff
      ? 'There is nothing to accept: the project has too many files to check. You can approve without it.'
      : 'No files outside .factory/ have changed, so there is nothing to accept.'
  }

  if (seen && paths.some(path => !seen.includes(path))) {
    return straysTold({ paths, isWatchOff })
  }

  await resetBaseline($, place)

  return `Accepted: ${listOf(paths)}. They no longer hold an approval back.`
}

/** What a single word that is no command is answered with. */
export async function unknownWord(
  $: EngineInterface,
  word: string,
): Promise<string> {
  const kept = await readLine($, await placeOf($))

  return kept.kind === 'none'
    ? `To start, describe the app in a few words, like this: ${EXAMPLE}`
    : `There is no /factory ${word}. Type /factory approve, back <station>, accept, status or end.`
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
        return await approve($, place, action.seen)
      case 'back':
        return await back($, place, action.to)
      case 'accept':
        return await accept($, place, action.seen)
      case 'end':
        return await end($, place)
    }
  } catch {
    return FAILED
  }
}
