import type { EngineInterface, RenderSurface } from 'claude-code'

import type {
  Capture,
  Critique,
  Fault,
  Finding,
  Going,
  History,
  Letter,
  Piece,
  StateName,
  View,
} from '../../types'
import { statesOf } from '../checks/design-checks'
import { parseFlows } from '../docs/flows'
import type { Flow, Step } from '../docs/flows'
import { elementsIn, isHiddenByHand, wordsOf } from '../docs/markup'
import { variantNote } from '../docs/variant-notes'
import { isOnItsWay } from '../line/act'
import { aimedOf, aimedToken } from '../line/aim'
import type { Seen } from '../line/act'
import { critiqueOf } from '../line/critique'
import { pickPrint, wordsFor } from '../line/design-acts'
import type { Look } from '../line/design-acts'
import { isWaiting } from '../line/going'
import { fingerprint } from '../line/keep'
import type { LineKept } from '../line/change-design'
import type { Sums } from '../line/keep'
import { isApprovable } from '../line/moves'
import { canPutBack, likeCount } from '../line/studio-edit'
import { contentOf } from '../panes/content'
import type { Content, Shown } from '../panes/content'
import { isStale } from '../panes/critique-tab'
import { lackOf, statesBy } from '../panes/flows-tab'
import { picturesOf, shotPrint, tell } from '../panes/pictures'
import type { Picture, Shot } from '../panes/pictures'
import { isWorking } from '../panes/press'
import { chosenOf } from '../panes/screens-tab'
import { shownOf } from '../panes/shown'
import { readSystem } from '../panes/system-tab'
import type { System } from '../panes/system-tab'

export type Mode = NonNullable<View['mode']>

/** A picture of the canvas, with what it is of. */
export type Drawn = Picture & {
  screen: string
  state: StateName
  pick: Look['pick']
}

/** One of the two to four that are chosen between. */
export type Option = {
  pick: Look['pick']
  drawn: Drawn
  bets?: string | undefined // what it bets on, in its own words
  why?: string | undefined // why it is the one to take, where it is
}

/** One of the screens in a row, in the order a person comes to them. */
export type Stop = {
  screen: string
  state: StateName
  step?: number // of the job; without, it only stands beside
  isLeading: boolean // the next of the row is where it leads
  words?: string | undefined // what is done there to go on
  drawn: Drawn | undefined
}

/** What is wrong, as it was measured or as the critic found it. */
export type Trouble =
  | { from: 'measure'; screen: string; state: StateName; fault: Fault }
  | { from: 'critic'; screen: string | undefined; finding: Finding }

/** A part that a word alone could name says too little to be meant. */
const LEAST_NAME = 4

/** As it is compared: a name that is cut, or in other letters, is the same. */
const spelled = (text: string) =>
  text
    .replace(/\s+/g, ' ')
    .replace(/(?:…|\.\.\.)$/, '')
    .trim()
    .toLowerCase()

/**
 * The part something is wrong with: the one that was measured, or the one the
 * critic calls by its words, else one that is named in what it says, the
 * longest where there are several.
 */
export function partOf(
  trouble: Trouble,
  capture: Capture | undefined,
): Piece | undefined {
  const pieces = capture?.pieces ?? []

  if (trouble.from === 'measure') {
    return pieces.find(({ at }) => at === trouble.fault.at)
  }

  const { text, part } = trouble.finding
  const called = part === undefined ? '' : spelled(part)

  if (called !== '') {
    const all = pieces.filter(({ isHidden }) => !isHidden)
    const own =
      all.find(({ name }) => spelled(name) === called) ??
      (called.length >= LEAST_NAME
        ? all.find(({ name }) => spelled(name).startsWith(called))
        : undefined)

    if (own) return own
  }

  return pieces
    .filter(
      ({ name, kind }) =>
        name !== kind && name.length >= LEAST_NAME && text.includes(name),
    )
    .toSorted((one, other) => other.name.length - one.name.length)[0]
}

