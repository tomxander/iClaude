import type { EngineInterface } from 'claude-code'

import type { Finding, Letter, Outcome, Place, StateName } from '../../types'
import { activeIn } from '../checks/active'
import { SCREEN_NAME } from '../docs/brief'
import { screenNames } from '../docs/files'
import {
  BROWSER_SIZE,
  HOW_TO_CHANGE,
  HOW_TO_CHECK,
  HOW_TO_FIX_FINDING,
  HOW_TO_GET_BROWSER,
  HOW_TO_JUDGE,
  HOW_TO_VARY,
} from '../guide/text'
import { oneLine } from '../guide/unseen'
import { STILL_ASKING, isUnseen, movedOn, sendFor, withoutLine } from './act'
import type { Seen } from './act'
import { Why, atWork, changeDesign, failed } from './change-design'
import type { LineKept } from './change-design'
import {
  RUN_CRITIQUE,
  judgingNow,
  noteJudgeAsked,
  noteJudgeDropped,
} from './critique'
import { contentPrint, printOf, readLine } from './keep'
import type { Sums } from './keep'
import { slashed, statOf } from './place'

export const ONCE_DONE = 'You can choose once Claude is done.'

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
  // `missing` as `missingFrom` lists it
  | { do: 'missing'; seen: Seen; missing: string[] }
  | { do: 'browser'; seen: Seen }
  // `from` as the file had it when it was drawn; `isBack` puts back a value
  | {
      do: 'token'
      seen: Seen
      name: string
      from: string
      to: string
      isBack?: true
    }
  | { do: 'finding'; seen: Seen; finding: Finding }
  | { do: 'critique'; seen: Seen }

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

/** The screens that have variants nobody chose between yet. */
export async function variantsIn(
  $: EngineInterface,
  home: string,
): Promise<string[]> {
  const names = await screenNames($, home).catch(() => [])
  const found: string[] = []

  for (const name of names.filter(each => SCREEN_NAME.test(each))) {
    if ((await variantsOf($, home, name)).length > 0) found.push(name)
  }

  return found
}

