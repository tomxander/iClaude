import type { EngineInterface } from 'claude-code'

import type { StateName } from '../../types'
import { capture, findBrowser, NO_BROWSER } from '../browser/capture'
import { parseBrief } from '../docs/brief'
import { readBrief, readDesign } from '../docs/files'
import type { DesignFiles } from '../docs/files'
import { designPaths, printOf } from '../line/keep'
import type { Approvable } from '../line/moves'
import { contrastProblems } from './contrast'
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

/** Failed pictures after which no more are tried: the rest would fail too. */
const MOST_FAILED = 3

type Shot = { screen: string; state: StateName; width: 390 | 1440 }
type Seen = { problems: string[] } | { failed: string }

/** Whether a mockup may load it. Others, and the design's texts, it may not. */
const isLoadable = (path: string) => !/\.(html?|md)$/i.test(path)

/** The contrast problems in one picture, or why there is none. */
async function look(
  $: EngineInterface,
  root: string,
  { screen, state, width }: Shot,
): Promise<Seen> {
  const seen = await capture($, { root, screen, state, width, png: false })

  return 'failed' in seen
    ? seen
    : { problems: contrastProblems(screen, seen, `, state "${state}"`) }
}

/** Looks at each, a few at a time; undefined for those not tried. */
async function lookAtAll(
  $: EngineInterface,
  root: string,
  shots: Shot[],
): Promise<(Seen | undefined)[]> {
  const seen: (Seen | undefined)[] = shots.map(() => undefined)
  let next = 0
  let failed = 0

  const worker = async () => {
    while (next < shots.length && failed < MOST_FAILED) {
      const at = next++
      const found = await look($, root, shots[at]!)

      seen[at] = found
      if ('failed' in found) failed++
    }
  }

  await Promise.all(Array.from({ length: AT_ONCE }, worker))

  return seen
}

/** Each problem once, with the widths it shows at. */
function atWidths(found: { width: number; problems: string[] }[]): string[] {
  const widths = new Map<string, number[]>()

  for (const { width, problems } of found) {
    for (const problem of problems) {
      widths.set(problem, [...(widths.get(problem) ?? []), width])
    }
  }

  return [...widths].map(([problem, at]) =>
    // The text it quotes may hold the same words, but only further on.
    problem.replace(': the text "', () => `, at ${at.join(' and ')} px: the text "`),
  )
}

/** What could not be looked at, by why, or undefined where all was. */
function uncheckedIn(failures: Map<string, Set<string>>, all: number) {
  if (failures.size === 0) return undefined

  return [...failures]
    .map(([why, screens]) => {
      const which =
        screens.size === all
          ? ''
          : ` for ${[...screens].map(name => `screens/${name}.html`).join(', ')}`

      return `The contrast of text could not be checked${which}: ${why}.`
    })
    .join(' ')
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
  const failures = new Map<string, Set<string>>()
  const fail = (screen: string, why: string) =>
    failures.set(why, (failures.get(why) ?? new Set()).add(screen))
  const shared = (await designPaths($, home)).filter(isLoadable)
  const { value: before = {} } = await $.state.get(LOOKS)
  const prints = new Map<string, string>()
  const known = new Map<string, string[]>()

  for (const name of names) {
    // Taken first: a file changed from here on is not what is seen.
    const print = await printOf($, home, [
      ...shared,
      `design/screens/${name}.html`,
    ])
    const kept = before[print]

    prints.set(name, print)
    if (kept) known.set(name, kept)
  }

  const fresh = names.filter(name => !known.has(name))

  if (fresh.length > 0 && (await findBrowser($)) === undefined) {
    for (const name of fresh) fail(name, NO_BROWSER)
  } else {
    const shots = fresh.flatMap(screen =>
      statesOf(files.screens[screen]!).flatMap(state =>
        WIDTHS.map((width): Shot => ({ screen, state, width })),
      ),
    )
    const seen = await lookAtAll($, home, shots)
    // Those not tried are put down to what kept them from it.
    const firstWhy = seen.find(each => each && 'failed' in each)
    const whyNot = firstWhy && 'failed' in firstWhy ? firstWhy.failed : ''
    const problems = new Map<string, string[]>()

    for (const name of fresh) {
      const found: { width: number; problems: string[] }[] = []

      shots.forEach(({ screen, width }, at) => {
        if (screen !== name) return

        const each = seen[at] ?? { failed: whyNot }

        if ('failed' in each) fail(name, each.failed)
        else found.push({ width, problems: each.problems })
      })
      problems.set(name, atWidths(found))
    }

    for (const [name, found] of problems) known.set(name, found)
  }

  const failed = new Set([...failures.values()].flatMap(each => [...each]))

  await $.state.set(
    LOOKS,
    Object.fromEntries(
      names
        .filter(name => !failed.has(name))
        .map(name => [prints.get(name)!, known.get(name) ?? []]),
    ),
  )

  return {
    problems: names.flatMap(name => known.get(name) ?? []),
    unchecked: uncheckedIn(failures, names.length),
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
