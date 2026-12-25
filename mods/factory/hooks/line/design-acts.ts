import type { EngineInterface } from 'claude-code'

import type { Finding, Letter, Outcome, Place, StateName } from '../../types'
import { inWords } from '../canvas/names'
import { activeIn } from '../checks/active'
import { numbered } from '../checks/station-checks'
import { SCREEN_NAME } from '../docs/brief'
import { screenNames } from '../docs/files'
import { withoutNote } from '../docs/variant-notes'
import {
  BROWSER_SIZE,
  HOW_TO_CHANGE,
  HOW_TO_CHECK,
  HOW_TO_FIX_FINDING,
  HOW_TO_FIX_FINDINGS,
  HOW_TO_GET_BROWSER,
  HOW_TO_JUDGE,
  HOW_TO_MIX,
  HOW_TO_VARY,
} from '../guide/text'
import { oneLine, quoted } from '../guide/unseen'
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
import { addStep, spliceOf } from './history'
import { contentPrint, fingerprint, printOf, readLine } from './keep'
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

/** The part of a screen a change is asked for: what of a `Piece` finds it. */
export type AskedPiece = { name: string; kind: string; tag: string; at: number }

/** What the studio's own buttons do. */
export type DesignAct =
  // `beside`: the variant on show, where they ask with one picked
  | {
      do: 'change'
      seen: Seen
      look: Look
      text: string
      piece?: AskedPiece
      beside?: Letter
    }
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
  // `faults` as they are told to the person, each naming its screen
  | { do: 'findings'; seen: Seen; findings: Finding[]; faults?: string[] }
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

/** The most of a part's own words that goes into a prompt. */
const LONGEST_NAME = 80

const TAG = /^[a-z][a-z0-9-]{0,39}$/i

/**
 * Where a part is, for Claude to find it: `the button "Start" (<button>, line
 * 42 of …)`. Its name is the page's words and not the person's, so it stands
 * in quotes. The line is named only where the file still has that tag there.
 */
async function placeOfPiece(
  $: EngineInterface,
  file: string,
  path: string,
  { name, kind, tag, at }: AskedPiece,
): Promise<string> {
  const words = oneLine(name, LONGEST_NAME)
  const what = /^[a-z]{1,20}$/i.test(kind) ? kind.toLowerCase() : 'part'
  const named = `${what} ${words === '' ? 'without words' : quoted(words)}`

  if (!TAG.test(tag)) return `the ${named} in ${path}`

  const html = await $.fs.read(file).catch(() => '')
  const isStill =
    at >= 0 && new RegExp(`^<${tag}[\\s/>]`, 'i').test(html.slice(at, at + 50))
  const line = html.slice(0, at).split('\n').length

  return `the ${named} (<${tag.toLowerCase()}>, ${isStill ? `line ${line} of` : 'in'} ${path})`
}

/** The variants there are, by their files, for a change that mixes them. */
const variantsTold = (screen: string, letters: Letter[]) =>
  `; its variants are ${letters.map(each => `${letterOf(each)}, .factory/${mockup(screen, each)}`).join('; ')}`

/**
 * Asks Claude for a change to what the person looks at. Their words go as they
 * typed them, and are kept for the field until Claude has them.
 */
