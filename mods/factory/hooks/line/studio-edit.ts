import type { EngineInterface } from 'claude-code'

import type {
  Corner,
  History,
  Outcome,
  PieceStyle,
  Place,
  Side,
  Step,
  StudioEdit,
  TokenEdit,
} from '../../types'
import { styleFor, tokenFor } from '../checks/part-value'
import { lengthIn } from '../checks/token-colour'
import { px, spokenOf } from '../canvas/names'
import { SCREEN_NAME } from '../docs/brief'
import { screenNames } from '../docs/files'
import {
  alike,
  apply,
  elementsIn,
  joined,
  movedTo,
  reversed,
  setStyle,
  setStyleText,
  setWords,
  styleText,
  wordsIn,
} from '../docs/markup'
import type { Element, Splice } from '../docs/markup'
import { inOneLine, parseTokens, setToken } from '../docs/tokens'
import type { Token } from '../docs/tokens'
import { oneLine } from '../guide/unseen'
import { isHeld, takeUp } from '../panes/press'
import { screensInOrder } from '../panes/screens-tab'
import { look, viewOf } from '../panes/view'
import type { Seen } from './act'
import { endAims, moveAims } from './aim'
import { alone } from './alone'
import { canvasOf, failCanvas, noteCanvas } from './canvas'
import { Why, beginChange, failed, notMade } from './change-design'
import { isChildSession } from './command'
import { areOwn } from './design-acts'
import { faintIn, noteEdit } from './edit-token'
import { MOST_STEPS, fitting, historyOf, spliceOf } from './history'
import { dropAnswer, fingerprint, readLine } from './keep'

export { tokensFor } from '../checks/part-value'
export type { Kind } from '../checks/part-value'
export { movedTo } from '../docs/markup'
export { historyOf } from './history'

const HISTORY = { plugin: 'factory', key: 'history' } as const

/** How long the person has to have made no further change before the check. */
const PAUSE_MS = 900

/** The most of a part's or a token's words that an answer says. */
const MOST_SAID = 40
const LONGEST_VALUE = 80

/** Longer than any words on one part of a screen. */
const LONGEST_WORDS = 2000

const TOKENS = 'design/tokens.css'

const ONLY_BY_HAND =
  'Only the person changes the design from here, and Claude started this session, so nothing was done.'

const HELD = 'The factory is still at what you pressed last. Try again in a moment.'

const ELSEWHERE =
  'Another session may be at work on the design. Try again once it is done.'

const PICK_AGAIN = 'The screen changed meanwhile. Pick it again.'

const NOTHING_LEFT =
  'Claude changed the design since, so there is nothing of yours to undo.'

export const NOTHING_BY_HAND = 'Nothing of it was changed by hand.'

const LED_AWAY =
  'A link leads out of the design folder, so nothing was changed. Ask Claude to put the files themselves there.'

const NOT_CHECKED =
  'The design could not be checked. Have Claude finish it, and it is handed over.'

const NOT_READ =
  'A file of the design holds characters that can’t be read, so nothing was changed. Ask Claude to save it as UTF-8.'

type Folder = 'screens' | 'variants'

/** A change worked out and not made yet. */
type Plan = {
  step: Step
  now: string // what is said once it is made
  warning?: string | undefined
  edit?: TokenEdit
}

const pathOf = (folder: Folder, name: string) => `design/${folder}/${name}.html`

/** A name that is one, for a file to be looked for by it. */
const isName = (folder: Folder, name: string) =>
  SCREEN_NAME.test(folder === 'variants' ? name.replace(/-[abc]$/, '') : name)

type Page = { name: string; path: string; html: string; elements: Element[] }

/** A mockup as it is, or undefined where there is none by that name. */
async function pageOf(
  $: EngineInterface,
  home: string,
  folder: Folder,
  name: string,
): Promise<Page | undefined> {
  if (!isName(folder, name)) return undefined

  const path = pathOf(folder, name)
  const html = await $.fs
    .read(`${home}/.factory/${path}`)
    .catch(() => undefined)

  return html === undefined
    ? undefined
    : { name, path, html, elements: elementsIn(html) }
}

/** The part that was picked, or undefined where another is there now. */
const pickedIn = ({ elements }: Page, at: number, tag: string) =>
  elements.find(each => each.at === at && each.tag === tag.toLowerCase())

