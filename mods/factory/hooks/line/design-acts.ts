import type { EngineInterface } from 'claude-code'

import type { Letter, Outcome, Place, StateName } from '../../types'
import { checkStation, noteUnchecked, numbered } from '../checks/station-checks'
import { SCREEN_NAME } from '../docs/brief'
import { HOW_TO_CHANGE, HOW_TO_CHECK, HOW_TO_VARY } from '../guide/text'
import {
  STILL_ASKING,
  cantYet,
  isOnItsWay,
  isUnseen,
  moveLine,
  movedOn,
  sendFor,
  withoutLine,
} from './act'
import type { Seen } from './act'
import { isClaudeAtWork } from './going'
import { contentPrint, printOf, readLine } from './keep'
import type { Kept } from './keep'
import { readyStation, reviseStation } from './moves'
import { slashed, statOf } from './place'
import { noteReady } from './readied'

export const LETTERS: readonly Letter[] = ['a', 'b', 'c']

/** What of a screen the person looked at as they asked. */
export type Look = {
  screen: string
  pick: Letter | 'original'
  state: StateName
  width: 390 | 1440
}

/** What the studio's own buttons do. */
export type DesignAct =
  | { do: 'change'; seen: Seen; look: Look; text: string }
  | { do: 'variants'; seen: Seen; look: Look }
  // `print` as `pickPrint` was when the two were drawn
  | { do: 'use'; seen: Seen; look: Look; print: string }
  | { do: 'check'; seen: Seen }

type LineKept = Kept & { kind: 'line' }

/** Nothing was done, and `text` says why. */
const failed = (text: string): Outcome => ({ is: 'failed', text })

const mockup = (screen: string, pick: Look['pick']) =>
  pick === 'original'
    ? `design/screens/${screen}.html`
    : `design/variants/${screen}-${pick}.html`

const fileAt = (home: string, path: string) => `${home}/.factory/${path}`

/** The variants there are of a screen. */
export async function variantsOf(
  $: EngineInterface,
  home: string,
  screen: string,
): Promise<Letter[]> {
  const found: Letter[] = []

  for (const letter of LETTERS) {
    const file = await statOf($, fileAt(home, mockup(screen, letter)))

    if (file?.kind === 'file') found.push(letter)
  }

  return found
}

/** What is chosen between: the screen as it is, and the variant looked at. */
export function pickPrint(
  $: EngineInterface,
  home: string,
  { screen, pick }: Pick<Look, 'screen' | 'pick'>,
): Promise<string> {
  return printOf($, home, [
    ...new Set([mockup(screen, 'original'), mockup(screen, pick)]),
  ])
}

/** The line where it is as the person saw it, and the design may change. */
async function asSeen(
  $: EngineInterface,
  place: Place,
  seen: Seen,
): Promise<{ kept: LineKept } | { refused: string }> {
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return { refused: withoutLine(kept) }
  if (isUnseen(kept.line, seen) || kept.line.station !== 'design') {
    return { refused: movedOn(kept.line) }
  }

  return { kept }
}

/** The same with Design at work, taken back to it where it was ready. */
async function atWork(
  $: EngineInterface,
  place: Place,
  seen: Seen,
): Promise<{ kept: LineKept } | { refused: string }> {
  const { value: going } = await $.state.get({ plugin: 'factory', key: 'going' })

  // Before the line moves, which forgets what Claude was asked.
  if (isOnItsWay(going)) return { refused: STILL_ASKING }

  const found = await asSeen($, place, seen)

  if ('refused' in found || found.kept.line.status.design === 'working') {
    return found
  }

  const moved = await moveLine($, place, withoutLine, line =>
    isUnseen(line, seen) ? { refused: movedOn(line) } : reviseStation(line),
  )

  return 'refused' in moved ? moved : asSeen($, place, seen)
}

/** Whether the screen is there to be changed, by a name that is one. */
async function isThere(
  $: EngineInterface,
  { home }: Place,
  { screen, pick }: Look,
): Promise<boolean> {
  return (
    SCREEN_NAME.test(screen) &&
    (await statOf($, fileAt(home, mockup(screen, pick)))) !== null
  )
}

