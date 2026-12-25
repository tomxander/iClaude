import type { EngineInterface } from 'claude-code'

import type { Line, Outcome, Place, TokenEdit, Was } from '../../types'
import { spokenOf } from '../canvas/names'
import { checkStation, noteUnchecked, numbered } from '../checks/station-checks'
import type { Checked } from '../checks/station-checks'
import { IGNORED, ignoredTold } from '../checks/token-ask'
import { screenNames } from '../docs/files'
import {
  STILL_ASKING,
  cantYet,
  isOnItsWay,
  isUnseen,
  moveLine,
  movedOn,
  withoutLine,
} from './act'
import type { Seen } from './act'
import { alone } from './alone'
import { critiqueOf, putCritique } from './critique'
import { isAside, isClaudeAtWork, isWaiting } from './going'
import { fingerprint, readLine } from './keep'
import type { Kept } from './keep'
import { forgetTried, heldBy, noteTried, ownTry, triedOf } from './tried'
import { TITLES, readyStation, reviseStation } from './moves'
import type { Approvable } from './moves'
import { placeOf } from './place'
import { noteReady } from './readied'

export type LineKept = Kept & { kind: 'line' }

type Found = { kept: LineKept } | { refused: string }

/** What a change ends with where nothing is wrong. */
export const CHECKED = 'The design is checked and waits for your approval.'

/** The person's own changes that this load of the code has checked. */
const finished = new Set<string>()

/** Nothing was done, and `text` says why. */
export const failed = (text: string): Outcome => ({ is: 'failed', text })

/** Why something went wrong, in words for the person. */
export class Why extends Error {}

const BUSY = 'Claude is at work on the design. Try again once it is done.'

const NOT_CHECKED =
  'The design could not be checked. Have Claude finish it, and it is handed over.'

/** The line where it is as the person saw it, and the design may change. */
async function asSeen(
  $: EngineInterface,
  place: Place,
  seen: Seen,
): Promise<Found> {
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return { refused: withoutLine(kept) }
  if (isUnseen(kept.line, seen) || kept.line.station !== 'design') {
    return { refused: movedOn(kept.line) }
  }

  return { kept }
}

/**
 * The same with Design at work, taken back to it where it was ready. `was` is
 * then what it is to be again, should nothing come of what it is taken for.
 */
export async function atWork(
  $: EngineInterface,
  place: Place,
  seen: Seen,
): Promise<Found & { was?: Was }> {
  const { value: going } = await $.state.get({
    plugin: 'factory',
    key: 'going',
  })

  // Before the line moves, which forgets what Claude was asked.
  if (isOnItsWay(going) || isWaiting(going)) return { refused: STILL_ASKING }

  const found = await asSeen($, place, seen)

  if ('refused' in found || found.kept.line.status.design === 'working') {
    return found
  }

  const print = await fingerprint($, place.home, 'design').catch(
    () => undefined,
  )
  let before = found.kept.line
  const moved = await moveLine($, place, withoutLine, (line, { claimed }) => {
    before = claimed ?? line

    return isUnseen(line, seen)
      ? { refused: movedOn(line) }
      : reviseStation(line)
  })

  if ('refused' in moved) return moved

  const taken = await asSeen($, place, seen)

  return 'refused' in taken || print === undefined
    ? taken
    : { ...taken, was: { print, line: before, version: taken.kept.version } }
}

/**
 * Whether the design may be at work by another session's doing: no turn here
 * began while it was, and this one wrote the line last, when it was not at work;
 * or it never wrote the line, and asked nothing of Claude for it.
 */
export async function isElsewhere(
  $: EngineInterface,
  { status, systemVersion }: Line,
): Promise<boolean> {
  if (status.design !== 'working') return false

  const { value: own } = await $.state.get({ plugin: 'factory', key: 'line' })
  const { value: hand } = await $.state.get({ plugin: 'factory', key: 'hand' })

  if (hand === systemVersion) return false
  if (own !== undefined) {
    return (
      own?.status.design !== 'working' || own.systemVersion !== systemVersion
    )
  }

  const { value: going } = await $.state.get({
    plugin: 'factory',
    key: 'going',
  })

  return going === undefined || isAside(going?.what)
}

/** Notes that this session's Claude is at work on the design, where it is. */
export async function noteHand($: EngineInterface): Promise<void> {
  const kept = await readLine($, await placeOf($))

  if (kept.kind === 'line' && kept.line.status.design === 'working') {
    await $.state.set(
      { plugin: 'factory', key: 'hand' },
      kept.line.systemVersion,
    )
  }
}