type Found = { page: Page; elements: Element[] }

/**
 * The parts like one, on every screen, the one's own first. A variant stands
 * by itself: it is tried against the screens, and not one with them.
 */
async function likeOf(
  $: EngineInterface,
  home: string,
  folder: Folder,
  page: Page,
  one: Element,
): Promise<Found[]> {
  const found = [{ page, elements: alike(page.elements, one) }]

  if (folder === 'variants') return found

  for (const name of await screenNames($, home)) {
    if (name === page.name) continue

    const other = await pageOf($, home, folder, name)

    if (other) found.push({ page: other, elements: alike(other.elements, one) })
  }

  return found.filter(({ elements }) => elements.length > 0)
}

/**
 * How many parts a change for all alike is made to, in every state, and on how
 * many screens; one on one where the picked part is not there any more.
 */
export async function likeCount(
  $: EngineInterface,
  home: string,
  folder: Folder,
  name: string,
  at: number,
  tag: string,
): Promise<{ parts: number; screens: number }> {
  const page = await pageOf($, home, folder, name)
  const one = page && pickedIn(page, at, tag)

  if (!page || !one) return { parts: 1, screens: 1 }

  const found = await likeOf($, home, folder, page, one)

  return {
    parts: Math.max(
      found.reduce((all, { elements }) => all + elements.length, 0),
      1,
    ),
    screens: Math.max(found.length, 1),
  }
}

/** Each setting as the panel names it. */
const SETTINGS: Record<keyof PieceStyle, string> = {
  fill: 'fill',
  ink: 'colour',
  size: 'text size',
  weight: 'weight',
  leading: 'line height',
  align: 'alignment',
  padding: 'space inside',
  margin: 'space around',
  gap: 'gap',
  radius: 'corners',
  isHidden: 'shown',
}

const EDGES: Record<Side | Corner, string> = {
  top: 'top',
  right: 'right',
  bottom: 'bottom',
  left: 'left',
  topLeft: 'top left',
  topRight: 'top right',
  bottomRight: 'bottom right',
  bottomLeft: 'bottom left',
}

/** A setting of a style by its name, with the sides or corners it is of. */
function settingOf(style: PieceStyle, key: keyof PieceStyle): string {
  const value = style[key]

  if (key === 'isHidden' && value === true) return 'hidden'
  if (value === null || typeof value !== 'object') return SETTINGS[key]

  const edges = (Object.keys(value) as (keyof typeof EDGES)[]).filter(
    edge => (value as Record<string, unknown>)[edge] !== undefined,
  )

  return `${SETTINGS[key]} (${listOf(edges.map(edge => EDGES[edge]))})`
}

/** Whether a setting is only put back, on every side it is of. */
const isBackIn = (value: PieceStyle[keyof PieceStyle]) =>
  value === null ||
  (typeof value === 'object' &&
    Object.values(value).every(each => each == null))

const listOf = (words: string[]) =>
  words.length < 2
    ? words.join('')
    : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

const counted = (count: number, one: string) =>
  `${count} ${count === 1 ? one : `${one}s`}`

/** A part by its words, or by its label, or by what it is. */
function nameOf({ html }: Page, element: Element): string {
  const label = element.attributes.find(({ name }) =>
    /^(?:aria-label|alt|placeholder)$/.test(name),
  )?.value

  return (
    oneLine(wordsIn(html, element) || label || '', MOST_SAID) ||
    (element.tag === 'svg' || element.tag === 'img' ? 'Picture' : 'Part')
  )
}

const placesIn = (found: Found[]) => {
  const parts = found.reduce((all, { elements }) => all + elements.length, 0)
  const where =
    found.length === 1
      ? found[0]!.page.name
      : counted(found.length, 'screen')

  return { parts, where }
}