/** All that the studio draws from. */
export type Studio = {
  home: string
  seen: Seen
  shown: Shown
  content: Content
  view: View
  mode: Mode
  screens: string[] // as the flows come to them, then in the brief's order
  screen: string | undefined // the one on show
  state: StateName
  states: StateName[]
  main: Drawn | undefined
  isSimpler: boolean // it has shadows or photos, which are not drawn
  all: Drawn[] // each screen as it is at first, in order
  looked: Drawn[] // what was measured, or is to be: in Check every state
  stops: Stop[] // the job this screen is needed for, then the other screens
  here: number // the one of them on show
  pieces: Piece[] // of the one on show, each where it stands in the file now
  piece: Piece | undefined // the picked one
  isUnsure: boolean // its looks are of a picture that is no longer so
  like: { parts: number; screens: number }
  system: System
  options: Option[] // of the variants; none where there are no variants
  prints: Map<Look['pick'], string> // of those that can be used now
  undecided: string[] // the screens whose variants wait to be chosen between
  canPutBack: boolean // the picked part was changed by hand
  job: Flow | undefined
  jobs: Flow[]
  step: number // of the job, or -1 where a link led out of it
  has: (step: Step) => boolean
  missing: string[]
  troubles: Trouble[]
  critique: Critique | undefined
  isStale: boolean
  isJudging: boolean
  coming: number // the looks not measured yet, as they are now
  unseen: number // and the screens of which one could not be
  words: string | undefined // typed before, and not sent yet
  history: { canUndo: boolean; canRedo: boolean }
  canvas: { is: 'checking' | 'checked' | 'failed'; text: string } | undefined
  isOpen: boolean // the design is still to be approved
  inner: number // the width of what is in the panel, in px
  down: number // how much of a screen its window has on show
  deep?: number // what the panel has beside the canvas, in px
  mayEdit: boolean // the person's own changes, without Claude
  mayAsk: boolean // Claude can be asked for something
  mayCheck: boolean // and has nothing else to do
  notNow: string // why not, where one of these is not so
}

/** The picked part as it last was seen, while a new picture of it comes. */
let held:
  { of: string; number: number; piece: Piece; isUnsure?: true } | undefined

/** The file that the last picture of what is on show was taken of. */
let pictured: { of: string; html: string } | undefined

/** Shows a change of the picked part at once, before its new picture is there. */
export async function showNow(
  $: EngineInterface,
  change: Partial<Piece>,
): Promise<void> {
  if (held) held = { ...held, piece: { ...held.piece, ...change } }
  await tell($)
}

/** Has the looks of the picked part not told until its new picture is there. */
export async function showUnsure($: EngineInterface): Promise<void> {
  if (held) held = { ...held, isUnsure: true }
  await tell($)
}

/**
 * The parts of the picture, each at its place in the file as it is now: the
 * person's own changes add and remove no element, so one is found by its
 * number. None where the file became another one.
 */
function piecesNow(
  of: string,
  { capture, isOld }: Drawn,
  html: string,
): Piece[] {
  const pieces = capture?.pieces ?? []

  if (!isOld) {
    if (capture) pictured = { of, html }

    return pieces
  }
  if (pictured?.of !== of) return []
  if (pictured.html === html) return pieces

  const before = elementsIn(pictured.html)
  const now = elementsIn(html)

  if (
    before.length !== now.length ||
    before.some(({ tag }, at) => tag !== now[at]!.tag)
  ) {
    return []
  }

  const places = new Map(before.map(({ at }, index) => [at, now[index]!]))

  return pieces.flatMap(piece => {
    const its = places.get(piece.at)

    return its ? [{ ...piece, at: its.at }] : []
  })
}

function pieceIn(
  view: View,
  of: string,
  picture: Drawn,
  pieces: Piece[],
  html: string,
): { piece: Piece; isUnsure: boolean } | undefined {
  const its = pieces.find(({ at }) => at === view.piece)
  const all = its ? elementsIn(html) : []
  // Its place in the file moves with a change, and its number does not.
  const number = all.findIndex(({ at }) => at === its?.at)

  if (!its) return undefined
  if (!picture.isOld) {
    // Its file says so, whatever its picture has of it.
    const isHidden = all[number] !== undefined && isHiddenByHand(all[number])
    const piece: Piece = { ...its, ...(isHidden && { isHidden }) }

    held = { of, number, piece }

    return { piece, isUnsure: false }
  }
  if (!picture.isComing) return undefined

  // As the person's change left it; of another part only the old look is known.
  const isSame = held?.of === of && held.number === number
  const element = all[number]
  const { isHidden: _, words, ...looks } = isSame ? held!.piece : its
  const now = element && words !== undefined ? wordsOf(html, element) : words
  const piece: Piece = {
    ...looks,
    at: its.at,
    ...(now !== undefined && { words: now }),
    ...(element && isHiddenByHand(element) && { isHidden: true }),
  }
  const isUnsure = !isSame || held?.isUnsure === true

  held = { of, number, piece, ...(isUnsure && { isUnsure }) }

  return { piece, isUnsure }
}

