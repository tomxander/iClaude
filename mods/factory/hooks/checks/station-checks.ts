import type { EngineInterface } from 'claude-code'

import type { Question, StateName } from '../../types'
import { capture, findBrowser, NO_BROWSER } from '../browser/capture'
import type { Failed } from '../browser/capture'
import { mockupPrints } from '../browser/mockups'
import { parseBrief } from '../docs/brief'
import { readBrief, readDesign } from '../docs/files'
import { parseTokens } from '../docs/tokens'
import type { DesignFiles } from '../docs/files'
import type { Approvable } from '../line/moves'
import { contrastIn } from './contrast'
import type { Found } from './contrast'
import { designProblems, statesOf } from './design-checks'
import { heldIn, ignoredIn, ignoredTold, questionsOf } from './token-ask'

/**
 * What a station's checks came to: what keeps it from being ready, in the
 * order to mend it, and what could not be checked, which holds nothing back:
 * `unchecked` as the person is told it, and `listed` with every text of it.
 * `ignored` names the tokens to which the person gave a value that a browser
 * drops, as far as one answered: a warning to them, which holds nothing back.
 */
export type Checked = {
  problems: string[]
  unchecked?: string
  listed?: string
  ignored?: string[]
}

/** All that the person is to hear of a check that found nothing to mend. */
export const besideOf = ({
  unchecked,
  ignored = [],
}: Pick<Checked, 'unchecked' | 'ignored'>): string | undefined =>
  [unchecked, ignoredTold(ignored)].filter(Boolean).join(' ') || undefined

const LOOKS = { plugin: 'factory', key: 'looks' } as const
const TAKEN = { plugin: 'factory', key: 'taken' } as const
const EDITS = { plugin: 'factory', key: 'edits' } as const

const WIDTHS = [390, 1440] as const

/** Pictures taken at once: each is a browser of its own. */
const AT_ONCE = 4

/** Failed pictures of a screen after which no more of it are tried. */
const MOST_FAILED = 2

/** Screens failing after which the machine is taken to be at fault. */
const MOST_SCREENS = 3

/** Texts not measured that the person is told of; the rest are counted. */
const MOST_NAMED = 3

/** Those that Claude is told of: past that a list is of no use to it either. */
const MOST_LISTED = 100

type Shot = { screen: string; state: StateName; width: 390 | 1440 }
/** What one picture shows: `faults` are what is out of place on it. */
type Look = Found & { faults?: string[]; taken?: boolean[] }
type Seen = Look | Failed

/**
 * What the contrast check finds in one picture and what its browser measured
 * to be out of place, or why there is none, with what that browser said of the
 * value asked about.
 */
async function look(
  $: EngineInterface,
  root: string,
  { screen, state, width }: Shot,
  ask: Question[],
): Promise<Seen> {
  const seen = await capture($, { root, screen, state, width, png: false, ask })

  return 'failed' in seen
    ? seen
    : {
        ...contrastIn(screen, seen, `, state "${state}"`),
        ...(seen.faults && { faults: seen.faults.map(({ text }) => text) }),
        ...(seen.taken !== undefined && { taken: seen.taken }),
      }
}

/** One of each screen before the second of any: a bad screen shows early. */
const inTurn = (screens: Shot[][]): Shot[] =>
  Array.from(
    { length: Math.max(0, ...screens.map(({ length }) => length)) },
    (_, at) => screens.flatMap(shots => shots[at] ?? []),
  ).flat()

/**
 * Looks at each, a few at a time; undefined for those not tried. A screen that
 * keeps failing is left, and so are all where it is not the screens' fault.
 */
async function lookAtAll(
  $: EngineInterface,
  root: string,
  shots: Shot[],
  ask: Question[],
): Promise<(Seen | undefined)[]> {
  const seen: (Seen | undefined)[] = shots.map(() => undefined)
  const failed = new Map<string, number>()
  let next = 0
  let isStopped = false

  const worker = async () => {
    while (next < shots.length && !isStopped) {
      const at = next++
      const { screen } = shots[at]!

      if ((failed.get(screen) ?? 0) >= MOST_FAILED) continue

      const found = await look($, root, shots[at]!, ask)

      seen[at] = found
      if ('failed' in found) {
        failed.set(screen, (failed.get(screen) ?? 0) + 1)
        isStopped ||=
          found.isMachine === true ||
          (failed.size >= MOST_SCREENS && !seen.some(isFound))
      }
    }
  }

  await Promise.all(Array.from({ length: AT_ONCE }, worker))

  return seen
}

const isFound = (seen: Seen | undefined): seen is Look =>
  seen !== undefined && !('failed' in seen)

const DEVICES = { 390: 'phone', 1440: 'laptop' } as const

type LookAt = Look & Pick<Shot, 'state' | 'width'>

/**
 * What is out of place on a screen, each once: with the widths it shows at,
 * and the states where it is not so in the one that is there first.
 */