/** What a change of a style is said to be: `Colour of 6 parts on 3 screens.` */
function styleTold(style: PieceStyle, found: Found[], name: string): string {
  const { isHidden, ...looks } = style
  const { parts, where } = placesIn(found)
  const what = `${parts === 1 ? name : counted(parts, 'part')} on ${where}`
  const keys = (Object.keys(looks) as (keyof typeof looks)[]).filter(
    key => looks[key] !== undefined,
  )
  const isBack = keys.length > 0 && keys.every(key => isBackIn(looks[key]))
  const said = capital(listOf(keys.map(key => settingOf(style, key))))
  const back = isBack ? `, as ${keys.length > 1 ? 'they were' : 'it was'}` : ''
  const shown =
    isHidden === undefined
      ? ''
      : `${isHidden ? 'Hidden' : 'Shown again'}: ${what}.`

  return [
    keys.length > 0
      ? `${said} of ${what}${back}.`
      : '',
    shown,
  ]
    .filter(Boolean)
    .join(' ')
}

type Refused = { refused: string }

/** Works out the splices of each file, those with none left out. */
function stepOf(
  told: string,
  found: Found[],
  change: (page: Page, element: Element) => Splice[],
): Step {
  return {
    told,
    files: found
      .map(({ page, elements }) => ({
        path: page.path,
        splices: elements.flatMap(each => change(page, each)),
      }))
      .filter(({ splices }) => splices.length > 0),
  }
}

async function tokensOf($: EngineInterface, home: string): Promise<Token[]> {
  return parseTokens(await $.fs.read(`${home}/.factory/${TOKENS}`)).tokens
}

async function stylePlan(
  $: EngineInterface,
  home: string,
  { folder, name, at, tag, style: asked, isAlike }: StudioEdit & { do: 'style' },
): Promise<Plan | Refused> {
  const page = await pageOf($, home, folder, name)
  const one = page && pickedIn(page, at, tag)

  if (!page || !one || alike([one], one).length === 0) {
    return { refused: PICK_AGAIN }
  }

  const read = styleFor(asked, await tokensOf($, home))

  if ('refused' in read) return read

  const { style } = read
  const found = isAlike
    ? await likeOf($, home, folder, page, one)
    : [{ page, elements: [one] }]
  const keys = (Object.keys(style) as (keyof PieceStyle)[]).filter(
    key => style[key] !== undefined,
  )

  return {
    step: stepOf(
      `${nameOf(page, one)}: ${listOf(keys.map(key => settingOf(style, key)))}`,
      found,
      ({ html }, element) => setStyle(html, element, style),
    ),
    now: styleTold(style, found, nameOf(page, one)),
  }
}

/** Words to be compared: as they are read, whatever a style makes of them. */
const asRead = (words: string) =>
  words.replace(/\s+/g, ' ').trim().toLowerCase()

async function wordsPlan(
  $: EngineInterface,
  home: string,
  { folder, name, at, tag, from, to, isAlike }: StudioEdit & { do: 'words' },
): Promise<Plan | Refused> {
  const page = await pageOf($, home, folder, name)
  const one = page && pickedIn(page, at, tag)

  if (!page || !one) return { refused: PICK_AGAIN }

  const was = wordsIn(page.html, one)

  // A character reference that is not known here can't be compared.
  if (!/&[a-z][a-z\d]*;/i.test(was) && asRead(was) !== asRead(from)) {
    return { refused: PICK_AGAIN }
  }

  const words = to.replace(/\s+/g, ' ').trim()

  if (words === '') {
    return { refused: 'Type some words, or hide the part.' }
  }
  if (words.length > LONGEST_WORDS) {
    return { refused: 'That is too long for one part of a screen.' }
  }
  if (oneLine(words, LONGEST_WORDS) !== words) {
    return {
      refused:
        'There is something in it that can’t be seen. Type it by hand.',
    }
  }
  if (
    alike([one], one).length === 0 ||
    setWords(page.html, one, words) === undefined
  ) {
    return {
      refused: 'That part holds more than words. Pick the words themselves.',
    }
  }

  const all = isAlike
    ? await likeOf($, home, folder, page, one)
    : [{ page, elements: [one] }]
  const found = all
    .map(({ page: its, elements }) => ({
      page: its,
      elements: elements.filter(
        each =>
          wordsIn(its.html, each) === was &&
          setWords(its.html, each, words) !== undefined,
      ),
    }))
    .filter(({ elements }) => elements.length > 0)
  const { parts, where } = placesIn(found)
  const before = oneLine(was, MOST_SAID) || 'The part'
  const among = parts > 1 ? `, in ${counted(parts, 'part')} on ${where}` : ''

  return {
    step: stepOf(
      `${before}: words`,
      found,
      ({ html }, element) => setWords(html, element, words) ?? [],
    ),
    now: `${before} now says ${oneLine(words, MOST_SAID)}${among}.`,
  }
}

