import type { EngineInterface } from 'claude-code'

import type { History, Step } from '../../types'
import type { Splice } from '../docs/markup'

const HISTORY = { plugin: 'factory', key: 'history' } as const

export const MOST_STEPS = 100

/** Characters of all steps together: a state is no place for whole files. */
const MOST_KEPT = 400_000

const sizeOf = ({ told, files }: Step) =>
  files.reduce(
    (all, { path, splices }) =>
      splices.reduce(
        (sum, { was, is }) => sum + was.length + is.length,
        all + path.length,
      ),
    told.length,
  )

/**
 * The steps that there is room for; those nearest to now stay before all, and
 * the nearest one however large it is.
 */
export function fitting({ past, future, print }: History): History {
  let left = MOST_KEPT
  let count = MOST_STEPS
  const take = (steps: Step[]) => {
    const kept: Step[] = []

    for (const step of steps.toReversed()) {
      left -= sizeOf(step)
      if ((left < 0 && kept.length > 0) || count-- <= 0) break
      kept.unshift(step)
    }

    return kept
  }
  const kept = take(past)

  return { past: kept, future: take(future), print }
}

/** The person's own changes, to go back and forth through; null without. */
export async function historyOf($: EngineInterface): Promise<History | null> {
  return (await $.state.get(HISTORY)).value ?? null
}

/** Adds a step made elsewhere, of a design whose prints before and after are given. */
export async function addStep(
  $: EngineInterface,
  step: Step,
  before: string,
  after: string,
): Promise<void> {
  const history = await historyOf($)
  const past = history?.print === before ? history.past : []

  await $.state.set(
    HISTORY,
    fitting({ past: [...past, step], future: [], print: after }),
  )
}

/** The one change that makes `after` of `before`. */
export function spliceOf(before: string, after: string): Splice {
  const most = Math.min(before.length, after.length)
  let start = 0
  let end = 0

  while (start < most && before[start] === after[start]) start++
  while (
    end < most - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  ) {
    end++
  }

  return {
    at: start,
    was: before.slice(start, before.length - end),
    is: after.slice(start, after.length - end),
  }
}