function faultsOn(screen: string, found: LookAt[]): string[] {
  const shown = new Map<string, LookAt[]>()

  for (const each of found) {
    for (const fault of each.faults ?? []) {
      shown.set(fault, [...(shown.get(fault) ?? []), each])
    }
  }

  return [...shown].map(([fault, looks]) => {
    const devices = new Set(looks.map(({ width }) => DEVICES[width]))
    const states = new Set(looks.map(({ state }) => state))
    const where = [
      [...devices].join(' and '),
      ...(states.has('default') ? [] : [[...states].join(' and ')]),
    ]

    return `${screen} (${where.join(', ')}): ${fault}`
  })
}

/** What was found on a screen, each once, with the widths it shows at. */
function atWidths(screen: string, found: LookAt[]): Found {
  const widths = new Map<string, number[]>()

  for (const { width, problems } of found) {
    for (const problem of problems) {
      widths.set(problem, [...(widths.get(problem) ?? []), width])
    }
  }

  return {
    problems: [
      ...[...widths].map(([problem, at]) =>
        // The text it quotes may hold the same words, but only further on.
        problem.replace(
          ': the text "',
          () => `, at ${at.join(' and ')} px: the text "`,
        ),
      ),
      ...faultsOn(screen, found),
    ],
    unmeasured: [...new Set(found.flatMap(({ unmeasured }) => unmeasured))],
  }
}

const fileOf = (screen: string) => `screens/${screen}.html`

/** Which pictures of a screen failed, where the others did not. */
function picturesOf(shots: Shot[], all: number): string {
  const [first] = shots

  if (!first || shots.length === all) return ''

  const named = shots.map(
    ({ state, width }) => `state "${state}" at ${width} px`,
  )

  return ` (${named.join(', ')})`
}

/** What could not be looked at, by why, or undefined where all was. */
function untold(shots: Shot[], seen: (Seen | undefined)[]) {
  const names = [...new Set(shots.map(({ screen }) => screen))]
  const byWhy = new Map<string, string[]>()
  const untried: string[] = []

  for (const name of names) {
    const own = shots.flatMap((shot, at) =>
      shot.screen === name ? [{ shot, seen: seen[at] }] : [],
    )
    const failed = own.flatMap(({ shot, seen: each }) =>
      each && 'failed' in each ? [{ shot, why: each.failed }] : [],
    )

    if (failed.length === 0) {
      if (own.some(({ seen: each }) => !each)) untried.push(fileOf(name))
      continue
    }
    for (const why of new Set(failed.map(each => each.why))) {
      const which = failed.filter(each => each.why === why)
      // Those of the screen left out after it are part of its failing.
      const all = own.some(({ seen: each }) => isFound(each)) ? own.length : which.length

      byWhy.set(why, [
        ...(byWhy.get(why) ?? []),
        fileOf(name) + picturesOf(which.map(each => each.shot), all),
      ])
    }
  }

  const told = [...byWhy].map(
    ([why, screens]) =>
      `The contrast of text could not be checked for ${screens.join(', ')}: ${why}.`,
  )

  if (untried.length > 0) {
    told.push(`Not tried after that: ${untried.join(', ')}.`)
  }

  return told.length > 0 ? told.join(' ') : undefined
}

/** The texts whose contrast nobody could measure: a few, and all of them. */
function unmeasuredIn(known: Map<string, Found>) {
  const all = [...known].flatMap(([screen, { unmeasured }]) =>
    unmeasured.map(words => ({ screen, words: `"${words}"` })),
  )
  const few = all.slice(0, MOST_NAMED)
  const more = all.length - few.length
  const byScreen = (texts: typeof all, last: string) =>
    [...new Set(texts.map(({ screen }) => screen))].map(screen => {
      const own = texts.flatMap(each => (each.screen === screen ? each.words : []))
      const end = own.length > 1 ? `${last}${own.pop()}` : ''

      return `${own.join(', ')}${end} on ${screen}`
    })

  if (all.length === 0) return undefined

  const [texts, them] = all.length === 1 ? ['text', 'it'] : ['texts', 'them']

  return {
    told: `The contrast of ${all.length} ${texts} could not be measured, so look at ${them} yourself: ${byScreen(few, ' and ').join(', ')}${more > 0 ? `, and ${more} more` : ''}.`,
    listed: `All of them, for you to look at: ${byScreen(all.slice(0, MOST_LISTED), ', ').join('; ')}${all.length > MOST_LISTED ? `; and ${all.length - MOST_LISTED} more` : ''}.`,
  }
}

/**
 * What a browser says of the values, in their order: asked in passing by those
 * that look at the screens, and else what one said of the same before.
 * Undefined where none did.
 */
async function takenBy(
  $: EngineInterface,
  ask: Question[],
  seen: (Seen | undefined)[],
): Promise<(boolean | null)[] | undefined> {
  const asked = JSON.stringify(ask)
  const answer = seen.find(
    (each): each is Found & { taken: boolean[] } =>
      isFound(each) && each.taken !== undefined,
  )

  if (!answer) {
    const { value: before } = await $.state.get(TAKEN)

    return before?.asked === asked ? before.taken : undefined
  }

  await $.state
    .set(TAKEN, { asked, taken: answer.taken })
    .catch(() => undefined)

  return answer.taken
}