/** The last mockup that was read as it was before, for a drawing to ask often. */
const befores = new Map<string, { print: string; html: string; before: string }>()
const MOST_BEFORES = 40

/**
 * A mockup as it was before the first of the person's changes that is still
 * known. Every element of it is there now, and by the same number.
 */
function beforeHand(
  home: string,
  { path, html }: Page,
  history: History | null,
  print: string,
): string {
  // Someone else changed the design since, and how it was is theirs.
  if (history?.print !== print) return html

  const key = `${home}/${path}`
  const known = befores.get(key)

  if (known?.print === print && known.html === html) return known.before

  let before = html

  for (const { files } of history.past.toReversed()) {
    const its = files.find(each => each.path === path)
    const was = its && !its.none ? apply(before, reversed(its.splices)) : undefined

    if (!its) continue
    if (was === undefined) break
    // A variant that was put in its place is where it began.
    if (
      its.splices.some(each => /</.test(each.was + each.is)) &&
      !isSameBuild(elementsIn(was), elementsIn(before))
    ) {
      break
    }

    before = was
  }

  befores.delete(key)
  befores.set(key, { print, html, before })
  if (befores.size > MOST_BEFORES) befores.delete(befores.keys().next().value!)

  return before
}

const isSameBuild = (one: Element[], other: Element[]) =>
  one.length === other.length &&
  one.every(({ tag }, at) => tag === other[at]!.tag)

/** What gives the parts found the `style` they had before. */
function backSplices(
  home: string,
  { page, elements }: Found,
  history: History | null,
  print: string,
): Splice[] {
  const before = beforeHand(home, page, history, print)

  if (before === page.html) return []

  const its = elementsIn(before)

  return elements.flatMap(each => {
    const was = its[page.elements.indexOf(each)]

    return was
      ? setStyleText(page.html, each, styleText(before, was))
      : []
  })
}

/** Whether a change by hand is known that a part can be put back from. */
export async function canPutBack(
  $: EngineInterface,
  home: string,
  { folder, name, at, tag, isAlike }: Omit<StudioEdit & { do: 'back' }, 'do' | 'run'>,
  print: string | undefined,
): Promise<boolean> {
  const history = await historyOf($)

  if (!history || history.past.length === 0 || history.print !== print) {
    return false
  }

  const page = await pageOf($, home, folder, name)
  const one = page && pickedIn(page, at, tag)

  if (!page || !one) return false

  const found = isAlike
    ? await likeOf($, home, folder, page, one)
    : [{ page, elements: [one] }]

  return found.some(
    each => backSplices(home, each, history, print).length > 0,
  )
}

async function backPlan(
  $: EngineInterface,
  home: string,
  { folder, name, at, tag, isAlike }: StudioEdit & { do: 'back' },
  print: string,
): Promise<Plan | Refused> {
  const page = await pageOf($, home, folder, name)
  const one = page && pickedIn(page, at, tag)

  if (!page || !one) return { refused: PICK_AGAIN }

  const history = await historyOf($)
  const all = isAlike
    ? await likeOf($, home, folder, page, one)
    : [{ page, elements: [one] }]
  const files = all
    .map(found => ({
      path: found.page.path,
      splices: backSplices(home, found, history, print),
    }))
    .filter(({ splices }) => splices.length > 0)

  if (files.length === 0) return { refused: NOTHING_BY_HAND }

  const { parts, where } = placesIn(all)
  const what = nameOf(page, one)

  return {
    step: { told: `${what}: as it was`, files },
    now: `${parts === 1 ? what : counted(parts, 'part')} on ${where}, as before.`,
  }
}