const isGone = ({ screen, pick }: Look) =>
  failed(
    pick === 'original'
      ? `There is no ${screen} screen any more.`
      : `That variant of ${screen} is gone.`,
  )

const letterOf = (pick: string) => pick.toUpperCase()

/**
 * Asks Claude for a change to what the person looks at. Their words go as they
 * typed them, and are kept for the field until Claude has them.
 */
export async function changeScreen(
  $: EngineInterface,
  place: Place,
  { seen, look, text }: DesignAct & { do: 'change' },
): Promise<Outcome> {
  if (!(await isThere($, place, look))) return isGone(look)

  const found = await atWork($, place, seen)

  if ('refused' in found) return failed(found.refused)

  const { screen, pick, state, width } = look
  const what =
    pick === 'original'
      ? `the ${screen} screen`
      : `variant ${letterOf(pick)} of the ${screen} screen`

  return sendFor($, place, found.kept, {
    is: 'asked',
    text: `Change ${what} (${state}, ${width}px): ${text}`,
    short: `Claude is changing ${screen}`,
    how: HOW_TO_CHANGE,
    asked: { what: 'change', typed: 'make the change I asked for' },
    whenTaken: () => $.state.set({ plugin: 'factory', key: 'words' }, null),
  })
}

/** Asks Claude for three other takes on the screen. */
export async function makeVariants(
  $: EngineInterface,
  place: Place,
  { seen, look }: DesignAct & { do: 'variants' },
): Promise<Outcome> {
  if (!(await isThere($, place, look))) return isGone(look)

  const found = await atWork($, place, seen)

  if ('refused' in found) return failed(found.refused)

  const { screen } = look
  const [a, b, c] = LETTERS.map(
    letter => `.factory/${mockup(screen, letter)}`,
  )

  return sendFor($, place, found.kept, {
    is: 'asked',
    text: `Make 3 variants of the ${screen} screen, each a different direction, for me to choose from: ${a}, ${b} and ${c}. Leave the screen itself as it is.`,
    short: `Claude is making 3 variants of ${screen}`,
    how: HOW_TO_VARY,
    asked: { what: 'variants', typed: `make 3 variants of ${screen}` },
  })
}

/** Has Claude finish a design that was left at work, and hand it over. */
export async function checkDesign(
  $: EngineInterface,
  place: Place,
  seen: Seen,
): Promise<Outcome> {
  const found = await atWork($, place, seen)

  if ('refused' in found) return failed(found.refused)

  return sendFor($, place, found.kept, {
    is: 'asked',
    text: 'Finish the design and hand it over for me to look at.',
    short: 'Claude is finishing the design',
    how: HOW_TO_CHECK,
    asked: { what: 'check', typed: 'finish the design and hand it over' },
  })
}

/** Whether each file is in the design itself, and not there by a link. */
async function areOwn(
  $: EngineInterface,
  home: string,
  paths: string[],
): Promise<boolean> {
  const design = await statOf($, fileAt(home, 'design'))

  for (const path of paths) {
    const file = await statOf($, fileAt(home, path))
    const own = `${slashed(design?.realPath ?? '')}/${path.slice('design/'.length)}`

    if (file?.kind !== 'file' || slashed(file.realPath ?? '') !== own) {
      return false
    }
  }

  return true
}

const NOT_AS_IT_WAS = new Error('it changed meanwhile')

/**
 * Puts the variant in the screen's place: a checked copy beside it first, then
 * one step from the one to the other. Throws with the screen as it was.
 */
async function putInPlace(
  $: EngineInterface,
  from: string,
  to: string,
): Promise<void> {
  const cut = to.lastIndexOf('/') + 1
  // A name that is no mockup's, and that no print takes in.
  const copy = `${to.slice(0, cut)}.${to.slice(cut)}.new`
  const before = await contentPrint($, to)
  const wanted = await contentPrint($, from)

  try {
    await $.fs.copy(from, copy)

    if (wanted === null || (await contentPrint($, copy)) !== wanted) {
      throw new Error('the copy was not whole')
    }
    if ((await contentPrint($, to)) !== before) throw NOT_AS_IT_WAS

    await $.fs.rename(copy, to)
  } catch (error) {
    await $.fs.remove(copy).catch(() => undefined)
    throw error
  }
}