/** Drops what the critique says of mockups deleted since. */
async function pruneCritique($: EngineInterface, home: string): Promise<void> {
  const value = await critiqueOf($, home)

  if (!value) return

  const screens = await screenNames($, home)
  const findings = value.findings.filter(
    ({ screen }) => screen === undefined || screens.includes(screen),
  )

  if (findings.length < value.findings.length) {
    await putCritique($, home, { ...value, findings })
  }
}

/**
 * Checks the station at work and has it wait for the person, whoever hands it
 * over: Claude with its tool, or the factory after a change of its own. The
 * person may change the design meanwhile: then what was checked is no longer
 * what is there, and it is called neither ready nor unfit.
 */
export async function makeReady(
  $: EngineInterface,
  place: Place,
  station: Approvable,
  without: (kept: Exclude<Kept, { kind: 'line' }>) => string = withoutLine,
  isStill: (line: Line) => boolean = () => true,
): Promise<
  | (Checked & { is: 'unfit' })
  | (Checked & { is: 'ready'; line: Line })
  | { is: 'refused'; text: string; ignored?: string[]; isOutdated?: true }
> {
  // Taken first: an approval is of the files as they were checked here.
  const print = await fingerprint($, place.home, station)
  const checked = await checkStation($, place.home, station)

  return alone(async () => {
    if ((await fingerprint($, place.home, station)) !== print) {
      return {
        is: 'refused',
        text: `The files of ${TITLES[station]} changed while they were checked, so it is not ready yet. Hand it over again.`,
        isOutdated: true,
      }
    }
    if (checked.problems.length > 0) return { ...checked, is: 'unfit' }

    const moved = await moveLine($, place, without, line =>
      line.station === station && isStill(line)
        ? readyStation(line, print)
        : { refused: `The line moved to ${TITLES[line.station]} meanwhile.` },
    )

    if ('refused' in moved) {
      return { is: 'refused', text: moved.refused, ignored: checked.ignored }
    }

    await noteReady($).catch(() => undefined)
    await noteUnchecked($, moved.line.systemVersion, checked)
    if (station === 'design') {
      // Before the next change can note its own.
      await forgetTried($, place.home).catch(() => undefined)
      await pruneCritique($, place.home).catch(() => undefined)
    }

    return { ...checked, is: 'ready', line: moved.line }
  })
}

/** A change of the design's files that the factory makes by itself. */
export type Change = {
  /**
   * Makes it. It throws with every file as it was, a `Why` where the person
   * can do something about it.
   */
  make: () => Promise<unknown>
  /** What it says first once it is made: `B is the home screen now.` */
  now: string
  /** What it says where it was not: `home is as it was`. */
  before: string
  /** What there is to do after it, that undoes nothing; its text is told. */
  after?: () => Promise<string | undefined>
  /** Why it can't be made while Claude is at work, where that says more. */
  busy?: string
  /** What to say in place of that the design is checked, as a warning. */
  warning?: string
  /** What there is to be taken back of it, beside what was before. */
  edit?: TokenEdit
  /** It leaves the design as it is, so one that is ready stays so. */
  isNone?: true
}

/** A change that can be made now, with the design at work for it. */
export type Begun = {
  wasReady: boolean // and is no more, unless the change is none
  isAnothers: boolean // another session may be on the design
  version: number // of the line's record
  /** Notes it for another session: as made, once `print` is known. */
  note: (print?: string) => Promise<void>
  /** Has all but the files as it was, where the change was not made. */
  takeBack: () => Promise<void>
}

/**
 * Takes the design to work for a change of the person's own, where it may be
 * changed now, and notes the change before a file is touched.
 */