async function tokenPlan(
  $: EngineInterface,
  home: string,
  { name, from, to: typed }: StudioEdit & { do: 'token' },
): Promise<Plan | Refused> {
  const css = await $.fs.read(`${home}/.factory/${TOKENS}`)
  const { tokens } = parseTokens(css)
  const token = tokens.findLast(each => each.name === name)

  if (!token) {
    return { refused: `There is no ${oneLine(name, MOST_SAID)} any more.` }
  }

  const read = tokenFor(token, typed, tokens)

  if ('refused' in read) return read
  if (token.value !== from) {
    return { refused: `${name} changed meanwhile. Look at it as it is now.` }
  }

  const to = read.value
  const next = setToken(css, name, to)
  const length = /^-?[\d.]+rem$/.test(to) ? lengthIn(to, tokens) : undefined
  const said =
    length === undefined ? oneLine(inOneLine(to), LONGEST_VALUE) : px(length)

  return {
    step: {
      told: spokenOf(name),
      files:
        next === css
          ? []
          : [{ path: TOKENS, splices: [spliceOf(css, next)] }],
    },
    now: `${spokenOf(name)} is ${said} now.`,
    warning: faintIn(tokens, name, to),
    edit: { name, from, to },
  }
}

function planOf(
  $: EngineInterface,
  home: string,
  edit: StudioEdit,
  print: string,
): Promise<Plan | Refused> {
  switch (edit.do) {
    case 'back':
      return backPlan($, home, edit, print)
    case 'style':
      return stylePlan($, home, edit)
    case 'words':
      return wordsPlan($, home, edit)
    case 'token':
      return tokenPlan($, home, edit)
  }
}

/** Files that were changed and could not be put back as they were. */
class Half extends Why {}

const copyOf = (file: string) => {
  const cut = file.lastIndexOf('/') + 1

  // A name that is no mockup's, and that no print takes in.
  return `${file.slice(0, cut)}.${file.slice(cut)}.new`
}

/** Has the file hold the text in one step. */
async function put(
  $: EngineInterface,
  file: string,
  text: string,
): Promise<void> {
  const copy = copyOf(file)

  try {
    await $.fs.write(copy, text)
    await $.fs.rename(copy, file)
  } catch (error) {
    await $.fs.remove(copy).catch(() => undefined)
    throw error
  }
}

/** A file and its text; undefined where there is none, before or after. */
type Text = {
  file: string
  before: string | undefined
  after: string | undefined
}

/**
 * Writes all of the files or none: each beside its own first, for a full disk
 * to be known before any is changed. Throws with every one as it was, or
 * `Half` where that could not be had again.
 */
async function writeAll($: EngineInterface, texts: Text[]): Promise<void> {
  const done: Text[] = []

  try {
    for (const { file, after } of texts) {
      if (after !== undefined) await $.fs.write(copyOf(file), after)
    }
    for (const text of texts) {
      if ((await textIn($, text.file)) !== text.before) {
        throw new Why('the files changed meanwhile')
      }

      await (text.after === undefined
        ? $.fs.remove(text.file)
        : $.fs.rename(copyOf(text.file), text.file))
      done.push(text)
    }
  } catch (error) {
    for (const { file } of texts) {
      await $.fs.remove(copyOf(file)).catch(() => undefined)
    }

    const stuck: string[] = []

    for (const { file, before } of done) {
      await (before === undefined
        ? $.fs.remove(file)
        : put($, file, before).catch(() => $.fs.write(file, before)))
        .catch(() => stuck.push(file.slice(file.lastIndexOf('/') + 1)))
    }

    throw stuck.length > 0
      ? new Half(
          `Only a part of the change was made, and these files could not be put back: ${stuck.join(', ')}. Ask Claude to look at them.`,
        )
      : error
  }
}

function textIn($: EngineInterface, file: string): Promise<string | undefined> {
  return $.fs.read(file).catch(() => undefined)
}

/**
 * The files with the step made, or undefined where one does not fit it. The
 * variants may have been made anew since: those stay as they are.
 */
async function textsOf(
  $: EngineInterface,
  home: string,
  { told, files }: Step,
): Promise<{ texts: Text[]; step: Step } | undefined> {
  const texts: Text[] = []
  const fit: Step['files'] = []

  for (const each of files) {
    const { path, splices, none } = each
    const file = `${home}/.factory/${path}`
    const before = await textIn($, file)
    const isThere = (before === undefined) === (none === 'before')
    const after = isThere ? apply(before ?? '', splices) : undefined

    if (after === undefined) {
      if (path.startsWith('design/variants/')) continue

      return undefined
    }

    texts.push({ file, before, after: none === 'after' ? undefined : after })
    fit.push(each)
  }

  return { texts, step: { told, files: fit } }
}

