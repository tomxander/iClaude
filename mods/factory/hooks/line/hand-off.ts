import type { EngineInterface } from 'claude-code'

import type { Critique, Finding, Place } from '../../types'
import {
  checkStation,
  noteUnchecked,
  numbered,
} from '../checks/station-checks'
import { screenNames } from '../docs/files'
import { DAMAGED } from '../guard/paths'
import { HOW_TO_LOOK, JUDGE_AGAIN } from '../guide/text'
import { moveLine } from './act'
import { isRecord, readLine } from './keep'
import type { Kept } from './keep'
import { TITLES, isApprovable, readyStation, reviseStation } from './moves'
import { placeOf } from './place'
import { noteReady } from './readied'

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

const STOP =
  "Stop here: don't go on to the next station. Tell the person in a few lines what there is to look at, and ask them to type /factory approve or say what to change."

/** Drops what the critique says of mockups deleted since. */
async function pruneCritique($: EngineInterface, home: string): Promise<void> {
  const key = { plugin: 'factory', key: 'critique' } as const
  const { value } = await $.state.get(key)

  if (!value) return

  const screens = await screenNames($, home)
  const findings = value.findings.filter(
    ({ screen }) => screen === undefined || screens.includes(screen),
  )

  if (findings.length < value.findings.length) {
    await $.state.set(key, { ...value, findings })
  }
}

async function ready($: EngineInterface, place: Place): Promise<string> {
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return withoutLine(kept)

  const { station, status } = kept.line
  const title = TITLES[station]

  if (!isApprovable(station)) {
    return `The line is at ${title}, which is not handed over with this tool. Go on building from the design, and tell the person when it can be tried.`
  }

  if (status[station] === 'ready') {
    return `${title} is already ready and waits for the person. To change it, call this tool with "revise" first, then "ready" again.`
  }

  const { problems, unchecked, listed } = await checkStation(
    $,
    place.home,
    station,
  )
  const all = listed ? ` ${listed}` : ''

  if (problems.length > 0) {
    return `${title} is not ready. Fix all of these, in this order, then call this tool with "ready" again:\n${numbered(problems)}${unchecked ? `\n${unchecked}${all}` : ''}`
  }

  const moved = await moveLine($, place, withoutLine, line =>
    line.station === station
      ? readyStation(line)
      : { refused: `The line moved to ${TITLES[line.station]} meanwhile.` },
  )

  if ('refused' in moved) return moved.refused

  await noteReady($).catch(() => undefined)
  await noteUnchecked($, moved.line.systemVersion, unchecked)
  if (station === 'design') {
    await pruneCritique($, place.home).catch(() => undefined)
  }

  const what =
    station === 'brief'
      ? `Brief is ready, in ${place.home}/.factory/brief.md. You can show it here if they ask.`
      : `Design is ready, version ${moved.line.systemVersion}. Tell the person to look through the screens with /studio, or to open them in a browser from ${place.home}/.factory/design/screens/: ${HOW_TO_LOOK}${unchecked ? ` ${unchecked} Tell the person that too.${all}` : ''}`

  return `${what} ${STOP}`
}

async function revise($: EngineInterface, place: Place): Promise<string> {
  const moved = await moveLine($, place, withoutLine, reviseStation)

  if ('refused' in moved) return moved.refused

  const { station } = moved.line
  const judge = station === 'design' ? ` ${JUDGE_AGAIN}` : ''

  return `${TITLES[station]} is being worked on again. Make the change the person asked for.${judge} Then call this tool with "ready".`
}

const isArea = (value: unknown): value is Finding['area'] =>
  (AREAS as readonly unknown[]).includes(value)

/** A critique as given, or everything that keeps it from being one. */
function critiqueFrom(
  value: unknown,
  screens: string[],
): { critique: Omit<Critique, 'systemVersion'> } | { problems: string[] } {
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

  const { station, status, systemVersion } = kept.line

  if (station !== 'design') {
    return `The line is at ${TITLES[station]}, and a critique is of the mockups, at Design.`
  }

  const read = critiqueFrom(value, await screenNames($, place.home))

  if ('problems' in read) {
    return `The critique was not kept. Fix all of these, then pass it again:\n${numbered(read.problems)}`
  }

  await $.state.set(
    { plugin: 'factory', key: 'critique' },
    {
      ...read.critique,
      // One at work gets its number when it is ready.
      systemVersion: status.design === 'ready' ? systemVersion : systemVersion + 1,
    },
  )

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
