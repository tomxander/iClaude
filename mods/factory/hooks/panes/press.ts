import type { EngineInterface } from 'claude-code'

import type { Line, Outcome, Pressed, Station, Strays } from '../../types'
import {
  actOnPress,
  hasDesignToCheck,
  isDesignAct,
  straysTold,
} from '../line/act'
import type { Pressable } from '../line/act'
import { isChildSession, onlyThePerson } from '../line/command'
import { alone } from '../line/alone'
import { beginTurn, lookForBegun } from '../line/begin'
import { noteCanvas, settleCanvas } from '../line/canvas'
import { noteJudgeTurnOver } from '../line/critique'
import { finishTried, isLeftOver, noteHand } from '../line/change-design'
import { isAside } from '../line/going'
import { dropAnswer, readLine } from '../line/keep'
import { placeOf } from '../line/place'
import { noteAccepted, pressedTooSoon } from '../line/readied'
import { ownTry } from '../line/tried'
import { forgetVariants } from './pictures'
import { showValue } from './system-tab'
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

/**
 * Takes the pane for one press; false where another has it, which the pane then
 * says. What only looks at the design, or has it looked at, takes nothing back
 * of what the last press came to.
 */
async function take(
  $: EngineInterface,
  action: Pressable['do'],
  station: Station,
): Promise<boolean> {
  for (;;) {
    const { value, version } = await $.state.get(PRESSED)
    const isTaken = isWorking(value)
    const working = isTaken
      ? { ...value!.working!, isPressedMore: true as const }
      : { action, station, by: LOAD }
    const answer = isLasting(value?.answer) ? value?.answer : undefined
    const { isSet } = await $.state.set(
      PRESSED,
      { working, ...((isTaken || isAside(action)) && answer && { answer }) },
      { ifVersion: version },
    )

    if (isSet) return !isTaken
  }
}

/** Whether it holds until something is done about it. */
const isLasting = (answer: Pressed['answer']) =>
  answer?.is === 'unfit' || answer?.isWarning === true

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

  // An edit on the canvas that was begun before is through first.
  await alone(async () => undefined)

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
 * What looks at every screen in a browser, which takes longer than a surface
 * waits for the answer to a press. The pane says how it goes and what it came
 * to, whether it is shown meanwhile or not.
 */
async function isSlow(
  $: EngineInterface,
  { do: what }: Pressable,
  station: Station,
): Promise<boolean> {
  if (what !== 'approve' || station !== 'brief') {
    return what === 'approve' || what === 'token' || what === 'use'
  }

  // The brief is only read, unless a design made on another machine is there
  // for it: that is then checked too, and no prompt follows if it is whole.
  try {
    return await hasDesignToCheck($, await placeOf($))
  } catch {
    return false
  }
}

/**
 * Carries out a press of the person's, one at a time, and leaves what it came
 * to for the pane to show. Answers whether it was taken, for what was typed not
 * to be lost where it was not.
 */
export async function press(
  $: EngineInterface,
  station: Station,
  action: Pressable,
): Promise<boolean> {
  if (!(await take($, action.do, station))) return false

  // Asked first: by its end the press has changed what it goes by.
  const isLong = await isSlow($, action, station)
  const done = settle($, action.do, () => carryOut($, action)).then(() =>
    action.do === 'token' ? showValue($, action.name) : undefined,
  )

  if (isLong) void done.catch(() => undefined)
  else await done

  return true
}

/** Whether what holds the pane is but a check of the person's own changes. */
let isOwnCheck = false

/** Whether a press is carried out that an edit on the canvas has to wait for. */
export async function isHeld($: EngineInterface): Promise<boolean> {
  return !isOwnCheck && isWorking((await $.state.get(PRESSED)).value)
}

/**
 * Checks a change of the person's own that a session before this one, or one
 * that was cut short, left at work, or that was made on the canvas: nobody
 * else would, and it is not Claude's. Another may be made meanwhile, and is
 * then left to be checked. Answers `busy` where something else has the pane.
 */
export async function takeUp(
  $: EngineInterface,
): Promise<'busy' | 'none' | 'done'> {
  if (await isChildSession($)) return 'none'

  const place = await placeOf($)
  const begun = await alone(async () => {
    if (!(await isLeftOver($, place))) return 'none'
    // Nobody pressed anything, so the pane is not to say that they did.
    if (isWorking((await $.state.get(PRESSED)).value)) return 'busy'
    if (!(await take($, 'token', 'design'))) return 'busy'

    isOwnCheck = true

    return undefined
  })

  if (begun !== undefined) return begun

  await noteCanvas($, 'checking').catch(() => undefined)
  await settle($, 'token', () => finishTried($, place), () =>
    isLeftOver($, place),
  )

  return 'done'
}

/** Waits for what a press comes to, and leaves it for the pane to show. */
async function settle(
  $: EngineInterface,
  action: Pressable['do'],
  work: () => Promise<Outcome & { ms?: number }>,
  /** Whether it says nothing any more, for the design changed since. */
  isPast: () => Promise<boolean> = async () => false,
): Promise<void> {
  try {
    const outcome = await work()

    await alone(async () =>
      leave($, action, (await isPast()) ? { is: 'done', text: '' } : outcome),
    )
  } catch (error) {
    isOwnCheck = false
    await $.state.set(PRESSED, {}).catch(() => undefined)
    throw error
  }
}

/** Leaves what a press came to, and has the pane free for the next one. */
async function leave(
  $: EngineInterface,
  action: Pressable['do'],
  outcome: Outcome & { ms?: number },
): Promise<void> {
  const { is, text, short, problems, first, isWarning, ms } = outcome
  // Counted now: a turn may have begun and ended while the check ran.
  const { value: turn } = await $.state.get(TURN)
  const { value: before } = await $.state.get(PRESSED)
  const line = await lineNow($)
  // Those are shown by themselves, for as long as they are there.
  const isShown = straysTold(await straysNow($)) === text
  const isKept =
    isAside(action) && before?.answer?.mark === (line && markOf(line))
  const { version } = await $.state.set(
    PRESSED,
    isKept && before?.answer
      ? {
          answer: {
            ...before.answer,
            ...(is === 'failed' && { note: text }),
          },
        }
      : line && !isShown && text !== ''
      ? {
          answer: {
            is,
            text: short ?? text,
            ...(isWarning && { isWarning }),
            ...(problems && { problems }),
            ...(first !== undefined && { first }),
            mark: markOf(line),
            turn: turn?.count ?? 0,
          },
        }
      : {},
  )

  if (!isAside(action)) {
    // A press that did nothing leaves the check of what was done before it.
    const isChange = (action === 'use' || action === 'token') && is !== 'failed'

    await settleCanvas($, outcome, {
      isOfCheck: isOwnCheck || isChange,
      isReady: line?.status.design === 'ready',
    }).catch(() => undefined)
  }
  isOwnCheck = false
  if (ms !== undefined) dropAfter($, ms, version)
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

  if (
    value?.answer &&
    (value.answer.is === 'soon' ||
      (count > value.answer.turn && !(await isStillOwn($, value.answer))))
  ) {
    await dropAnswer($)
  }
}

/**
 * Whether it is why a change of the person's own keeps the design at work: that
 * is no less so after a turn that had nothing to do with it.
 */
async function isStillOwn(
  $: EngineInterface,
  { is, first }: Pressed['answer'] & object,
): Promise<boolean> {
  if (is !== 'unfit' || first === undefined) return false

  const place = await placeOf($)
  const kept = await readLine($, place)

  return (
    kept.kind === 'line' &&
    (await ownTry($, place.home, kept)) !== undefined
  )
}