/** Where the picked part stood before the changes that moved it to `to`. */
let trail: { file: string; before: number[]; to: number } | undefined

/**
 * Where the part stands that is asked about: a second press comes faster than
 * the panel is drawn again, and still says where the picked part was.
 */
async function placeNow(
  $: EngineInterface,
  file: string,
  at: number,
): Promise<number> {
  return trail?.file === file &&
    trail.before.includes(at) &&
    (await viewOf($)).piece === trail.to
    ? trail.to
    : at
}

/** Keeps the picked part picked, where the change moved it in its file. */
async function followPiece(
  $: EngineInterface,
  home: string,
  { files }: Step,
): Promise<void> {
  const { piece, screen, mode, pick } = await viewOf($)

  if (piece == null) return

  const names = await screensInOrder($, home)
  const name = names.find(each => each === screen) ?? names[0]
  const path =
    mode === 'variants' && pick !== 'original'
      ? pathOf('variants', `${name}-${pick}`)
      : pathOf('screens', name ?? '')
  const splices = files.find(each => each.path === path)?.splices ?? []
  const to = movedTo(splices, piece)

  // Another may have been picked meanwhile.
  if (to !== piece && (await viewOf($)).piece === piece) {
    const file = `${home}/${path}`
    const before =
      trail?.file === file && trail.to === piece ? trail.before : []

    trail = { file, before: [...before, piece].slice(-MOST_STEPS), to }
    await look($, { piece: to })
  }
}

/**
 * What the person saw, or the same design at its next version: the check of
 * their own last change ends as they make another, and that is nothing new.
 */
async function sameDesign(
  $: EngineInterface,
  place: Place,
  seen: Seen,
  print: string,
): Promise<Seen> {
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return seen

  const { station, systemVersion } = kept.line
  const isNext =
    station === 'design' &&
    seen.station === 'design' &&
    systemVersion === seen.systemVersion + 1 &&
    (await historyOf($))?.print === print

  return isNext ? { ...seen, systemVersion } : seen
}

let latest = 0

/** Has the design checked as one that the person changed. */
export async function checkAsOwn($: EngineInterface): Promise<void> {
  await noteCanvas($, 'checking').catch(() => undefined)
  checkSoon($)
}

/** Has the design checked once the person has paused. */
function checkSoon($: EngineInterface): void {
  const mine = ++latest

  $.clock.after(PAUSE_MS, () => {
    if (mine === latest) void checkNow($, mine)
  })
}

async function checkNow($: EngineInterface, mine: number): Promise<void> {
  try {
    const came = await takeUp($)

    // Another check, or a press, is at it: this one follows.
    if (came === 'busy' && mine === latest) checkSoon($)
    // Whoever has it now, it is not the person's own to be checked.
    if (
      came === 'none' &&
      mine === latest &&
      (await canvasOf($))?.is === 'checking'
    ) {
      await noteCanvas($, null)
    }
  } catch {
    if (mine === latest) await failCanvas($, NOT_CHECKED).catch(() => undefined)
  }
}

/** Makes a planned change, or answers why it is not made. */
async function make(
  $: EngineInterface,
  place: Place,
  asSeen: Seen,
  { step, now, warning, edit }: Plan,
  texts: Text[],
  print: string,
  next: (after: string) => History,
): Promise<Outcome> {
  const { home } = place
  const seen = await sameDesign($, place, asSeen, print)
  // A variant is no part of the design until it is chosen, so one that is
  // ready stays so, and there is nothing to check.
  const isNone = step.files.every(({ path }) =>
    path.startsWith('design/variants/'),
  )
  const before = 'The design is as it was'
  const begun = await beginChange($, place, seen, {
    now,
    before,
    elsewhere: ELSEWHERE,
    ...(warning !== undefined && { warning }),
    ...(edit && { edit }),
    ...(isNone && { isNone }),
  })

  if ('refused' in begun) return failed(begun.refused)

  try {
    await writeAll($, texts)
  } catch (error) {
    await begun.takeBack()

    return failed(
      error instanceof Half ? error.message : notMade(before, error),
    )
  }

  // From here on it is made, and whatever fails takes nothing of that back.
  followWaiting(home, step)
  if (edit) {
    await noteEdit($, { do: 'token', seen, ...edit }).catch(() => undefined)
  }

  const after = await fingerprint($, home, 'design').catch(() => undefined)

  await begun.note(after)
  await $.state
    .set(HISTORY, after === undefined ? null : fitting(next(after)))
    .catch(() => undefined)
  await followPiece($, home, step).catch(() => undefined)
  // What was said last is of the files as they were; what the design itself
  // lacks is so still after a step of variants alone.
  await dropAnswer($, isNone).catch(() => undefined)
  if (!isNone) await checkAsOwn($)

  return {
    is: 'done',
    ...(warning !== undefined && { isWarning: true }),
    text: warning === undefined ? now : `${now} ${warning}`,
  }
}

