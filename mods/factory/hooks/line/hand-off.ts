import type { EngineInterface } from 'claude-code'

import type { Critique, Finding, Line, Place } from '../../types'
import { designProblems } from '../checks/design-checks'
import { parseBrief } from '../docs/brief'
import { readBrief, readDesign, screenNames } from '../docs/files'
import { DAMAGED } from '../guard/paths'
import { moveLine } from './act'
import { readLine } from './keep'
import type { Kept } from './keep'
import { TITLES, readyStation, reviseStation } from './moves'
import type { Moved } from './moves'
import { placeOf } from './place'

const AREAS: readonly Finding['area'][] = [
  'hierarchy',
  'spacing',
  'type',
  'colour',
  'consistency',
  'accessibility',
  'flow',
]

const MOST_FINDINGS = 10

const ACTIONS = ['ready', 'revise', 'critique'] as const

export const TOOL_INPUT = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: ACTIONS },
    critique: {
      type: 'object',
      description:
        'For "critique" alone: what factory:design-critic answered, unchanged.',
      properties: {
        scores: {
          type: 'object',
          properties: Object.fromEntries(
            AREAS.map(area => [
              area,
              { type: 'integer', minimum: 1, maximum: 5 },
            ]),
          ),
          required: AREAS,
          additionalProperties: false,
        },
        findings: {
          type: 'array',
          maxItems: MOST_FINDINGS,
          items: {
            type: 'object',
            properties: {
              area: { type: 'string', enum: AREAS },
              screen: {
                type: 'string',
                description: 'A mockup in design/screens/, without .html.',
              },
              text: { type: 'string' },
            },
            required: ['area', 'text'],
          },
        },
      },
      required: ['scores', 'findings'],
    },
  },
  required: ['action'],
}

const NO_LINE =
  'This project has no factory line. The person starts one with /factory and their app idea.'

/** What Claude is told where there is no line that can be read. */
const withoutLine = (kept: Exclude<Kept, { kind: 'line' }>) =>
  kept.kind === 'none' ? NO_LINE : DAMAGED[kept.what]

const numbered = (problems: string[]) =>
  problems.map((problem, at) => `${at + 1}. ${problem}`).join('\n')

/**
 * What only a drawn screen shows, once the files themselves are in order.
 * Task 6: where a browser is found, `contrastProblems` of every screen and
 * state, captured at both widths.
 */
async function drawnProblems(
  _$: EngineInterface,
  _home: string,
): Promise<string[]> {
  return []
}

async function problemsAt(
  $: EngineInterface,
  home: string,
  station: 'brief' | 'design',
): Promise<string[]> {
  if (station === 'brief') {
    const text = await readBrief($, home)

    return text.trim() === ''
      ? [`${home}/.factory/brief.md is empty or missing.`]
      : parseBrief(text).problems
  }

  const files = await readDesign($, home)
  const problems = designProblems(files)

  // The brief is frozen by now, so no one but the person can mend it.
  if (parseBrief(files.brief).problems.length > 0) {
    problems.push(
      'brief.md is approved and frozen: for its problems, ask the person to run /factory back brief.',
    )
  }

  return problems.length > 0 ? problems : drawnProblems($, home)
}

const STOP =
  "Stop here: don't go on to the next station. Tell the person in a few lines what there is to look at, and ask them to type /factory approve or say what to change."

async function ready($: EngineInterface, place: Place): Promise<string> {
  const moved = await moveLine($, place, withoutLine, async (line): Promise<Moved> => {
    const { station } = line
    const title = TITLES[station]

    if (station !== 'brief' && station !== 'design') {
      return {
        refused: `The line is at ${title}, which is not handed over with this tool. Go on building from the design, and tell the person when it can be tried.`,
      }
    }

    if (line.status[station] === 'ready') {
      return {
        refused: `${title} is already ready and waits for the person. To change it, call this tool with "revise" first, then "ready" again.`,
      }
    }

    const problems = await problemsAt($, place.home, station)

    return problems.length > 0
      ? {
          refused: `${title} is not ready. Fix all of these, in this order, then call this tool with "ready" again:\n${numbered(problems)}`,
        }
      : readyStation(line)
  })

  if ('refused' in moved) return moved.refused

  const { station, systemVersion } = moved.line
  const what =
    station === 'brief'
      ? `Brief is ready, in ${place.home}/.factory/brief.md.`
      : `Design is ready, version ${systemVersion}. Its screens open in a browser from ${place.home}/.factory/design/screens/.`

  return `${what} ${STOP}`
}

