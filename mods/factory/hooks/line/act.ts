import type { EngineInterface } from 'claude-code'

import type { Going, Line, Outcome, Place, Station, Strays } from '../../types'
import { plainly } from '../checks/plainly'
import {
  besideOf,
  checkStation,
  noteUnchecked,
  numbered,
} from '../checks/station-checks'
import { foundIn, readDesign } from '../docs/files'
import type { Found } from '../docs/files'
import { freshStrays, listOf, resetBaseline } from '../guard/watch'
import {
  standingText,
  stationLine,
  stationPrompt,
  undoLine,
} from '../guide/text'
import { beginTaken, noteDropped } from './begin'
import { forgetCritique } from './critique'
import {
  addMissing,
  changeScreen,
  checkDesign,
  fixFinding,
  fixFindings,
  getBrowser,
  makeVariants,
  runCritique,
  useVariant,
  variantsIn,
} from './design-acts'
import type { DesignAct } from './design-acts'
import { editToken } from './edit-token'
import {
  forgetGoing,
  hold,
  isAside,
  isWaiting,
  noteAsked,
  noteTaken,
  notMadeYet,
  openWish,
} from './going'
import type { Asked } from './going'
import {
  closeField,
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
  readyAgain,
  startLine,
  waysBack,
} from './moves'
import type { Approvable, Moved } from './moves'
import { placeOf } from './place'
import { TOO_SOON, isJustReady, noteReadyByApprove } from './readied'
import { offerTool } from './station-tool'

/**
 * What was shown to the person who presses a button. `print` is of the design
 * files where pictures of them were drawn too.
 */
export type Seen = Pick<Line, 'station' | 'systemVersion'> & { print?: string }

/** What the person can do to the line, by a command or a button. */
export type Action =
  | { do: 'start'; idea: string }
  | { do: 'approve' | 'accept' | 'end' }
  // `isOwn`: to be changed by the person, so Claude is not set to work
  | { do: 'back'; to: string; isOwn?: true }

/** What a button does, each with what was drawn when it was pressed. */
export type Pressable =
  | { do: 'approve'; seen: Seen }
  | { do: 'accept'; seen: string[] }
  // `isAtWork`: found by a check of the studio's, before a handover.
  | { do: 'fix'; seen: Seen; problems: string[]; isAtWork: boolean }
  | { do: 'undo'; seen: string[] }
  | { do: 'again'; seen: Seen }
  | DesignAct

/** Tries at a move that others keep getting ahead of. */
const MOST_TRIES = 5

const EXAMPLE = '/factory a tip calculator for groups of friends'

const NO_LINE = `There is no factory line in this project. Start one with your app idea, like this: ${EXAMPLE}`

/** What the person can type for Claude to go on at the station. */
export const GO_ON = 'go on with the factory line'

/** How long the answer to a command waits to hear that its prompt is refused. */
const HEARS_WITHIN_MS = 500

const notStarted = (typed: string) =>
  `Claude did not start by itself. Type: ${typed}`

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

export const cantYet = (what: string): string =>
  `${what} can’t be approved yet`

/** What the person can do of a station at work, busy or waiting. */
export const howToGoOn = (station: Station): string[] => [
  'If Claude has asked you something, answer it.',
  `If it has stopped, /factory back ${station} sets it going again.`,
]

/** Of a design that was ready once and is at work with nobody on it. */
export const KEEP_IT = 'If nothing should change, tell Claude to keep it as it is.'

/** Whether the station was ready before, so may only have been reopened. */
export const isMade = ({ station, systemVersion }: Line): boolean =>
  station === 'design' && systemVersion > 0

/** Why the person may not approve yet, whether Claude is busy or waits. */
export const unfinished = (line: Line): string =>
  `${notFinished(line.station)}. ${[...howToGoOn(line.station), ...(isMade(line) ? [KEEP_IT] : [])].join(' ')}`