export async function beginChange(
  $: EngineInterface,
  place: Place,
  seen: Seen,
  {
    now,
    before,
    busy = BUSY,
    elsewhere,
    warning,
    edit,
    isNone,
  }: Omit<Change, 'make' | 'after'> & {
    /** Why it can't be made where another session may be on it; else it can. */
    elsewhere?: string
  },
): Promise<Begun | { refused: string }> {
  const { home } = place
  const found = await asSeen($, place, seen)

  if ('refused' in found) return found

  const { line } = found.kept
  const wasReady = line.status.design === 'ready'
  const { value: going } = await $.state.get({
    plugin: 'factory',
    key: 'going',
  })

  const isOwn = (await ownTry($, home, found.kept)) !== undefined

  // What Claude is at work on, or is about to be, is not changed under it.
  if (
    isWaiting(going) ||
    (!wasReady && !isOwn && (await isClaudeAtWork($)))
  ) {
    return { refused: busy }
  }

  const isAnothers = !isOwn && (await isElsewhere($, line))

  if (isAnothers && elsewhere !== undefined) return { refused: elsewhere }

  let { version } = found.kept

  if (wasReady && !isNone) {
    const revised = await atWork($, place, seen)

    if ('refused' in revised) return revised

    version = revised.kept.version
  }

  const isNoted = !isNone && !isAnothers
  const earlier = isNoted ? await triedOf($, home) : undefined
  const was = isNoted
    ? await fingerprint($, home, 'design').catch(() => undefined)
    : undefined
  // It tells of the files as this change finds them, or of none that are there.
  const held =
    earlier?.version === version && was !== undefined
      ? heldBy(earlier, was)
      : undefined
  const note = async (print?: string) => {
    if (!isNoted) return

    // The files may be as they were at a check before, whose end is forgotten.
    finished.delete(`${version} ${print}`)
    await noteTried($, home, {
      version,
      told: now,
      edits: [
        ...((await $.state.get({ plugin: 'factory', key: 'edits' })).value ??
          []),
        // At first it is not made yet, and holds only where it was after all.
        ...(edit && print === undefined ? [edit] : []),
      ],
      ...(warning !== undefined && { warning }),
      ...(print !== undefined
        ? { print }
        : {
            unmade: `${before}.`,
            ...(was !== undefined && { was }),
            ...(held && held.print === was && { earlier: held }),
          }),
    }).catch(() => undefined)
  }

  const takeBack = async () => {
    // What was noted of a change before this one is as true as it was.
    if (isNoted) {
      await (earlier ? noteTried($, home, earlier) : forgetTried($, home)).catch(
        () => undefined,
      )
    }
    // Nothing changed, so it is ready as before, at the version it had.
    if (wasReady && !isNone) {
      await moveLine($, place, withoutLine, each =>
        isUnseen(each, seen) || each.status.design !== 'working'
          ? { refused: '' }
          : { line: { ...each, status: { ...each.status, design: 'ready' } } },
      )
    }
  }

  // Before the files change: this session may end at any moment from here.
  await note()

  return { wasReady, isAnothers, version, note, takeBack }
}

/** What to say of a change that was not made. */
export const notMade = (before: string, error: unknown): string =>
  `${before}: ${error instanceof Why ? error.message : 'the files could not be written'}. Try again.`

/**
 * Makes a change to the design for the person, without Claude: takes a design
 * that was ready back to work, makes the change, and checks it and has it wait
 * for them again. Where the change fails, the line is as it was too. What the
 * check finds goes to Claude by a button, for which the answer is `unfit`.
 */
export async function changeDesign(
  $: EngineInterface,
  place: Place,
  seen: Seen,
  { make, after, ...change }: Change,
): Promise<Outcome> {
  const { now, before, warning, edit, isNone } = change
  const { home } = place
  const begun = await beginChange($, place, seen, change)

  if ('refused' in begun) return failed(begun.refused)

  const { wasReady, isAnothers, version, note, takeBack } = begun

  try {
    await make()
  } catch (error) {
    await takeBack()

    return failed(notMade(before, error))
  }

  let told = now

  // From here on the change is made, and whatever fails, that is said first.
  try {
    const more = await after?.()

    if (more !== undefined) told = `${told} ${more}`
    if (wasReady && isNone) return { is: 'done', text: told }
    if (isAnothers) {
      return {
        is: 'done',
        ...(warning !== undefined && { isWarning: true }),
        text: `${withWarning(told, warning)} It is not handed over, for another session may be on it.`,
      }
    }

    const print = await fingerprint($, home, 'design').catch(() => undefined)

    await note(print)
    finished.add(`${version} ${print}`)

    return await handOver($, place, seen, told, warning, edit?.name)
  } catch {
    return failed(`${told} ${NOT_CHECKED}`)
  }
}

const withWarning = (told: string, warning: string | undefined) =>
  warning === undefined ? told : `${told} ${warning}`

/**
 * What to say of values a browser ignores, after a change of the token `own`:
 * of that one first, as of what was just done, and then of any typed before
 * that the file still holds.
 */
function ignoredAfter(names: string[], own: string | undefined) {
  const others = names.filter(name => name !== own)

  if (!names.some(name => name === own)) return ignoredTold(others)

  return others.length === 0
    ? IGNORED
    : `${IGNORED} ${ignoredTold(others)!.replace('A browser ignores', 'It also ignores')}`
}