/** The changes that wait for one before them, and which files they are of. */
const waiting = new Set<{ home: string; edit: StudioEdit }>()

/** Has them find their part where a change made meanwhile moved it to. */
function followWaiting(home: string, { files }: Step): void {
  for (const { path, splices } of files) moveAims(`${home}/${path}`, splices)
  for (const each of waiting) {
    const { edit } = each

    if (each.home !== home || edit.do === 'token') continue

    const path = pathOf(edit.folder, edit.name)
    const splices = files.find(file => file.path === path)?.splices ?? []

    each.edit = { ...edit, at: movedTo(splices, edit.at) }
  }
}

/** The aims that a change makes an end of, which they knew nothing of. */
function endAimsOf(home: string, edit: StudioEdit): void {
  if (edit.do === 'token') {
    endAims({ file: `${home}/${TOKENS}`, at: 0, what: [edit.name] })
  } else if (edit.do === 'style' || edit.do === 'back') {
    const { folder, name, at } = edit

    endAims({
      file: `${home}/${pathOf(folder, name)}`,
      at,
      what: Object.keys(edit.do === 'back' ? SETTINGS : edit.style),
    })
  }
}

/**
 * Whether another of the same presses waits, which goes further than this one:
 * it is made in its place, from what there is as this one would have been.
 */
function isOutrun({ home, edit }: { home: string; edit: StudioEdit }): boolean {
  if (edit.run === undefined) return false

  for (const each of waiting) {
    if (each.home !== home || each.edit.run !== edit.run) continue
    if (each.edit.do === 'token' && edit.do === 'token') {
      each.edit = { ...each.edit, from: edit.from }
    }

    return true
  }

  return false
}

/** The steps with one more, or with that in the last where both are one run. */
function withStep(past: Step[], step: Step, run: string | undefined): Step[] {
  const last = past.at(-1)

  if (run === undefined) return [...past, step]

  const own = [...past, { ...step, run }]

  if (!last || last.run !== run) return own

  const files: Step['files'] = []

  for (const path of new Set(
    [...last.files, ...step.files].map(each => each.path),
  )) {
    const of = ({ files: all }: Step) =>
      all.find(each => each.path === path)?.splices ?? []
    const splices = joined(of(last), of(step))

    if (!splices) return own
    if (splices.length > 0) files.push({ path, splices })
  }

  // There and back again is nothing to undo.
  return files.length > 0
    ? [...past.slice(0, -1), { ...step, run, files }]
    : past.slice(0, -1)
}

const FAILED =
  'The factory could not do that: its files or records could not be read or written. Try again.'

/** One of the person's own changes, after those before it are through. */
async function byHand(
  $: EngineInterface,
  work: () => Promise<Outcome>,
): Promise<Outcome> {
  if (await isChildSession($)) return failed(ONLY_BY_HAND)

  return alone(async () => ((await isHeld($)) ? failed(HELD) : work())).catch(
    () => failed(FAILED),
  )
}

/**
 * Makes a change of the person's on the canvas, at once and without Claude.
 * The design is checked by itself once they have paused, and can't be approved
 * before; the state `canvas` says how that goes. The answer is of the change.
 */