/** The files, counted: `1 file`. */
export const countOf = ({ length }: string[]): string =>
  `${length} ${length === 1 ? 'file' : 'files'}`

const hasUnseen = (paths: string[], seen: string[]) =>
  paths.some(path => !seen.includes(path))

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

/** One prompt of the person's own act, and what it needs beside it. */
type Prompt = {
  text: string
  note: string // for Claude, and not seen typed
  how?: string // the part of it that is not where the line is
  alone: string // sent in place of `text` where the note is not taken
  consent: string // the person's act
  station: Station
  asked: Asked
}

const BY_BUTTON = "The person's press of a button in the factory's panes"

/**
 * Sends a prompt that answers what the person just did, with a note to Claude
 * that they do not see typed. `isGoing` is not to be waited for before the act
 * is answered: in the Claude app a prompt sent while a command is answered is
 * refused, so it is sent again after. Where Claude does not start, they are
 * told, and the pane says so. `isRefused` is what became of the first try.
 *
 * While a turn runs the note waits for the prompt's own turn. That of a wish is
 * kept all the same, for the person may ask for it once more in other words.
 */
async function send(
  $: EngineInterface,
  { text, note, how = note, alone, consent, station, asked }: Prompt,
): Promise<{ isGoing: Promise<boolean>; isRefused: Promise<boolean> }> {
  const id = await noteAsked($, station, asked)
  const { value: turn } = await $.state.get({ plugin: 'factory', key: 'turn' })
  const isLater = turn?.isRunning === true

  if (asked.wish || isLater) {
    await hold($, {
      id,
      sent: text,
      note: how,
      ...(asked.wish && { isWish: true }),
      ...(!isLater && { isTold: true }),
    })
  }

  const isNoted =
    isLater ||
    (await $.session
      .append({ message: { type: 'user', content: [{ type: 'text', text: note }] } })
      .then(
        ({ deny }) => deny === undefined,
        () => false,
      ))
  const sent = isNoted ? text : alone
  const isSent = ({ drop }: { drop?: string }) => drop === undefined

  // It counts as theirs only from a press that is not over yet. An Approve that
  // has the design checked waits for a browser, longer than a press may take, so
  // Claude Code may take that prompt as nobody's: nothing at Build may rely on
  // it.
  const first = $.prompt.submit({ text: sent, consent }).then(isSent)
  const isGoing = first.catch(
      () =>
        new Promise<boolean>(resolve => {
          $.clock.after(1, () => {
            void $.prompt
              .submit({ text: sent })
              .then(isSent)
              .catch(() => false)
              .then(resolve)
          })
        }),
    )

  void isGoing
    .then(async isStarted => {
      if (isStarted) {
        return (await noteTaken($, id)) ? beginTaken($, id) : undefined
      }

      const content = [{ type: 'text' as const, text: notStarted(asked.typed) }]

      await noteDropped($, id)
      await $.session.append({ message: { type: 'system', content } })
    })
    .catch(() => undefined)

  return {
    isGoing,
    isRefused: first.then(
      isTaken => !isTaken,
      () => false,
    ),
  }
}

/**
 * Has Claude go on at the station. The instructions are a note, and the person
 * sees one short prompt; where the note is not taken, the prompt carries it
 * all. Answers what was there of a design, as Claude was told; and for a
 * command, what to say where the prompt is refused at once.
 */
async function setGoing(
  $: EngineInterface,
  line: Line,
  home: string,
  act: { typed: string } | 'pressed',
): Promise<{ found?: Found; missed?: string }> {
  const found =
    line.station === 'design'
      ? await readDesign($, home).then(
          files => foundIn(files, line),
          () => undefined,
        )
      : undefined
  const note = stationPrompt(line, home, found)

  const { isRefused } = await send($, {
    text: stationLine(line),
    note,
    alone: note,
    consent:
      act === 'pressed' ? BY_BUTTON : `The person's own /factory ${act.typed}`,
    station: line.station,
    asked: { what: 'station', typed: GO_ON },
  })
  // A button's waits for the turn to end, and the pane tells what became of it.
  const isMissed =
    act !== 'pressed' &&
    (await new Promise<boolean>(resolve => {
      void isRefused.then(resolve)
      $.clock.after(HEARS_WITHIN_MS, () => resolve(false))
    }))

  return { found, ...(isMissed && { missed: `${notStarted(GO_ON)}.` }) }
}