/** What is chosen between: the screen as it is, and the variant looked at. */
export function pickPrint(
  $: EngineInterface,
  home: string,
  { screen, pick }: Pick<Look, 'screen' | 'pick'>,
  sums?: Sums,
): Promise<string> {
  return printOf(
    $,
    home,
    [...new Set([mockup(screen, 'original'), mockup(screen, pick)])],
    sums,
  )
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

/** `sendFor`, whose refusal says nothing here of an approval. */
async function askOf(
  $: EngineInterface,
  place: Place,
  kept: LineKept,
  asked: Parameters<typeof sendFor>[3],
): Promise<Outcome> {
  const outcome = await sendFor($, place, kept, asked)

  return outcome.is === 'refused' ? { ...outcome, is: 'failed' } : outcome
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

  const sent = `Change ${what} (${state}, ${width}px): ${text}`

  return askOf($, place, found.kept, {
    is: 'asked',
    text: sent,
    short: `Claude is changing ${screen}`,
    how: HOW_TO_CHANGE,
    asked: {
      what: 'wish',
      typed: 'make the change I asked for',
      wish: {
        what: `your change to ${screen}`,
        doing: `Claude is changing ${screen}`,
        sent,
        words: wordsOf(look),
        was: found.was,
      },
    },
    whenTaken: () => keepWords($, look, ''),
  })
}

const wordsOf = ({ screen, pick }: Look) => `${screen} ${pick}`

/** The words typed for what is looked at, that Claude does not have yet. */
export async function wordsFor(
  $: EngineInterface,
  look: Look,
): Promise<string | undefined> {
  const { value } = await $.state.get({ plugin: 'factory', key: 'words' })

  return value?.[wordsOf(look)]
}

/** Keeps the words typed for what is looked at, or forgets them with `''`. */
export async function keepWords(
  $: EngineInterface,
  look: Look,
  text: string,
): Promise<void> {
  const { value } = await $.state.get({ plugin: 'factory', key: 'words' })
  const { [wordsOf(look)]: _, ...others } = value ?? {}

  await $.state.set(
    { plugin: 'factory', key: 'words' },
    text === '' ? others : { ...others, [wordsOf(look)]: text },
  )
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
  const [a, b, c] = LETTERS.map(letter => `.factory/${mockup(screen, letter)}`)

  const sent = `Make 3 variants of the ${screen} screen, each a different direction, for me to choose from: ${a}, ${b} and ${c}. Leave the screen itself as it is.`

  return askOf($, place, found.kept, {
    is: 'asked',
    text: sent,
    short: `Claude is making 3 variants of ${screen}`,
    how: HOW_TO_VARY,
    asked: {
      what: 'wish',
      typed: `make 3 variants of ${screen}`,
      wish: {
        what: `the 3 variants of ${screen}`,
        doing: `Claude is making 3 variants of ${screen}`,
        sent,
        was: found.was,
      },
    },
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

  return askOf($, place, found.kept, {
    is: 'asked',
    text: 'Finish the design and hand it over for me to look at.',
    short: 'Claude is finishing the design',
    how: HOW_TO_CHECK,
    asked: { what: 'check', typed: 'finish the design and hand it over' },
  })
}

/** Has Claude add the screens and the states that the flows name. */
export async function addMissing(
  $: EngineInterface,
  place: Place,
  { seen, missing }: DesignAct & { do: 'missing' },
): Promise<Outcome> {
  const found = await atWork($, place, seen)

  if ('refused' in found) return failed(found.refused)

  const sent = `Add what the flows need and the screens do not have yet: ${missing.join(', ')}.`

  return askOf($, place, found.kept, {
    is: 'asked',
    text: sent,
    short: 'Claude is adding what is missing',
    how: HOW_TO_CHANGE,
    asked: {
      what: 'wish',
      typed: 'add what is missing from the screens',
      wish: {
        what: 'the missing states',
        doing: 'Claude is adding what is missing',
        sent,
        was: found.was,
      },
    },
  })
}

/**
 * Has Claude get a browser to take the pictures with. It is asked to ask first,
 * for it is a large download; nothing of the design waits for it.
 */
export async function getBrowser(
  $: EngineInterface,
  place: Place,
  seen: Seen,
): Promise<Outcome> {
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return failed(withoutLine(kept))
  if (isUnseen(kept.line, seen)) return failed(movedOn(kept.line))

  const outcome = await askOf($, place, kept, {
    is: 'asked',
    text: `Get a browser for the pictures in the design studio: Chromium by Playwright, a download of about ${BROWSER_SIZE}. Ask me before you download it.`,
    how: HOW_TO_GET_BROWSER,
    asked: { what: 'browser', typed: 'get a browser for the design studio' },
  })

  return outcome.is === 'asked'
    ? { is: 'done', text: 'Claude asks you before it downloads the browser.' }
    : outcome
}

const JUDGED_ALREADY = 'Claude is judging the design already.'

/** The most of a finding that goes into a prompt. */
const LONGEST_FINDING = 1000

/**
 * Has Claude mend what the critique found. The finding is a model's words, so
 * it goes as one line of no more than a length, and Claude is told what it is.
 */
export async function fixFinding(
  $: EngineInterface,
  place: Place,
  { seen, finding: { screen, text } }: DesignAct & { do: 'finding' },
): Promise<Outcome> {
  if (
    screen !== undefined &&
    !(await isThere($, place, {
      screen,
      pick: 'original',
      state: 'default',
      width: 390,
    }))
  ) {
    return failed(`There is no ${oneLine(screen, 40)} screen any more.`)
  }

  const found = await atWork($, place, seen)

  if ('refused' in found) return failed(found.refused)

  const where = screen === undefined ? '' : ` on ${screen}`
  const of = screen ?? 'the design'
  const sent = `Fix this design finding${where}: ${oneLine(text, LONGEST_FINDING)}`

  return askOf($, place, found.kept, {
    is: 'asked',
    text: sent,
    short: `Claude is fixing ${of}`,
    how: HOW_TO_FIX_FINDING,
    asked: {
      what: 'wish',
      typed: `fix that design finding${where}`,
      wish: {
        what: `the fix of ${of}`,
        doing: `Claude is fixing ${of}`,
        sent,
        was: found.was,
      },
    },
  })
}

/**
 * Has Claude run the critic. It changes no file, so the design stays as it is,
 * ready too, and can be approved meanwhile.
 */
export async function runCritique(
  $: EngineInterface,
  place: Place,
  seen: Seen,
): Promise<Outcome> {
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return failed(withoutLine(kept))
  if (isUnseen(kept.line, seen)) return failed(movedOn(kept.line))

  const running = await judgingNow($)

  if (running) {
    return failed(running.is === 'asked' ? STILL_ASKING : JUDGED_ALREADY)
  }

  const id = crypto.randomUUID()

  // First, for its turn to find it: that may begin before this is through.
  await noteJudgeAsked($, place.home, kept.line, id)

  const outcome = await askOf($, place, kept, {
    is: 'asked',
    text: RUN_CRITIQUE,
    short: 'Claude is having the design judged',
    how: HOW_TO_JUDGE,
    asked: { what: 'critique', typed: 'run a critique of the design', id },
  })

  if (outcome.is !== 'asked') await noteJudgeDropped($, id)

  return outcome
}

/** Whether each file is in the design itself, and not there by a link. */
export async function areOwn(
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
      throw new Why('the copy was not whole')
    }
    if ((await contentPrint($, to)) !== before) {
      throw new Why('it changed meanwhile')
    }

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
    await $.fs
      .remove(fileAt(home, mockup(screen, letter)))
      .catch(() => undefined)
  }

  return variantsOf($, home, screen)
}

const NOT_REMOVED =
  'The variants could not all be removed. Delete them from .factory/design/variants/.'

/**
 * Makes the variant looked at the screen, and removes the three; of the
 * original, only the latter, whatever became of its picture.
 */
export async function useVariant(
  $: EngineInterface,
  place: Place,
  { seen, look, print }: DesignAct & { do: 'use' },
): Promise<Outcome> {
  const { home } = place
  const { screen, pick } = look

  if (!(await isThere($, place, look))) return isGone(look)
  if (pick !== 'original' && (await pickPrint($, home, look)) !== print) {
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

  const removed = async () =>
    (await removeVariants($, home, screen)).length > 0 ? NOT_REMOVED : undefined

  if (pick === 'original') {
    return changeDesign($, place, seen, {
      make: async () => undefined,
      now: `${screen} stays as it is.`,
      before: `${screen} is as it was`,
      busy: ONCE_DONE,
      after: removed,
      isNone: true,
    })
  }

  const letter = letterOf(pick)
  const html = await $.fs.read(fileAt(home, mockup(screen, pick)))

  // Asked here as of every page that can be opened: a screen is one.
  if (activeIn(html).length > 0) {
    return failed(
      `${letter} holds something the factory does not allow in a mockup, so it was not put in the place of ${screen}. Ask Claude to take it out.`,
    )
  }

  return changeDesign($, place, seen, {
    make: () =>
      putInPlace(
        $,
        fileAt(home, mockup(screen, pick)),
        fileAt(home, mockup(screen, 'original')),
      ).catch(error => {
        throw error instanceof Why
          ? error
          : new Why(`${letter} could not be put in its place`)
      }),
    now: `${letter} is the ${screen} screen now.`,
    before: `${screen} is as it was`,
    busy: ONCE_DONE,
    after: removed,
  })
}