/**
 * What only a drawn screen shows, asked once the files are in order: the
 * contrast of every screen in every state it has, at both widths, and what is
 * cut off, overlaps or stands out of line on it. A screen seen before is not
 * looked at again while nothing it is made of has changed.
 */
async function drawnProblems(
  $: EngineInterface,
  home: string,
  files: DesignFiles,
): Promise<Checked> {
  const names = Object.keys(files.screens)
  // The values the person typed that the file still holds are asked about in
  // every check, for none to be passed over once another is typed.
  const { value: edits = [] } = await $.state.get(EDITS)
  const held = heldIn(edits, parseTokens(files.tokens).tokens)
  const ask = questionsOf(held)
  // Taken first: a file changed from here on is not what is seen.
  const prints = await mockupPrints($, home, names)
  const { value: before = {} } = await $.state.get(LOOKS)
  const known = new Map<string, Found>()

  for (const name of names) {
    const kept = before[prints.get(name)!]

    if (kept) known.set(name, kept)
  }

  const fresh = names.filter(name => !known.has(name))
  const failed = new Set<string>()
  let failures: string | undefined
  let seen: (Seen | undefined)[] = []

  if (fresh.length > 0 && (await findBrowser($)) === undefined) {
    const which =
      fresh.length === names.length
        ? ''
        : ` for ${fresh.map(fileOf).join(', ')}`

    failures = `The contrast of text could not be checked${which}: ${NO_BROWSER}.`
  } else {
    const shots = inTurn(
      fresh.map(screen =>
        statesOf(files.screens[screen]!).flatMap(state =>
          WIDTHS.map((width): Shot => ({ screen, state, width })),
        ),
      ),
    )
    seen = await lookAtAll($, home, shots, ask)
    failures = untold(shots, seen)
    for (const name of fresh) {
      const own = shots.flatMap(({ screen, state, width }, at) => {
        const each = seen[at]

        if (screen !== name) return []
        if (!isFound(each)) failed.add(name)

        return isFound(each) ? [{ ...each, state, width }] : []
      })

      known.set(name, atWidths(name, own))
    }
  }

  // Only for the next check to be quicker.
  await $.state
    .set(
      LOOKS,
      Object.fromEntries(
        [...known]
          .filter(([name]) => !failed.has(name))
          .map(([name, found]) => [prints.get(name)!, found]),
      ),
    )
    .catch(() => undefined)

  const unmeasured = unmeasuredIn(known)
  const taken = ask.length > 0 ? await takenBy($, ask, seen) : undefined

  return {
    problems: names.flatMap(name => known.get(name)?.problems ?? []),
    unchecked:
      [failures, unmeasured?.told].filter(Boolean).join(' ') || undefined,
    listed: unmeasured?.listed,
    ...(taken && { ignored: ignoredIn(held, taken) }),
  }
}

/**
 * Everything that keeps a station from being ready, in the order to mend it:
 * asked when Claude hands it over and when the person approves it. The browser
 * that looks at a design is asked of the values the person typed, too.
 */
export async function checkStation(
  $: EngineInterface,
  home: string,
  station: Approvable,
): Promise<Checked> {
  if (station === 'brief') {
    const text = await readBrief($, home)

    return {
      problems:
        text.trim() === ''
          ? ['brief.md is empty or missing.']
          : parseBrief(text).problems,
    }
  }

  const files = await readDesign($, home)
  const problems = designProblems(files)

  if (parseBrief(files.brief).problems.length > 0) {
    problems.push(
      'brief.md is approved and frozen; only the person can reopen it, with /factory back brief.',
    )
  }

  if (problems.length > 0) return { problems }

  // The look is extra: what goes wrong with it holds no design back.
  return drawnProblems($, home, files).catch(() => ({
    problems: [],
    unchecked:
      'The contrast of text could not be checked: the factory could not read or keep what it needs for it.',
  }))
}

/**
 * Keeps what could not be checked of a version, and which values of the
 * person's a browser ignores, for the pane to say before they approve it;
 * nothing where all was checked and taken.
 */
export async function noteUnchecked(
  $: EngineInterface,
  systemVersion: number,
  { unchecked, ignored = [] }: Pick<Checked, 'unchecked' | 'ignored'>,
): Promise<void> {
  const dropped = ignoredTold(ignored)

  await $.state
    .set(
      { plugin: 'factory', key: 'unchecked' },
      unchecked === undefined && dropped === undefined
        ? null
        : {
            systemVersion,
            ...(unchecked !== undefined && { text: unchecked }),
            ...(dropped !== undefined && { ignored: dropped }),
          },
    )
    .catch(() => undefined)
}

export const numbered = (problems: string[]) =>
  problems.map((problem, at) => `${at + 1}. ${problem}`).join('\n')