/** What to type, where the person's idea begins as a command does. */
function commandMeant(line: Line, idea: string): string | undefined {
  const word = /^(approve|accept|status|end|back)\s/i.exec(idea)?.[1]

  if (word === undefined) return undefined

  return word.toLowerCase() === 'back'
    ? `To go back, type ${waysBack(line)}.`
    : `If you meant the command, type /factory ${word.toLowerCase()} on its own.`
}

/**
 * Whether it is a command with nothing after it but words that name no app:
 * `approve the design`, `end it`, `back to brief`. With no line such a slip
 * would start one called after it. Anything more is an idea, as `back pain
 * tracker app` is.
 */
const isCommandAlone = (idea: string): boolean =>
  /^(?:approve|accept|status|end|back)(?:\s+(?:it|this|that|them|all|the|a|my|to|design|brief|line|factory|now|please))+$/i.test(
    idea.trim(),
  )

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
    if (kept.kind === 'none' && isCommandAlone(idea)) return NO_LINE
    if (kept.kind === 'line') {
      const meant = commandMeant(kept.line, idea)

      if (meant !== undefined) return meant

      return `This project already has a factory line, "${kept.line.name}", at ${TITLES[kept.line.station]}. A project has one line at a time: see it with /factory status, or end it with /factory end before starting another.`
    }

    if (await writeLine($, place.home, line, kept.version)) {
      await resetBaseline($, place).catch(() => undefined)
      await forgetCritique($, place.home).catch(() => undefined)
      await $.state
        .set({ plugin: 'factory', key: 'words' }, null)
        .catch(() => undefined)
      await $.state
        .set({ plugin: 'factory', key: 'edits' }, [])
        .catch(() => undefined)
      // In the list from the next prompt on; this turn loads it by its name.
      await offerTool($, true).catch(() => undefined)

      const { missed } = await setGoing($, line, place.home, { typed: 'start' })

      return `The factory line "${line.name}" has started, at Brief. ${missed ?? 'Claude may ask you a few questions, then writes .factory/brief.md for you to approve.'} App code waits until you have approved the brief and then the design. Type /factory to see where it is.`
    }
  }

  return FAILED
}

/** Whether the line is no longer what the person was shown. */
export const isUnseen = (line: Line, seen: Seen | undefined): boolean =>
  seen !== undefined &&
  (line.station !== seen.station || line.systemVersion !== seen.systemVersion)

export const movedOn = ({ station, status }: Line) =>
  `The line moved meanwhile and is at ${TITLES[station]}.${status[station] === 'ready' ? ' Look at it as it is now, then approve it.' : ''}`

const CHANGED_SINCE =
  'The design changed since it was drawn here. Look at it as it is now, then approve it.'

const OF_ORIGINALS =
  'This is of the original screens: the variants you did not choose are no part of it.'

const refused = (text: string): Outcome => ({ is: 'refused', text })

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

/** Whether to approve the brief now has the design looked at in a browser. */
export async function hasDesignToCheck(
  $: EngineInterface,
  place: Place,
): Promise<boolean> {
  const kept = await readLine($, place)

  return (
    kept.kind === 'line' &&
    kept.line.station === 'brief' &&
    wasHandedOver(kept, await fingerprint($, place.home, 'brief'))
  )
}

/** Their first file has Claude Code ask, and nothing goes on until it is answered. */
export const LEAVE_IT =
  'That can take about 20 minutes. If it asks to write its files, choose “accept edits”, and you can leave it to work.'