export function editDesign(
  $: EngineInterface,
  place: Place,
  seen: Seen,
  asked: StudioEdit,
): Promise<Outcome> {
  const { home } = place
  const mine = { home, edit: asked }

  if (asked.run === undefined) endAimsOf(home, asked)
  waiting.add(mine)

  return byHand($, async () => {
    waiting.delete(mine)
    if (isOutrun(mine)) return { is: 'done', text: '' }

    let { edit } = mine

    if (edit.do !== 'token') {
      const { folder, name, at } = edit

      if (!isName(folder, name)) return failed(PICK_AGAIN)

      const file = `${home}/${pathOf(folder, name)}`

      edit = { ...edit, at: await placeNow($, file, at) }
    }

    const print = await fingerprint($, home, 'design')
    const plan = await planOf($, home, edit, print)

    if ('refused' in plan) return failed(plan.refused)

    const { step } = plan

    if (step.files.length === 0) {
      return { is: 'done', text: 'It is like that already.' }
    }
    if (!(await areOwn($, home, step.files.map(({ path }) => path)))) {
      return failed(LED_AWAY)
    }

    const texts = (await textsOf($, home, step))?.texts ?? []

    if (texts.length === 0) return failed(PICK_AGAIN)
    // What is no UTF-8 would not be written as it was, nor could be undone.
    if (texts.some(({ before }) => before?.includes('\ufffd'))) {
      return failed(NOT_READ)
    }

    const history = await historyOf($)
    // Those of a design that someone else changed since fit it no more.
    const past = history?.print === print ? history.past : []

    return make($, place, seen, plan, texts, print, after => ({
      past: withStep(past, step, edit.run),
      future: [],
      print: after,
    }))
  }).finally(() => waiting.delete(mine))
}

/** The step with every file's splices the other way round. */
const backwards = ({ told, files }: Step): Step => ({
  told,
  files: files.map(({ path, splices, none }) => ({
    path,
    splices: reversed(splices),
    ...(none && { none: none === 'before' ? 'after' : 'before' }),
  })),
})

function goThrough(
  $: EngineInterface,
  place: Place,
  seen: Seen,
  way: 'undo' | 'redo',
): Promise<Outcome> {
  const { home } = place

  // What a plus counts on from is as it was again.
  endAims()

  return byHand($, async () => {
    const history = await historyOf($)

    if (!history) return failed(`There is nothing to ${way}.`)

    const print = await fingerprint($, home, 'design')
    const isOver = history.print !== print
    let { past, future } = history
    let step: Step | undefined
    let fit: Awaited<ReturnType<typeof textsOf>>

    // One of variants alone, which were made anew since, has nothing left.
    do {
      step = (way === 'undo' ? past : future).at(-1)
      if (!isOver && !step) {
        await $.state.set(HISTORY, { past, future, print })

        return failed(`There is nothing to ${way}.`)
      }
      fit =
        isOver || !step
          ? undefined
          : await textsOf($, home, way === 'undo' ? backwards(step) : step)
      if (fit?.texts.length === 0) {
        if (way === 'undo') past = past.slice(0, -1)
        else future = future.slice(0, -1)
      }
    } while (fit?.texts.length === 0)

    if (!step || !fit) {
      await $.state.set(HISTORY, null)

      return failed(
        way === 'undo'
          ? NOTHING_LEFT
          : NOTHING_LEFT.replace('undo', 'redo'),
      )
    }
    const { texts, step: made } = fit
    const last = step
    const paths = made.files.map(({ path }) => path)
    const anew = made.files.flatMap(({ path, none }) =>
      none === 'before' ? [path] : [],
    )

    if (!(await areOwn($, home, paths, anew))) {
      return failed(LED_AWAY)
    }

    const now = `${way === 'undo' ? 'Undone' : 'Done again'}: ${step.told}.`

    return make($, place, seen, { step: made, now }, texts, print, after =>
      way === 'undo'
        ? { past: past.slice(0, -1), future: [...future, last], print: after }
        : { past: [...past, last], future: future.slice(0, -1), print: after },
    )
  })
}

/** Takes the last of the person's own changes back. */
export function undo(
  $: EngineInterface,
  place: Place,
  seen: Seen,
) {
  return goThrough($, place, seen, 'undo')
}

/** Makes the last one that was taken back again. */
export function redo(
  $: EngineInterface,
  place: Place,
  seen: Seen,
) {
  return goThrough($, place, seen, 'redo')
}