export async function changeScreen(
  $: EngineInterface,
  place: Place,
  { seen, look, text, piece, beside: shown }: DesignAct & { do: 'change' },
): Promise<Outcome> {
  if (!(await isThere($, place, look))) return isGone(look)

  const found = await atWork($, place, seen)

  if ('refused' in found) return failed(found.refused)

  const { screen, pick, state, width } = look
  const what =
    pick === 'original'
      ? `the ${screen} screen`
      : `variant ${letterOf(pick)} of the ${screen} screen`

  const path = mockup(screen, pick)
  const spot = piece
    ? `, ${await placeOfPiece($, fileAt(place.home, path), `.factory/${path}`, piece)}`
    : ''
  // They may ask for the header of A with the list of B.
  const letters =
    pick === 'original' ? await variantsOf($, place.home, screen) : []
  const beside =
    letters.length > 0
      ? `${variantsTold(screen, letters)}${shown && letters.includes(shown) ? `; I am looking at variant ${letterOf(shown)}` : ''}`
      : ''

  const sent = `Change ${what} (${state}, ${width}px${beside})${spot}: ${text}`

  return askOf($, place, found.kept, {
    is: 'asked',
    text: sent,
    short: `Claude is changing ${screen}`,
    how: beside === '' ? HOW_TO_CHANGE : `${HOW_TO_CHANGE} ${HOW_TO_MIX}`,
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
    whenTaken: async () => {
      // They may have typed other words for it since.
      if (text.startsWith((await wordsFor($, look)) ?? '')) {
        await keepWords($, look, '')
      }
    },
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

  const sent = `Make 3 variants of the ${screen} screen, each a different direction, for me to choose from: ${a}, ${b} and ${c}. Say what each bets on and what it gives up, and recommend one. Leave the screen itself as it is.`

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

/** The most that is named in one request; the rest are counted. */
const MOST_FIXED = 40

/**
 * Has Claude mend all that was found in one go: what the critique says, and
 * what was measured. All of it is cleaned as one finding is, for the critic's
 * words are a model's and a fault names words of the page.
 */
export async function fixFindings(
  $: EngineInterface,
  place: Place,
  { seen, findings, faults = [] }: DesignAct & { do: 'findings' },
): Promise<Outcome> {
  const names = (await screenNames($, place.home)).filter(each =>
    SCREEN_NAME.test(each),
  )
  const all = [
    ...new Set([
      ...faults.map(fault => oneLine(fault, LONGEST_FINDING)),
      // One of a screen that is gone since has nothing left to mend.
      ...findings
        .filter(({ screen }) => screen === undefined || names.includes(screen))
        .map(
          ({ screen, text }) =>
            `${screen ?? 'the design'}: ${oneLine(text, LONGEST_FINDING)}`,
        ),
    ]),
  ].filter(each => each !== '')

  if (all.length === 0) return failed('There is nothing left to fix.')

  const found = await atWork($, place, seen)

  if ('refused' in found) return failed(found.refused)

  const more = all.length - MOST_FIXED
  const sent = `Fix all of this in the design, each cause once, and every place like it too:
${numbered(all.slice(0, MOST_FIXED))}${more > 0 ? `\n${more} more are not named here: have the design judged again after these.` : ''}`

  return askOf($, place, found.kept, {
    is: 'asked',
    text: sent,
    short: 'Claude is fixing all that was found',
    how: HOW_TO_FIX_FINDINGS,
    asked: {
      what: 'wish',
      typed: 'fix all that was found in the design',
      wish: {
        what: 'the fixes',
        doing: 'Claude is fixing all that was found',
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

/**
 * Whether each file is in the design itself, and not there by a link; one of
 * `made`, which is not there yet, goes by the folder it is to be made in.
 */
export async function areOwn(
  $: EngineInterface,
  home: string,
  paths: string[],
  made: string[] = [],
): Promise<boolean> {
  const design = await statOf($, fileAt(home, 'design'))

  for (const path of paths) {
    const file = await statOf($, fileAt(home, path))
    const own = `${slashed(design?.realPath ?? '')}/${path.slice('design/'.length)}`

    if (file === null && made.includes(path)) {
      const upTo = (whole: string) => whole.slice(0, whole.lastIndexOf('/'))
      const folder = await statOf($, fileAt(home, upTo(path)))

      if (folder && slashed(folder.realPath ?? '') !== upTo(own)) return false
      continue
    }
    if (file?.kind !== 'file' || slashed(file.realPath ?? '') !== own) {
      return false
    }
  }

  return true
}

/** Takes what a variant says of itself out of the copy that becomes a screen. */
async function dropNote($: EngineInterface, copy: string): Promise<void> {
  const html = await $.fs.read(copy)
  const clean = withoutNote(html)

  // What is no UTF-8 would not come back as it was, so it keeps its note.
  if (clean === html || html.includes('\ufffd')) return

  await $.fs.write(copy, clean)
  if ((await $.fs.read(copy)) !== clean) throw new Why('the copy was not whole')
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
    await dropNote($, copy)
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

  const main = mockup(screen, 'original')
  const textsOf = async (paths: string[]) => {
    const texts = new Map<string, string>()

    for (const path of paths) {
      const text = await $.fs.read(fileAt(home, path)).catch(() => undefined)

      if (text !== undefined) texts.set(path, text)
    }

    return texts
  }
  const paths = [main, ...all.map(each => mockup(screen, each))]
  const texts = await textsOf(paths)
  const first = await fingerprint($, home, 'design').catch(() => undefined)

  /** Has it be undone in one go: the screen as it was, and the variants. */
  const noted = async () => {
    const after = await fingerprint($, home, 'design')
    const left = await textsOf(paths)
    const files = [...texts].flatMap(([path, was]) => {
      const is = left.get(path)

      return was === is
        ? []
        : [
            {
              path,
              splices: [spliceOf(was, is ?? '')],
              ...(is === undefined && { none: 'after' as const }),
            },
          ]
    })
    const told =
      pick === 'original'
        ? `${inWords(screen)} kept as it was`
        : `${letterOf(pick)} in place of ${inWords(screen)}`

    if (first !== undefined && files.length > 0) {
      await addStep($, { told, files }, first, after)
    }
  }
  const removed = async () => {
    const isLeft = (await removeVariants($, home, screen)).length > 0

    await noted().catch(() => undefined)

    return isLeft ? NOT_REMOVED : undefined
  }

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

  // Asked here as of every page that can be opened: a screen is one, and it is
  // the variant without its note.
  if ([html, withoutNote(html)].some(each => activeIn(each).length > 0)) {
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