/**
 * Checks the design after a change that `told` says, and answers with both.
 * A value that the browser was asked about and takes for nothing is warned of
 * before all else, whether it is of the token just changed, `own`, or was
 * typed before: that holds no design back, and is never called checked.
 */
async function handOver(
  $: EngineInterface,
  place: Place,
  seen: Seen,
  told: string,
  faint?: string,
  own?: string,
): Promise<Outcome> {
  const handed = await makeReady(
    $,
    place,
    'design',
    withoutLine,
    each => !isUnseen(each, seen),
  )
  const ignored = ignoredAfter(handed.ignored ?? [], own)
  const warning = ignored ?? faint

  if (handed.is === 'refused' && handed.isOutdated) {
    // A newer change of the person's own is checked by itself, and tells.
    if (await isLeftOver($, place)) return { is: 'done', text: '' }

    return {
      is: 'done',
      isWarning: true,
      text: `${told} The files changed while they were checked. ${NOT_CHECKED}`,
    }
  }

  switch (handed.is) {
    case 'unfit': {
      const first = withWarning(told, ignored)

      return {
        is: 'unfit',
        first,
        text: `${first} ${cantYet('The design')}. Fix this:\n${numbered(handed.problems)}`,
        problems: handed.problems,
      }
    }
    case 'refused': {
      const kept = await readLine($, place)

      const isWarning = warning !== undefined && { isWarning: true as const }
      const text = withWarning(told, warning)

      // Another session may have checked the same change first.
      if (kept.kind !== 'line' || kept.line.status.design !== 'ready') {
        return { is: 'done', ...isWarning, text: `${text} ${handed.text}` }
      }

      return {
        is: 'done',
        ...isWarning,
        text: isWarning ? text : `${told} ${CHECKED}`,
      }
    }
    case 'ready': {
      const unchecked =
        'The design waits for your approval, but not all of its text could be checked for contrast: look at it yourself.'

      // What is known to be ignored, or hard to read, is not passed off as
      // checked.
      if (warning !== undefined) {
        return { is: 'done', isWarning: true, text: `${told} ${warning}` }
      }

      return {
        is: 'done',
        text: handed.unchecked
          ? `${told} ${unchecked}`
          : `${told} ${CHECKED}`,
      }
    }
  }
}

/** Whether a change was left unchecked, or its reasons with another session. */
export async function isLeftOver(
  $: EngineInterface,
  place: Place,
): Promise<boolean> {
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return false

  const tried = await ownTry($, place.home, kept)

  return tried !== undefined && !finished.has(`${tried.version} ${tried.print}`)
}

/** The change that is to be checked, noted as one that is. */
async function takenUp($: EngineInterface, place: Place) {
  const kept = await readLine($, place)
  const found =
    kept.kind === 'line' ? await ownTry($, place.home, kept) : undefined

  if (kept.kind !== 'line' || !found) return undefined

  const tried = heldBy(
    found,
    await fingerprint($, place.home, 'design').catch(() => undefined),
  )

  // From here on it is known, so a change by another's hand is seen as one.
  if (tried !== found) {
    await noteTried($, place.home, tried).catch(() => undefined)
  }

  const key = { plugin: 'factory', key: 'edits' } as const
  const { value: edits = [] } = await $.state.get(key)

  if (edits.length === 0) await $.state.set(key, tried.edits)
  // Both as it was found and as it is noted now.
  for (const { version, print } of [found, tried]) {
    finished.add(`${version} ${print}`)
  }

  return { line: kept.line, tried }
}

/**
 * Checks once more a change whose check nobody saw the end of, for the design
 * to be ready or its reasons to be read. The change can be put back still.
 */
export async function finishTried(
  $: EngineInterface,
  place: Place,
): Promise<Outcome> {
  const begun = await alone(() => takenUp($, place))

  if (!begun) return { is: 'done', text: '' }

  const { line, tried } = begun
  const { station, systemVersion } = line

  // The token it was of, where it was of one: said first, as then.
  const own = tried.edits.findLast(({ name }) =>
    [name, spokenOf(name)].some(each => tried.told.startsWith(`${each} is `)),
  )?.name

  try {
    return await handOver(
      $,
      place,
      { station, systemVersion },
      tried.told,
      tried.warning,
      own,
    )
  } catch {
    return failed(`${tried.told} ${NOT_CHECKED}`)
  }
}
