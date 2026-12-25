import type { EngineInterface } from 'claude-code'

import type { Outcome } from '../../types'
import { cantYet } from './act'

const CANVAS = { plugin: 'factory', key: 'canvas' } as const

const CHECKING = 'Checking your changes.'

/** How the check of the last change on the canvas goes, or null. */
export async function canvasOf($: EngineInterface) {
  return (await $.state.get(CANVAS)).value ?? null
}

/** Says that the person's changes are being checked; null where nothing is. */
export async function noteCanvas(
  $: EngineInterface,
  is: 'checking' | null,
): Promise<void> {
  await $.state.set(CANVAS, is && { is, text: CHECKING })
}

/** Says that the check of them could not be done, and why. */
export async function failCanvas(
  $: EngineInterface,
  text: string,
): Promise<void> {
  await $.state.set(CANVAS, { is: 'failed', text })
}

const toFix = ({ length }: string[]) =>
  `${length} ${length === 1 ? 'thing' : 'things'} to fix`

/**
 * Has the canvas say what a press came to, where that checked the design. Of
 * what is asked of Claude there is nothing for it to say any more.
 */
export async function settleCanvas(
  $: EngineInterface,
  { is, text, problems = [] }: Outcome,
  { isOfCheck, isReady }: { isOfCheck: boolean; isReady: boolean },
): Promise<void> {
  const { value } = await $.state.get(CANVAS)

  if (!value) return
  if (is === 'asked' || is === 'fixing') return noteCanvas($, null)
  if (!isOfCheck || value.is !== 'checking' || text === '') return
  if (is === 'unfit') {
    return failCanvas($, `${cantYet('The design')}: ${toFix(problems)}.`)
  }
  if (!isReady) return failCanvas($, text)

  await $.state.set(CANVAS, { is: 'checked', text })
}
