import type { EngineInterface } from 'claude-code'

import type { Line, Pressed, Strays } from '../../types'
import { act, straysTold } from '../line/act'
import type { Seen } from '../line/act'
import { isChildSession, onlyThePerson } from '../line/command'
import { readLine } from '../line/keep'
import { placeOf } from '../line/place'
import { PRESSED_TOO_SOON, isJustReady } from '../line/readied'

const PRESSED = { plugin: 'factory', key: 'pressed' } as const

/** This load of the code: a press that another began ended with that load. */
const LOAD = crypto.randomUUID()

type Pressable =
  | { do: 'approve'; seen: Seen }
  | { do: 'accept'; seen: string[] }

/** What an answer to a press is about: the line as it was left. */
export const markOf = ({ station, status, systemVersion }: Line): string =>
  `${station} ${status[station]} ${systemVersion}`

/** Whether a press is being carried out, by this load of the code. */
export const isWorking = (held: Pressed | undefined): boolean =>
  held?.working?.by === LOAD

/** Takes the pane for one press; false where another has it. */
async function take($: EngineInterface, action: Pressable): Promise<boolean> {
  for (;;) {
    const { value, version } = await $.state.get(PRESSED)

    if (isWorking(value)) return false

    const { isSet } = await $.state.set(
      PRESSED,
      { working: { action: action.do, by: LOAD } },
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

async function answerTo(
  $: EngineInterface,
  action: Pressable,
): Promise<string> {
  // A press says nothing of who made it, and only the person has a surface to
  // press on, except in a session Claude itself drives.
  if (await isChildSession($)) return onlyThePerson(action.do)

  // The button of what comes next may be drawn under a second click.
  if (action.do === 'approve' && (await isJustReady($))) {
    return PRESSED_TOO_SOON
  }

  return act($, action)
}

/**
 * Carries out a press of the person's, one at a time, and leaves the answer
 * for the pane to show.
 */
async function press($: EngineInterface, action: Pressable): Promise<void> {
  if (!(await take($, action))) return

  try {
    const before = await lineNow($)
    const held = await straysNow($)
    const text = await answerTo($, action)
    const after = await lineNow($)
    const strays = await straysNow($)
    // Those are shown by themselves, for as long as they are there.
    const isShown = straysTold(strays) === text
    const isDone =
      action.do === 'accept'
        ? held.paths.length > 0 && strays.paths.length === 0
        : before !== undefined &&
          after !== undefined &&
          markOf(before) !== markOf(after)

    await $.state.set(
      PRESSED,
      after && !isShown
        ? { answer: { text, mark: markOf(after), isDone } }
        : {},
    )
  } catch (error) {
    await $.state.set(PRESSED, {}).catch(() => undefined)
    throw error
  }
}

/** Approves what was drawn: `seen` is the station and version of the button. */
export function pressApprove($: EngineInterface, seen: Seen): Promise<void> {
  return press($, { do: 'approve', seen })
}

/** Keeps the files that were drawn, and none that came since. */
export function pressAccept(
  $: EngineInterface,
  seen: string[],
): Promise<void> {
  return press($, { do: 'accept', seen })
}

/** Forgets what a press did, once a turn is over; a refusal stays. */
export async function noteTurnOver($: EngineInterface): Promise<void> {
  const { value, version } = await $.state.get(PRESSED)

  if (value?.answer?.isDone) {
    await $.state.set(PRESSED, {}, { ifVersion: version })
  }
}