/** What a stop is before there is a picture of it. */
type Place = Omit<Stop, 'drawn' | 'words'> & { text: string }

/**
 * The screens in the order they are come to: those of the job this one is
 * needed for, as the flows have them, then the rest in the brief's order, to
 * which nothing leads here.
 */
function placesOf(
  job: Flow | undefined,
  {
    screens,
    has,
    isWalking,
  }: {
    screens: string[]
    has: Studio['has']
    isWalking: boolean
  },
): Place[] {
  const steps = (job?.steps ?? []).flatMap((each, step, all) => {
    const next = all[step + 1]

    return has(each)
      ? [{ ...each, step, isLeading: next !== undefined && has(next) }]
      : []
  })
  const isIn = new Set(steps.map(({ screen }) => screen))

  return isWalking
    ? steps
    : [
        ...steps,
        ...screens
          .filter(screen => !isIn.has(screen))
          .map(screen => ({
            screen,
            state: 'default' as const,
            isLeading: false,
            text: '',
          })),
      ]
}

/** The screens in the order the jobs come to them, then those of no job. */
const inOrderOf = (flows: Flow[], screens: string[]): string[] => [
  ...new Set(
    [
      ...flows.flatMap(({ steps }) => steps.map(({ screen }) => screen)),
      ...screens,
    ].filter(screen => screens.includes(screen)),
  ),
]

/** The longest that still stands beside a screen's name. */
const MOST_WORDS = 26

/**
 * What a person does to go on from a screen, in few words: what the one link
 * to the next is called, or what the step tells to press.
 */
function wordsOn(
  pieces: Piece[],
  text: string,
  to: string | undefined,
): string | undefined {
  const names = new Set(
    pieces.flatMap(each =>
      each.to === to && !each.isHidden ? [each.name] : [],
    ),
  )
  const [name] = names
  const told = /(?:^|[;,.]\s*)((?:tap|press) [^;,.]+)$/i.exec(text.trim())?.[1]
  const said = [names.size === 1 ? name : undefined, told, text].find(
    each => each !== undefined && each !== '' && [...each].length <= MOST_WORDS,
  )

  return said && said.charAt(0).toUpperCase() + said.slice(1)
}

/** The row's screens on both sides whose pictures are taken first. */
const NEAR = 2

