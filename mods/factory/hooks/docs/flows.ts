import type { StateName } from '../../types'
import { NAME_FORM, SCREEN_NAME } from './brief'

export type Step = { screen: string; state: StateName; text: string }
export type Flow = { job: string; steps: Step[] }

export const STATES: readonly StateName[] = [
  'default',
  'empty',
  'loading',
  'error',
]

const isState = (name: string): name is StateName =>
  (STATES as readonly string[]).includes(name)

/** Reads `flows.md`: a `## <job>` each, then its numbered steps. */
export function parseFlows(text: string): {
  flows: Flow[]
  problems: string[]
} {
  const flows: Flow[] = []
  const problems: string[] = []

  for (const line of text.split(/\r?\n/)) {
    const job = /^##\s+(.*?)\s*$/.exec(line)

    if (job) {
      flows.push({ job: job[1]!, steps: [] })
      continue
    }

    if (!/^\s*\d+[.)]/.test(line)) continue

    const step = /^\s*\d+\.\s+\[([^\]:]*)(?::([^\]]*))?\]\s*(.*?)\s*$/.exec(
      line,
    )
    const flow = flows.at(-1)

    if (!step) {
      problems.push(
        `flows.md: the step "${line.trim()}" must have the form 1. [screen-name:state] what happens.`,
      )
      continue
    }

    const [, screen = '', state = 'default', words = ''] = step

    if (!SCREEN_NAME.test(screen)) {
      problems.push(
        `flows.md: the screen name "${screen}" is not allowed; use ${NAME_FORM}.`,
      )
    } else if (!isState(state)) {
      problems.push(
        `flows.md: the state "${state}" must be default, empty, loading or error.`,
      )
    } else if (!flow) {
      problems.push(
        `flows.md: the step "${line.trim()}" is under no "## <job>" heading.`,
      )
    } else {
      flow.steps.push({ screen, state, text: words })
    }
  }

  if (flows.length === 0) {
    problems.push(
      'flows.md has no flows; add a "## <job>" heading and its numbered steps.',
    )
  }

  for (const { job, steps } of flows) {
    if (steps.length === 0) {
      problems.push(
        `flows.md: the job "${job}" has no steps in the form 1. [screen-name:state] what happens.`,
      )
    }
  }

  return { flows, problems }
}