/** Removes the variants; answers those that stayed. */
async function removeVariants(
  $: EngineInterface,
  home: string,
  screen: string,
): Promise<Letter[]> {
  for (const letter of await variantsOf($, home, screen)) {
    await $.fs.remove(fileAt(home, mockup(screen, letter))).catch(() => undefined)
  }

  return variantsOf($, home, screen)
}

const NOT_REMOVED =
  'The variants could not all be removed. Delete them from .factory/design/variants/.'

/**
 * Makes the variant looked at the screen, and removes the three; of the
 * original, only the latter. A design that was ready, or that nobody is at
 * work on, is checked here and is ready again without Claude, so that the
 * person can go on to approve; what the check finds goes to Claude by a button.
 */
export async function useVariant(
  $: EngineInterface,
  place: Place,
  { seen, look, print }: DesignAct & { do: 'use' },
): Promise<Outcome> {
  const { home } = place
  const { screen, pick } = look

  if (!(await isThere($, place, look))) return isGone(look)

  const found = await asSeen($, place, seen)

  if ('refused' in found) return failed(found.refused)
  if ((await pickPrint($, home, look)) !== print) {
    return failed(
      `${screen} changed since it was drawn here. Look at it as it is now, then choose.`,
    )
  }

  const all = await variantsOf($, home, screen)

  if (
    !(await areOwn($, home, [
      mockup(screen, 'original'),
      ...all.map(letter => mockup(screen, letter)),
    ]))
  ) {
    return failed(
      'A link leads out of the design folder, so nothing was changed. Ask Claude to put the files themselves there.',
    )
  }

  if (pick === 'original') {
    const left = await removeVariants($, home, screen)

    return left.length > 0
      ? failed(NOT_REMOVED)
      : { is: 'done', text: `${screen} stays as it is.` }
  }

  const wasReady = found.kept.line.status.design === 'ready'
  const revised = wasReady ? await atWork($, place, seen) : found

  if ('refused' in revised) return failed(revised.refused)

  try {
    await putInPlace(
      $,
      fileAt(home, mockup(screen, pick)),
      fileAt(home, mockup(screen, 'original')),
    )
  } catch (error) {
    // Nothing changed, so it is ready as before, at the version it had.
    if (wasReady) {
      await moveLine($, place, withoutLine, line =>
        isUnseen(line, seen) || line.status.design !== 'working'
          ? { refused: '' }
          : { line: { ...line, status: { ...line.status, design: 'ready' } } },
      )
    }

    const why = error instanceof Error ? error.message : String(error)

    return failed(`${screen} is as it was, for this went wrong: ${why}`)
  }

  const left = await removeVariants($, home, screen)
  const now = `${letterOf(pick)} is the ${screen} screen now.${left.length > 0 ? ` ${NOT_REMOVED}` : ''}`

  // It is Claude's to hand over what Claude is at work on.
  if (!wasReady && (await isClaudeAtWork($))) {
    return { is: 'done', text: `${now} Claude tells you when to look again.` }
  }

  const { problems, unchecked } = await checkStation($, home, 'design')

  if (problems.length > 0) {
    return {
      is: 'unfit',
      text: `${now} ${cantYet('The design')}. Fix this:\n${numbered(problems)}`,
      problems,
    }
  }

  const moved = await moveLine($, place, withoutLine, line =>
    isUnseen(line, seen) ? { refused: movedOn(line) } : readyStation(line),
  )

  if ('refused' in moved) return { is: 'done', text: `${now} ${moved.refused}` }

  await noteReady($).catch(() => undefined)
  await noteUnchecked($, moved.line.systemVersion, unchecked)

  return {
    is: 'done',
    text: `${now} The design is checked and waits for your approval.`,
  }
}