/** What a mockup has that no drawing of it shows. */
const UNDRAWN = /box-shadow|text-shadow|drop-shadow|<img\b|\burl\(/i

const isClaudes = (
  going: Going | undefined,
  { isRunning, isOwnTry, kept }: Shown,
) =>
  isOnItsWay(going) ||
  isWaiting(going) ||
  (kept.line.status.design !== 'ready' && isRunning && !isOwnTry)

/** Reads all there is to draw, and has the pictures taken that are not there. */
export async function gather(
  $: EngineInterface,
  home: string,
  kept: LineKept,
  view: View,
): Promise<Omit<Studio, 'inner' | 'down'>> {
  const { line } = kept
  const shown = await shownOf($, { home, root: home, isWorktree: false }, kept)
  const isOpen = isApprovable(line.station)
  const sums: Sums = new Map()
  // First: what is shown was read with it or after, and is at least as new.
  const now = isOpen ? await fingerprint($, home, 'design', sums) : undefined
  const mode = view.mode ?? 'design'
  const chosen = await chosenOf($, home, view, {
    isOpen,
    isRunning: shown.isRunning,
  })
  const flowsText = await $.fs
    .read(`${home}/.factory/design/flows.md`)
    .catch(() => '')
  const { flows } = parseFlows(flowsText)
  const screens = inOrderOf(flows, chosen?.of ?? [])
  const seen: Seen = {
    station: line.station,
    systemVersion: line.systemVersion,
  }

  const states = await statesBy($, home, [
    ...screens,
    ...flows.flatMap(({ steps }) => steps.map(({ screen }) => screen)),
  ])
  const has = ({ screen, state }: Step) =>
    screens.includes(screen) && states.get(screen)?.includes(state) === true
  const jobs = flows.filter(({ steps }) => steps.length > 0)
  const job = jobs[view.job ?? 0] ?? jobs[0]
  const at = view.step ?? 0
  const step = job?.steps[at]
  const isWalking = mode === 'preview' && step !== undefined && has(step)

  const screen = isWalking ? step.screen : chosen?.screen
  const own = states.get(screen ?? '') ?? []
  const wished = isWalking ? step.state : view.state
  const state = own.includes(wished) ? wished : (own[0] ?? 'default')

  // The job that is walked, or the first this screen is needed for.
  const isNeededIn = (each: Flow | undefined) =>
    each?.steps.some(one => one.screen === screen && has(one)) === true
  const places = placesOf(
    isWalking || isNeededIn(job) ? job : jobs.find(isNeededIn),
    { screens, has, isWalking },
  )
  const exact = isWalking
    ? places.findIndex(each => each.step === at)
    : places.findIndex(each => each.screen === screen && each.state === state)
  const here =
    exact >= 0 ? exact : places.findIndex(each => each.screen === screen)

  // As it is on show, whichever state the job needs of it.
  if (places[here]) places[here] = { ...places[here], state }

  for (const [index, each] of places.entries()) {
    const own = states.get(each.screen) ?? []

    if (!own.includes(each.state)) {
      places[index] = { ...each, state: own[0] ?? 'default' }
    }
  }
  if (view.isAll) {
    // Every state there is of a screen, after the screens themselves.
    for (const name of screens) {
      for (const its of states.get(name) ?? []) {
        if (!places.some(one => one.screen === name && one.state === its)) {
          places.push({ screen: name, state: its, isLeading: false, text: '' })
        }
      }
    }
  }

  // The one looked at first, then its neighbours, then the rest.
  const place = Math.max(screens.indexOf(screen ?? ''), 0)
  const near = screens
    .map((name, index) => ({ name, far: Math.abs(index - place) }))
    .toSorted((one, other) => one.far - other.far)
  const picks: Letter[] = mode === 'variants' ? (chosen?.picks ?? []) : []
  const notes = new Map<Letter, string>()

  for (const pick of picks) {
    notes.set(
      pick,
      await $.fs
        .read(`${home}/.factory/design/variants/${screen}-${pick}.html`)
        .catch(() => ''),
    )
  }

  /** The state on show, or the first there is where a variant has it not. */
  const stateIn = (pick: Letter) => {
    const its = statesOf(notes.get(pick) ?? '')

    return its.includes(state) ? state : (its[0] ?? state)
  }

  const every = screens.flatMap(name =>
    (states.get(name) ?? []).map(its => ({
      screen: name,
      state: its,
      pick: 'original' as const,
    })),
  )
  const wanted: Omit<Drawn, keyof Picture>[] = [
    ...(screen === undefined
      ? []
      : [{ screen, state, pick: 'original' as const }]),
    ...picks.map(pick => ({ screen: screen!, state: stateIn(pick), pick })),
    ...places
      .filter((_, index) => view.isAll || Math.abs(index - here) <= NEAR)
      .map(each => ({
        screen: each.screen,
        state: each.state,
        pick: 'original' as const,
      })),
    ...near.map(({ name }) => ({
      screen: name,
      state: states.get(name)?.[0] ?? ('default' as const),
      pick: 'original' as const,
    })),
    // A check is of all there is to see.
    ...(mode === 'check' ? every : []),
  ]
  const shots: { shot: Shot; print: string }[] = []
  const of: Omit<Drawn, keyof Picture>[] = []

  for (const [index, each] of wanted.entries()) {
    const isTwice = wanted
      .slice(0, index)
      .some(
        one =>
          one.screen === each.screen &&
          one.state === each.state &&
          one.pick === each.pick,
      )

    if (isTwice) continue

    const shot: Shot = {
      home,
      folder: each.pick === 'original' ? 'screens' : 'variants',
      name:
        each.pick === 'original' ? each.screen : `${each.screen}-${each.pick}`,
      width: view.width,
      state: each.state,
      isDrawn: true,
    }
    const print = await shotPrint($, shot, sums)

    // One that went as this was drawn has no picture to come.
    if (print !== undefined) {
      shots.push({ shot, print })
      of.push(each)
    }
  }

  const drawn: Drawn[] = picturesOf($, shots).map((picture, index) => ({
    ...picture,
    ...of[index]!,
  }))
  const shownAt = drawn.findIndex(
    each =>
      each.screen === screen &&
      each.state === state &&
      each.pick === 'original',
  )
  const html =
    screen === undefined
      ? ''
      : await $.fs
          .read(`${home}/.factory/design/screens/${screen}.html`)
          .catch(() => '')
  const taken = drawn[shownAt]
  const its = shots[shownAt]
  // The person's change may have been written since the first look at the file:
  // then this is no picture of it any more, and the next one is to come.
  const isPast =
    its !== undefined &&
    !taken!.isOld &&
    (await shotPrint($, its.shot)) !== its.print
  const main: Drawn | undefined =
    taken && isPast ? { ...taken, isOld: true, isComing: true } : taken
  const all = screens.flatMap(name => {
    const first = states.get(name)?.[0] ?? 'default'
    const found = drawn.find(
      each =>
        each.screen === name &&
        each.state === first &&
        each.pick === 'original',
    )

    return found ? [found] : []
  })
  const stops: Stop[] = places.map(({ text, ...each }, index) => {
    const its =
      each.screen === screen && each.state === state
        ? main
        : drawn.find(
            one =>
              one.screen === each.screen &&
              one.state === each.state &&
              one.pick === 'original',
          )

    return {
      ...each,
      drawn: its,
      // To another state of its own nothing is pressed.
      ...(each.isLeading &&
        places[index + 1]?.screen !== each.screen && {
          words: wordsOn(
            its?.capture?.pieces ?? [],
            text,
            places[index + 1]?.screen,
          ),
        }),
    }
  })
  const options: Option[] = []

  if (picks.length > 0 && main) {
    options.push({ pick: 'original', drawn: main })
    for (const pick of picks) {
      const its = drawn.find(each => each.pick === pick)
      const note = variantNote(notes.get(pick) ?? '')

      if (its)
        options.push({ pick, drawn: its, bets: note.bets, why: note.pick })
    }
  }

  const isPressed = isWorking(shown.pressed)
  const isClaude = isClaudes(shown.going, shown)
  const isFree =
    !isPressed && !isOnItsWay(shown.going) && !isWaiting(shown.going)
  const mayAsk = isOpen && isFree
  const critique = await critiqueOf($, home)
  const { value: history } = await $.state.get({
    plugin: 'factory',
    key: 'history',
  })
  const { value: canvas } = await $.state.get({
    plugin: 'factory',
    key: 'canvas',
  })
  const mayEdit =
    isOpen &&
    !isClaude &&
    !shown.isElsewhere &&
    // Their own changes are checked beside the next of them.
    (!isPressed ||
      (shown.pressed?.working?.action === 'token' && canvas?.is === 'checking'))
  const shownAs = `${home} ${screen} ${state} ${view.width}`
  const pieces = main ? piecesNow(shownAs, main, html) : []
  const picked =
    mode === 'design' && main
      ? pieceIn(view, shownAs, main, pieces, html)
      : undefined
  // What was pressed for stands there at once, and its file follows.
  const time = await $.clock.now()
  const piece = picked && {
    ...picked.piece,
    ...aimedOf(`${home}/design/screens/${screen}.html`, picked.piece.at, time),
  }
  const like =
    piece && screen !== undefined
      ? await likeCount($, home, 'screens', screen, piece.at, piece.tag)
      : { parts: 1, screens: 1 }
  const isBack =
    piece !== undefined &&
    screen !== undefined &&
    (await canPutBack(
      $,
      home,
      {
        folder: 'screens',
        name: screen,
        at: piece.at,
        tag: piece.tag,
        isAlike: view.isOne !== true && like.parts > 1,
      },
      now,
    ))
  const system = await readSystem($, home)
  const isPicking = options.length > 0
  const prints = new Map<Look['pick'], string>()

  if (isPicking && !isPressed && !isClaude) {
    for (const { pick, drawn: its } of options) {
      // Only what they see is put in place, not what it became meanwhile.
      const isSeen = [main, its].every(
        each => each?.capture !== undefined && !each.isOld,
      )
      const print =
        isSeen || pick === 'original'
          ? await pickPrint($, home, { screen: screen!, pick }, sums)
          : undefined

      if (print !== undefined) prints.set(pick, print)
    }
  }

  const print = main?.isOld ? '' : now
  const told: Shown = {
    ...shown,
    // The studio says it in its own words.
    undecided: [],
    ...(now !== undefined && { print }),
    ...(isPicking && { picked: screen }),
    ...(main?.failure && { unseen: screen }),
  }
  // What stands beside this screen by chance is no more to look at.
  const looked = [
    ...new Set([
      ...(main ? [main] : []),
      ...all,
      ...(mode === 'check' ? drawn.filter(each => each !== taken) : []),
    ]),
  ]

  // Of one screen together; what is of the whole app comes last.
  const placeIn = ({ screen: its }: Trouble) =>
    its !== undefined && screens.includes(its)
      ? screens.indexOf(its)
      : screens.length

  return {
    home,
    seen,
    shown: told,
    content: contentOf(told, true, { hasField: true }),
    view,
    mode,
    screens,
    screen,
    state,
    states: own,
    main,
    isSimpler: UNDRAWN.test(html),
    all,
    looked,
    stops,
    here,
    pieces,
    piece,
    isUnsure: picked?.isUnsure === true,
    like,
    system: {
      ...system,
      tokens: system.tokens.map(token => {
        const value = aimedToken(`${home}/design/tokens.css`, token.name, time)

        return value === undefined ? token : { ...token, value }
      }),
    },
    options,
    prints,
    undecided: shown.undecided,
    canPutBack: isBack,
    job,
    jobs,
    step: isWalking ? at : -1,
    has,
    missing: [
      ...new Set(
        flows
          .flatMap(({ steps }) => steps)
          .filter(each => !has(each))
          .map(each => lackOf(each, states.get(each.screen)).named),
      ),
    ],
    troubles: [
      ...measured(looked),
      ...(critique?.findings ?? []).map(finding => ({
        from: 'critic' as const,
        screen: finding.screen,
        finding,
      })),
    ].toSorted((one, other) => placeIn(one) - placeIn(other)),
    critique,
    isStale: await isStale($, home, critique, line.systemVersion, sums),
    isJudging: shown.judging !== undefined,
    coming: looked.filter(({ isComing }) => isComing).length,
    unseen: new Set(
      looked.flatMap(({ failure, screen: its }) => (failure ? [its] : [])),
    ).size,
    words:
      screen === undefined
        ? undefined
        : // Kept as of the screen itself, whichever variant is looked at.
          await wordsFor($, {
            screen,
            pick: 'original',
            state,
            width: view.width,
          }),
    history: stepsOf(history, now),
    canvas: canvas ?? undefined,
    isOpen,
    mayEdit,
    mayAsk,
    mayCheck: mayAsk && !shown.isRunning && !shown.isElsewhere,
    notNow: !isOpen
      ? 'The design is approved. To change it, press Change the design again.'
      : shown.isElsewhere
        ? 'Another session is at work on the design.'
        : canvas?.is === 'checking'
          ? 'Your last change is still being checked. Try again in a moment.'
          : 'Claude is at work. Try again when it is done.',
  }
}

const stepsOf = (history: History | null | undefined, now?: string) => {
  const isOfNow = history != null && history.print === now

  return {
    canUndo: isOfNow && history.past.length > 0,
    canRedo: isOfNow && history.future.length > 0,
  }
}

/** What was measured on the pictures there are, each once. */
function measured(drawn: Drawn[]): Trouble[] {
  const found = new Map<string, Trouble>()

  for (const { screen, state, capture, isOld } of drawn) {
    if (isOld) continue
    for (const fault of capture?.faults ?? []) {
      found.set(`${screen} ${fault.text}`, {
        ...{ from: 'measure', screen, state, fault },
      })
    }
  }

  return [...found.values()]
}

/** The desktop app, where a picture can be pressed. */
export const isDesktop = (surface: RenderSurface) => surface === 'desktop'
