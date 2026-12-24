import type { EngineInterface } from 'claude-code'

import type { Line, Outcome, Pressed, Station, Strays } from '../../types'
import { actOnPress, isDesignAct, straysTold } from '../line/act'
import type { Pressable } from '../line/act'
import { isChildSession, onlyThePerson } from '../line/command'
import { beginTurn, lookForBegun } from '../line/begin'
import { noteJudgeTurnOver } from '../line/critique'
import { noteHand } from '../line/change-design'
import { dropAnswer, readLine } from '../line/keep'
import { placeOf } from '../line/place'
import { noteAccepted, pressedTooSoon } from '../line/readied'
import { forgetVariants } from './pictures'
import { look } from './view'

const PRESSED = { plugin: 'factory', key: 'pressed' } as const
const TURN = { plugin: 'factory', key: 'turn' } as const

/** This load of the code: a press that another began ended with that load. */
const LOAD = crypto.randomUUID()

const ONLY_BY_HAND =
  'Only the person changes the design from here, and Claude started this session, so nothing was done.'

/** What an answer to a press is about: the line as it was left. */
export const markOf = ({ station, status, systemVersion }: Line): string =>
  `${station} ${status[station]} ${systemVersion}`

/** Whether a press is being carried out, by this load of the code. */
export const isWorking = (held: Pressed | undefined): boolean =>
  held?.working?.by === LOAD

/** Takes the pane for one press; false where another has it. */
async function take(
  $: EngineInterface,
  action: Pressable['do'],
  station: Station,
): Promise<boolean> {
  for (;;) {
    const { value, version } = await $.state.get(PRESSED)

    if (isWorking(value)) return false

    const { isSet } = await $.state.set(
      PRESSED,
      { working: { action, station, by: LOAD } },
      { ifVersion: version },
    )

    if (isSet) return true
  }
}

async function lineNow($: EngineInterface): Promise<Line | undefined> {
  const kept = await readLine($, await placeOf($))

  return kept.kind === 'line' ? kept.line : undefined
}

async function straysNow($: EngineInterface): Promise<Strays> {
  const { value } = await $.state.get({ plugin: 'factory', key: 'strays' })

  return value ?? { paths: [], isWatchOff: false }
}

/** Once a variant is chosen, or three more are asked for, none is picked. */
async function lookAtOriginal(
  $: EngineInterface,
  action: Pressable,
  { is }: Outcome,
): Promise<void> {
  const isOver =
    (action.do === 'use' && is !== 'failed') ||
    (action.do === 'variants' && is === 'asked')

  if (!isOver) return

  forgetVariants(action.look.screen)
  await look($, { pick: 'original' })
}

async function carryOut(
  $: EngineInterface,
  action: Pressable,
): Promise<Outcome & { ms?: number }> {
  // A press says nothing of who made it, and only the person has a surface to
  // press on, except in a session Claude itself drives.
  if (await isChildSession($)) {
    return isDesignAct(action)
      ? { is: 'failed', text: ONLY_BY_HAND }
      : {
          is: 'refused',
          text: onlyThePerson(action.do === 'accept' ? 'accept' : 'approve'),
        }
  }

  // The button of what comes next may be drawn under a second click.
  const soon = action.do === 'approve' ? await pressedTooSoon($) : undefined

  if (soon) return { is: 'soon', ...soon }

  const outcome = await actOnPress($, action)

  await lookAtOriginal($, action, outcome)
  if (action.do === 'accept' && outcome.is === 'done') await noteAccepted($)

  return outcome
}

/** Takes back an answer that is no longer true, once `ms` have gone by. */
function dropAfter($: EngineInterface, ms: number, version: number): void {
  $.clock.after(ms, () => {
    // Another press may have been answered since.
    void $.state
      .get(PRESSED)
      .then(now => (now.version === version ? dropAnswer($) : undefined))
      .catch(() => undefined)
  })
}

/**
 * Carries out a press of the person's, one at a time, and leaves what it came
 * to for the pane to show.
 */
export async function press(
  $: EngineInterface,
  station: Station,
  action: Pressable,
): Promise<void> {
  if (!(await take($, action.do, station))) return

  try {
    const { value: turn } = await $.state.get(TURN)
    const { is, text, short, problems, first, ms } = await carryOut($, action)
    const line = await lineNow($)
    // Those are shown by themselves, for as long as they are there.
    const isShown = straysTold(await straysNow($)) === text
    const { version } = await $.state.set(
      PRESSED,
      line && !isShown
        ? {
            answer: {
              is,
              text: short ?? text,
              ...(problems && { problems }),
              ...(first !== undefined && { first }),
              mark: markOf(line),
              turn: turn?.count ?? 0,
            },
          }
        : {},
    )

    if (ms !== undefined) dropAfter($, ms, version)
  } catch (error) {
    await $.state.set(PRESSED, {}).catch(() => undefined)
    throw error
  }
}

/** Notes that Claude is at work in the main conversation, on `text`. */
export async function noteTurnStart(
  $: EngineInterface,
  text: string,
): Promise<void> {
  const { value } = await $.state.get(TURN)

  await $.state.set(TURN, { count: (value?.count ?? 0) + 1, isRunning: true })
  await beginTurn($, text)
  // After it: a ready design may be taken back as the turn begins.
  await noteHand($)
}

/**
 * Notes that Claude has stopped. What a press came to has been heard of, or
 * mended, by the end of a turn that began after it; that it came too soon is
 * over with any.
 */
export async function noteTurnOver($: EngineInterface): Promise<void> {
  const { value: turn } = await $.state.get(TURN)
  const count = turn?.count ?? 0

  await $.state.set(TURN, { count, isRunning: false })
  await noteJudgeTurnOver($).catch(() => undefined)
  await lookForBegun($)

  const { value } = await $.state.get(PRESSED)

  if (value?.answer && (value.answer.is === 'soon' || count > value.answer.turn)) {
    await dropAnswer($)
  }
}
