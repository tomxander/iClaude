import type { EngineInterface } from 'claude-code'

import type { StateName } from '../../types'
import { capture, findBrowser, NO_BROWSER } from '../browser/capture'
import type { Failed } from '../browser/capture'
import { mockupPrints } from '../browser/mockups'
import { parseBrief } from '../docs/brief'
import { readBrief, readDesign } from '../docs/files'
import type { DesignFiles } from '../docs/files'
import type { Approvable } from '../line/moves'
import { contrastIn } from './contrast'
import type { Found } from './contrast'
import { designProblems, statesOf } from './design-checks'

/**
 * What a station's checks came to: what keeps it from being ready, in the
 * order to mend it, and what could not be checked, which holds nothing back.
 */
export type Checked = { problems: string[]; unchecked?: string }

const LOOKS = { plugin: 'factory', key: 'looks' } as const

const WIDTHS = [390, 1440] as const

/** Pictures taken at once: each is a browser of its own. */
const AT_ONCE = 4

/** Failed pictures of a screen after which no more of it are tried. */
const MOST_FAILED = 2

/** Screens failing after which the machine is taken to be at fault. */
const MOST_SCREENS = 3

/** Texts not measured that are named; the rest are counted. */
const MOST_NAMED = 3

type Shot = { screen: string; state: StateName; width: 390 | 1440 }
type Seen = Found | Failed

/** What the contrast check finds in one picture, or why there is none. */
async function look(
  $: EngineInterface,
  root: string,
  { screen, state, width }: Shot,
): Promise<Seen> {
  const seen = await capture($, { root, screen, state, width, png: false })

  return 'failed' in seen
    ? seen
    : contrastIn(screen, seen, `, state "${state}"`)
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

      const found = await look($, root, shots[at]!)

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

const isFound = (seen: Seen | undefined): seen is Found =>
  seen !== undefined && !('failed' in seen)

/** What was found on a screen, each once, with the widths it shows at. */
function atWidths(found: (Found & { width: number })[]): Found {
  const widths = new Map<string, number[]>()

  for (const { width, problems } of found) {
    for (const problem of problems) {
      widths.set(problem, [...(widths.get(problem) ?? []), width])
    }
  }

  return {
    problems: [...widths].map(([problem, at]) =>
      // The text it quotes may hold the same words, but only further on.
      problem.replace(
        ': the text "',
        () => `, at ${at.join(' and ')} px: the text "`,
      ),
    ),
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

/** The texts on pictures and drawings, whose contrast nobody measured. */
function unmeasuredIn(known: Map<string, Found>): string | undefined {
  const all = [...known].flatMap(([screen, { unmeasured }]) =>
    unmeasured.map(words => `"${words}" (${screen})`),
  )
  const more = all.length - MOST_NAMED

  if (all.length === 0) return undefined

  return `${all.length} ${all.length === 1 ? 'text on a picture or drawing was' : 'texts on pictures or drawings were'} not measured: ${all.slice(0, MOST_NAMED).join(', ')}${more > 0 ? ` and ${more} more` : ''}.`
}

/**
 * What only a drawn screen shows, asked once the files are in order: the
 * contrast of every screen in every state it has, at both widths. A screen
 * seen before is not looked at again while nothing it is made of has changed.
 */
async function drawnProblems(
  $: EngineInterface,
  home: string,
  files: DesignFiles,
): Promise<Checked> {
  const names = Object.keys(files.screens)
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
    const seen = await lookAtAll($, home, shots)

    failures = untold(shots, seen)
    for (const name of fresh) {
      const own = shots.flatMap(({ screen, width }, at) => {
        const each = seen[at]

        if (screen !== name) return []
        if (!isFound(each)) failed.add(name)

        return isFound(each) ? [{ ...each, width }] : []
      })

      known.set(name, atWidths(own))
    }
  }

  await $.state.set(
    LOOKS,
    Object.fromEntries(
      [...known]
        .filter(([name]) => !failed.has(name))
        .map(([name, found]) => [prints.get(name)!, found]),
    ),
  )

  return {
    problems: names.flatMap(name => known.get(name)?.problems ?? []),
    unchecked:
      [failures, unmeasuredIn(known)].filter(Boolean).join(' ') || undefined,
  }
}

/**
 * Everything that keeps a station from being ready, in the order to mend it:
 * asked when Claude hands it over and when the person approves it.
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

export const numbered = (problems: string[]) =>
  problems.map((problem, at) => `${at + 1}. ${problem}`).join('\n')