/** What follows the brief's approval, by what is there of a design. */
const DESIGN_BEGINS: Record<Found | 'nothing', string> = {
  nothing:
    `Claude makes the flows, the design system and a mockup of every screen, then asks you to look. ${LEAVE_IT}`,
  foreign:
    `The design files there are for another brief, so Claude replaces them, then asks you to look. ${LEAVE_IT}`,
  begun:
    'There are design files already: Claude finishes them, or replaces them if they are for another app, then asks you to look.',
  made: 'Claude asks what should change in the design you have.',
}

/** The files a station is made of, as the person is told of them. */
const filesOf = (station: Approvable) =>
  station === 'brief' ? 'The brief’s file' : 'The design’s files'

/**
 * Hands over once more a station whose files are no longer those it became
 * ready with, for what the person approves to be what they were shown: checked
 * as it is now, a design at its next version, and the approval refused this
 * once. Whoever changed them, Claude without "revise" or anyone by hand.
 */
async function handOverAgain(
  $: EngineInterface,
  place: Place,
  before: Line,
  station: Approvable,
): Promise<Outcome> {
  const { home } = place
  const changed = `${filesOf(station)} changed after it was handed over`
  const print = await fingerprint($, home, station)
  const checked = await checkStation($, home, station)
  const { problems } = checked
  const unchecked = besideOf(checked)

  if (problems.length > 0) {
    return {
      is: 'unfit',
      text: `${changed}. ${cantYet(TITLES[station])}. Ask Claude to fix this:\n${numbered(plainly(problems))}${unchecked ? `\n${unchecked}` : ''}`,
      problems,
    }
  }

  const moved = await moveLine($, place, withoutLine, line =>
    isUnseen(line, before) || line.station !== station
      ? { refused: movedOn(line) }
      : readyAgain(line, print),
  )

  if ('refused' in moved) return refused(moved.refused)

  // It has just become ready once more: an approve sent with this one, by a
  // second press or twice from a phone, is of nothing that was looked at.
  await noteReadyByApprove($).catch(() => undefined)
  await noteUnchecked($, moved.line.systemVersion, checked)

  const version =
    station === 'design' ? ` and is version ${moved.line.systemVersion} now` : ''

  return refused(
    `${changed}, so it is not what was checked then. It is checked again${version}: look at it as it is now, then approve it.`,
  )
}