async function revise($: EngineInterface, place: Place): Promise<string> {
  const moved = await moveLine($, place, withoutLine, reviseStation)

  return 'refused' in moved
    ? moved.refused
    : `${TITLES[moved.line.station]} is being worked on again. Make the change the person asked for, then call this tool with "ready".`
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isArea = (value: unknown): value is Finding['area'] =>
  (AREAS as readonly unknown[]).includes(value)

/** A critique as given, or everything that keeps it from being one. */
function critiqueFrom(
  value: unknown,
  screens: string[],
): { critique: Critique } | { problems: string[] } {
  if (!isRecord(value)) {
    return { problems: ['critique must be an object with scores and findings.'] }
  }

  const problems: string[] = []
  const scores: Partial<Critique['scores']> = {}
  const findings: Finding[] = []

  if (!isRecord(value.scores)) {
    problems.push(`scores must be an object with ${AREAS.join(', ')}.`)
  } else {
    for (const area of AREAS) {
      const score = value.scores[area]

      if (Number.isInteger(score) && Number(score) >= 1 && Number(score) <= 5) {
        scores[area] = Number(score)
      } else {
        problems.push(`scores.${area} must be a whole number from 1 to 5.`)
      }
    }

    for (const name of Object.keys(value.scores)) {
      if (!isArea(name)) {
        problems.push(
          `scores.${name} is not an area; the areas are ${AREAS.join(', ')}.`,
        )
      }
    }
  }

  if (!Array.isArray(value.findings)) {
    problems.push('findings must be a list; an empty one where there is none.')
  } else if (value.findings.length > MOST_FINDINGS) {
    problems.push(
      `findings has ${value.findings.length} and may have at most ${MOST_FINDINGS}; keep those that matter most.`,
    )
  } else {
    for (const [at, finding] of value.findings.entries()) {
      const name = `findings[${at}]`

      if (!isRecord(finding)) {
        problems.push(`${name} must be an object with area, screen and text.`)
        continue
      }

      const { area, screen, text } = finding

      if (!isArea(area)) {
        problems.push(`${name}.area must be one of ${AREAS.join(', ')}.`)
      }

      if (screen !== undefined && !screens.includes(screen as string)) {
        problems.push(
          `${name}.screen ${JSON.stringify(screen)} is not a mockup in design/screens/; there are ${screens.join(', ') || 'none'}.`,
        )
      }

      if (typeof text !== 'string' || text.trim() === '') {
        problems.push(`${name}.text must say what is wrong and what to change.`)
      }

      if (isArea(area) && typeof text === 'string') {
        findings.push({
          area,
          ...(screen === undefined ? {} : { screen: screen as string }),
          text: text.trim(),
        })
      }
    }
  }

  return problems.length > 0
    ? { problems }
    : { critique: { scores: scores as Critique['scores'], findings } }
}

async function keepCritique(
  $: EngineInterface,
  place: Place,
  value: unknown,
): Promise<string> {
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return withoutLine(kept)

  const { station }: Line = kept.line

  if (station !== 'design') {
    return `The line is at ${TITLES[station]}, and a critique is of the mockups, at Design.`
  }

  const read = critiqueFrom(value, await screenNames($, place.home))

  if ('problems' in read) {
    return `The critique was not kept. Fix all of these, then pass it again:\n${numbered(read.problems)}`
  }

  await $.state.set({ plugin: 'factory', key: 'critique' }, read.critique)

  const { length } = read.critique.findings

  return `The critique is kept, with ${length} ${length === 1 ? 'finding' : 'findings'}. It informs the person and holds nothing back.`
}

/** Answers Claude's call of the tool. Nothing here can approve a station. */
export async function handOff(
  $: EngineInterface,
  action: unknown,
  critique: unknown,
): Promise<string> {
  if (!ACTIONS.some(each => each === action)) {
    return `There is no action ${JSON.stringify(action)}: use ${ACTIONS.join(', ')}. Only the person approves, by typing /factory approve.`
  }

  const place = await placeOf($)

  if (action === 'ready') return ready($, place)
  if (action === 'revise') return revise($, place)

  return keepCritique($, place, critique)
}