async function approve(
  $: EngineInterface,
  place: Place,
  seen?: Seen,
): Promise<Outcome> {
  const { home } = place
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return refused(withoutLine(kept))

  const { line: before } = kept
  const { station } = before
  const title = TITLES[station]

  if (isUnseen(before, seen)) return refused(movedOn(before))
  if (!isApprovable(station)) {
    return refused(`The line is at ${title}, where there is nothing to approve.`)
  }

  const wish = station === 'design' ? await openWish($) : undefined

  if (wish) return refused(notMadeYet(wish))
  if (before.status[station] !== 'ready') return refused(unfinished(before))
  // Asked after the line is read: it is noted before the line is written.
  if (seen === undefined && (await isJustReady($, true))) {
    return refused(TOO_SOON)
  }

  // Taken first: files changed from here on are not what is approved.
  const print = await fingerprint($, home, station)

  // First, for one change to cost one refusal wherever it is pressed. A line
  // of an older factory, and an approval that lapsed, have none.
  if (before.readyPrint !== undefined && before.readyPrint !== print) {
    return handOverAgain($, place, before, station)
  }
  if (seen?.print !== undefined && seen.print !== print) {
    return refused(CHANGED_SINCE)
  }

  const checked = await checkStation($, home, station)
  const { problems } = checked
  const unchecked = besideOf(checked)

  await noteUnchecked($, before.systemVersion, checked)

  if (problems.length > 0) {
    return {
      is: 'unfit',
      // In the person's words; Claude is told each reason as it is.
      text: `${cantYet(title)}. Ask Claude to fix this:\n${numbered(plainly(problems))}${unchecked ? `\n${unchecked}` : ''}`,
      problems,
    }
  }

  const strays = await freshStrays($, place)

  if (!strays.isWatchOff && strays.paths.length > 0) {
    return refused(straysTold(strays))
  }

  const design =
    station === 'brief' && wasHandedOver(kept, print)
      ? await checkStation($, home, 'design')
      : undefined
  const isWhole = design?.problems.length === 0
  // The checks take a while, and read the files after the print was taken.
  const isSame = async () => (await fingerprint($, home, station)) === print

  if (!(await isSame())) return handOverAgain($, place, before, station)

  let isDone = false
  let isChanged = false
  const moved = await moveLine($, place, withoutLine, async (line, now) => {
    if (isUnseen(line, before) || line.status[station] !== 'ready') {
      return { refused: movedOn(line) }
    }
    // Once more, as near to the record as can be.
    if (!(await isSame())) {
      isChanged = true

      return { refused: '' }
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

  if (isChanged) return handOverAgain($, place, before, station)
  if ('refused' in moved) return refused(moved.refused)

  // A file changed in the very moment of the record has the approval lapse at
  // once: then nothing is to say that it holds, and Claude is not sent on.
  const after = await readLine($, place)

  if (after.kind !== 'line') return refused(withoutLine(after))
  if (after.lapse === 'changed' && isApprovable(after.line.station)) {
    return refused(
      `${filesOf(after.line.station)} changed just as you approved it, so the approval does not hold. Look at it as it is now, then approve it again.`,
    )
  }

  if (isDone) {
    await noteUnchecked($, moved.line.systemVersion, design ?? {})
  }

  const isUndecided =
    station === 'design' && (await variantsIn($, home)).length > 0
  const notes = [
    isUndecided ? OF_ORIGINALS : '',
    strays.isWatchOff ? straysTold(strays) : '',
    (isDone ? design && besideOf(design) : unchecked) ?? '',
  ]
    .map(note => note && ` ${note}`)
    .join('')

  if (isDone) {
    return {
      is: 'done',
      text: `Brief is approved. The design is already here and complete, so it only needs your approval: type /factory approve once more.${notes}`,
      short: 'Brief approved. The design is already here.',
    }
  }

  const { found, missed } = await setGoing(
    $,
    moved.line,
    home,
    seen ? 'pressed' : { typed: 'approve' },
  )

  if (station === 'design') {
    return {
      is: 'done',
      text: `Design is approved. The line is at Build${missed ? `. ${missed}` : ', and Claude starts building now.'} The design files are frozen; /factory back design reopens them.${notes}`,
      short: `Design approved${isUndecided ? ', with the original screens' : ''}. Claude starts building.`,
    }
  }

  return {
    is: 'done',
    text: `Brief is approved. The line is at Design. ${missed ?? DESIGN_BEGINS[found ?? 'nothing']}${notes}`,
    short: 'Brief approved. Claude starts on the design.',
  }
}

async function back(
  $: EngineInterface,
  place: Place,
  { to, isOwn }: Action & { do: 'back' },
): Promise<string> {
  const kept = await readLine($, place)
  const { value: going } = await $.state.get({ plugin: 'factory', key: 'going' })

  // Asked to go on, Claude would no more be known to have a wish before it.
  if (kept.kind === 'line' && isWaiting(going)) return STILL_ASKING

  // Nothing moves, so nothing is dropped: Claude only takes it up again.
  if (
    kept.kind === 'line' &&
    kept.line.station === to &&
    kept.line.status[to] === 'working'
  ) {
    const { missed } = await setGoing($, kept.line, place.home, {
      typed: `back ${to}`,
    })

    return missed ?? `${TITLES[to]} goes on from where it was, with its files as they are.`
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
  if (line.station === 'brief') {
    await forgetCritique($, place.home).catch(() => undefined)
  }

  const { missed } = isOwn
    ? { missed: undefined }
    : await setGoing($, line, place.home, { typed: `back ${line.station}` })
  const isBack = isApprovable(line.station)
    ? `The line is back at ${title}, with its files as they were. App code waits until you approve ${line.station === 'brief' ? 'the brief and then the design' : 'the design'}.`
    : `The line is back at ${title}.`

  return missed ? `${isBack} ${missed}` : isBack
}

/** Keeps the files that changed; of a button, only those it was drawn with. */
async function accept(
  $: EngineInterface,
  place: Place,
  seen?: string[],
): Promise<Outcome> {
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return refused(withoutLine(kept))
  if (!isApprovable(kept.line.station)) {
    return refused(
      `The line is at ${TITLES[kept.line.station]}, where app code may be written, so there is nothing to accept.`,
    )
  }

  const { paths, isWatchOff } = await freshStrays($, place)

  if (paths.length === 0) {
    return {
      is: 'done',
      text: isWatchOff
        ? 'There is nothing to accept: the project has too many files to check. You can approve without it.'
        : 'No files outside .factory/ have changed, so there is nothing to accept.',
    }
  }

  if (seen && hasUnseen(paths, seen)) {
    return refused(straysTold({ paths, isWatchOff }))
  }

  await resetBaseline($, place)
  // They are kept now, so nobody is to undo them.
  await forgetGoing($, 'undo').catch(() => undefined)

  return {
    is: 'done',
    text: `Accepted: ${listOf(paths)}. They no longer hold an approval back.`,
    short: `Accepted ${countOf(paths)}.`,
  }
}

/** Has Claude mend what kept the station from being approved. */
async function fix(
  $: EngineInterface,
  place: Place,
  { seen, problems, isAtWork }: Pressable & { do: 'fix' },
): Promise<Outcome> {
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return refused(withoutLine(kept))

  const { line } = kept
  const { station, status } = line

  if (isUnseen(line, seen)) return refused(movedOn(line))
  if (status[station] !== (isAtWork ? 'working' : 'ready')) {
    return refused(unfinished(line))
  }

  return sendFor($, place, kept, {
    is: 'fixing',
    text: `${cantYet(`The ${station}`)}. Fix this:\n${numbered(problems)}`,
    // To be shown again where Claude does not start.
    problems,
    asked: { what: 'fix', typed: `fix the ${station}` },
  })
}

/** Has Claude undo what it did to files that were to wait; all are named. */
async function undo(
  $: EngineInterface,
  place: Place,
  seen: string[],
): Promise<Outcome> {
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return refused(withoutLine(kept))
  if (!isApprovable(kept.line.station)) return refused(movedOn(kept.line))

  const strays = await freshStrays($, place)

  if (strays.paths.length === 0) {
    return { is: 'done', text: 'No files outside .factory/ have changed now.' }
  }
  if (hasUnseen(strays.paths, seen)) return refused(straysTold(strays))

  return sendFor($, place, kept, {
    is: 'undoing',
    text: undoLine(strays.paths),
    asked: { what: 'undo', typed: 'undo your changes outside .factory/' },
  })
}

/** Asks Claude once more to go on, where it was asked and did not start. */
async function again(
  $: EngineInterface,
  { home }: Place,
  kept: Kept & { kind: 'line' },
): Promise<Outcome> {
  const { value } = await $.state.get({ plugin: 'factory', key: 'going' })

  // A second press comes when Claude has been asked already.
  if (value?.is === 'missed' && value.what === 'station') {
    await setGoing($, kept.line, home, 'pressed')
  }

  return { is: 'done', text: 'Claude goes on from here.' }
}

/** Whether what Claude was last asked is neither taken nor refused yet. */
export const isOnItsWay = (going: Going | null | undefined): boolean =>
  going?.is === 'asked' && !going.isTaken && !isAside(going.what)

export const STILL_ASKING =
  'What you asked last has not reached Claude yet. Wait a moment, then try again.'

/**
 * Sends what a button asks of Claude, with where the line is beside it, and
 * `how` it is to be done.
 */
export async function sendFor(
  $: EngineInterface,
  { home }: Place,
  kept: Kept & { kind: 'line' },
  {
    asked,
    how,
    whenTaken,
    ...outcome
  }: Outcome &
    Pick<Prompt, 'asked'> & { how?: string; whenTaken?: () => Promise<unknown> },
): Promise<Outcome> {
  const { value: going } = await $.state.get({ plugin: 'factory', key: 'going' })

  if (isOnItsWay(going) || isWaiting(going)) return refused(STILL_ASKING)

  if (!isAside(asked.what)) await closeField($).catch(() => undefined)

  const { text } = outcome
  const where = [standingText(kept, home) ?? '', ...(how ? [how] : [])].join(
    '\n\n',
  )
  const { isGoing } = await send($, {
    text,
    note: where,
    how: how ?? '',
    alone: `${where}\n\n${text}`,
    consent: BY_BUTTON,
    station: kept.line.station,
    asked,
  })

  // What to do is not lost with the prompt: they may type it. A wish keeps its
  // own words, and is not to be made where they don't.
  void isGoing
    .then(async isStarted => {
      if (isStarted) return whenTaken?.()
      if (asked.wish) return

      await $.session.append({
        message: { type: 'user', content: [{ type: 'text', text }] },
      })
    })
    .catch(() => undefined)

  return outcome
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
  await offerTool($, false).catch(() => undefined)
  await forgetCritique($, place.home).catch(() => undefined)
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
        return (await approve($, place)).text
      case 'back':
        return await back($, place, action)
      case 'accept':
        return (await accept($, place)).text
      case 'end':
        return await end($, place)
    }
  } catch {
    return FAILED
  }
}

/** Whether it is of the studio's own: nothing it comes to is on an approval. */
export function isDesignAct(action: Pressable): action is DesignAct {
  switch (action.do) {
    case 'approve':
    case 'accept':
    case 'fix':
    case 'undo':
    case 'again':
      return false
    case 'change':
    case 'variants':
    case 'use':
    case 'check':
    case 'missing':
    case 'browser':
    case 'token':
    case 'finding':
    case 'findings':
    case 'critique':
      return true
  }
}

/** The same for a button, of what was drawn with it. */
export async function actOnPress(
  $: EngineInterface,
  action: Pressable,
): Promise<Outcome> {
  try {
    const place = await placeOf($)

    switch (action.do) {
      case 'approve':
        return await approve($, place, action.seen)
      case 'accept':
        return await accept($, place, action.seen)
      case 'fix':
        return await fix($, place, action)
      case 'undo':
        return await undo($, place, action.seen)
      case 'again': {
        const kept = await readLine($, place)

        if (kept.kind !== 'line') return refused(withoutLine(kept))
        if (isUnseen(kept.line, action.seen)) return refused(movedOn(kept.line))

        return await again($, place, kept)
      }
      case 'change':
        return await changeScreen($, place, action)
      case 'variants':
        return await makeVariants($, place, action)
      case 'use':
        return await useVariant($, place, action)
      case 'check':
        return await checkDesign($, place, action.seen)
      case 'missing':
        return await addMissing($, place, action)
      case 'browser':
        return await getBrowser($, place, action.seen)
      case 'token':
        return await editToken($, place, action)
      case 'finding':
        return await fixFinding($, place, action)
      case 'findings':
        return await fixFindings($, place, action)
      case 'critique':
        return await runCritique($, place, action.seen)
    }
  } catch {
    return { is: isDesignAct(action) ? 'failed' : 'refused', text: FAILED }
  }
}
