import type { EngineInterface } from 'claude-code'

import type { Going, Held, Wish } from '../../types'
import { NOT_AT_WORK, notBegun, standingText } from '../guide/text'
import { moveLine, withoutLine } from './act'
import { RUN_CRITIQUE, noteJudgeDropped, noteJudgeTurn } from './critique'
import {
  allHeld,
  forgetGoing,
  isWaiting,
  letGo,
  noteBegun,
  noteMissed,
} from './going'
import { fingerprint, readLine, writeLine } from './keep'
import { reviseStation } from './moves'
import { placeOf } from './place'

const KEY = { plugin: 'factory', key: 'going' } as const

/**
 * How long after a turn a prompt that waited for its end may take to begin:
 * the person's own hooks see it first, and may run for half a minute.
 */
const BEGINS_WITHIN_MS = 60_000

/**
 * Tells Claude something as a turn begins. The main conversation's first request
 * does not wait for that, so it may come with the second: what must be there
 * from the start goes beside the prompt, by `besidePrompt`, where one is typed.
 */
async function tell($: EngineInterface, text: string): Promise<void> {
  await $.session.append({
    message: { type: 'user', content: [{ type: 'text', text }] },
  })
}

/** What was held, as it is true now, and what they had asked for by `sent`. */
async function textOf(
  $: EngineInterface,
  { note, isWish }: Held,
  sent?: string,
): Promise<{ where: string; how: string } | undefined> {
  const place = await placeOf($)
  const kept = await readLine($, place)
  const where = standingText(kept, place.home)

  // The line ended meanwhile, and its rules with it.
  if (where === undefined) return undefined

  // Asked for once more, a ready design is taken back as the turn begins.
  const isTrue =
    !isWish ||
    (kept.kind === 'line' &&
      kept.line.station === 'design' &&
      (sent !== undefined || kept.line.status.design === 'working'))
  const how = [
    isTrue ? note : NOT_AT_WORK,
    sent === undefined ? '' : `What they asked for: ${sent}`,
  ]

  return { where, how: how.filter(Boolean).join('\n\n') }
}

async function tellHeld(
  $: EngineInterface,
  held: Held,
  sent?: string,
): Promise<void> {
  const text = await textOf($, held, sent)

  if (text) await tell($, [text.where, text.how].filter(Boolean).join('\n\n'))
}

/**
 * Notes that Claude begins with what it was asked last, and tells it how. A
 * wish may have waited for a turn that handed the design over: then the design
 * is at work again. With `isAgain` it had not begun, and the person asked once
 * more, by words that may not say what it was.
 */
async function begin(
  $: EngineInterface,
  going: Going,
  isAgain: boolean,
): Promise<void> {
  const { wish } = going

  if (wish && going.is !== 'begun') {
    // First: from here on it holds the approval back.
    await $.state.set(KEY, { ...going, is: 'asked', isTaken: true })
    await moveLine($, await placeOf($), withoutLine, line =>
      line.station === 'design' ? reviseStation(line) : { refused: '' },
    ).catch(() => undefined)
    if (isAgain) await forgetWords($, wish)
  }

  const held = await letGo($, going.id)

  if (held && (isAgain ? !going.isHeard : !held.isTold)) {
    await tellHeld($, held, isAgain ? wish?.sent : undefined).catch(
      () => undefined,
    )
  }

  await noteBegun($)
}

/** Empties the field of words that Claude has now. */
async function forgetWords($: EngineInterface, { words }: Wish) {
  const key = { plugin: 'factory', key: 'words' } as const
  const { value } = await $.state.get(key)

  if (words !== undefined && value && words in value) {
    const { [words]: _, ...others } = value
    await $.state.set(key, others)
  }
}

/** Does that for a prompt that began in a turn whose words did not tell. */
export async function beginTaken(
  $: EngineInterface,
  id: string,
): Promise<void> {
  const { value: going } = await $.state.get(KEY)

  if (going?.id === id) return begin($, going, false)

  const held = await letGo($, id)

  if (held && !held.isTold) await tellHeld($, held)
}

const plain = (text: string) => text.trim().toLowerCase()

/** Whether `text` asks once more for what never began. */
const isAskedAgain = (going: Going, text: string) =>
  going.is === 'missed' &&
  (plain(text).startsWith(plain(going.typed)) ||
    (going.wish !== undefined && text.includes(going.wish.sent)))

/**
 * What Claude is to have beside a prompt while a request waits that never
 * began: how it is made, where `text` asks for it, or that it was not begun.
 */
export async function besidePrompt(
  $: EngineInterface,
  text: string,
): Promise<string | undefined> {
  const { value: going } = await $.state.get(KEY)

  if (going?.is !== 'missed') return undefined

  const { wish } = going

  if (!isAskedAgain(going, text)) return wish && notBegun(wish.sent)

  const held = (await allHeld($)).find(({ id }) => id === going.id)

  return held && (await textOf($, held, wish?.sent))?.how
}

/** Notes whether Claude has that, for the turn's begin not to tell it again. */
export async function noteHeard(
  $: EngineInterface,
  isHeard: boolean,
): Promise<void> {
  const { value, version } = await $.state.get(KEY)

  if (value?.is !== 'missed') return

  const { isHeard: _, ...going } = value
  await $.state.set(KEY, isHeard ? { ...going, isHeard } : going, {
    ifVersion: version,
  })
}

/**
 * Sees whose turn it is that begins with `text`. The words the person was given
 * for a request that never began count as that request; with any other turn it
 * is over, and Claude hears that it was not begun.
 */
export async function beginTurn(
  $: EngineInterface,
  text: string,
): Promise<void> {
  const { value: going } = await $.state.get(KEY)
  const isAgain = going ? isAskedAgain(going, text) : false

  await noteJudgeTurn(
    $,
    text,
    isAgain && going?.what === 'critique',
  ).catch(() => undefined)

  if (going) {
    const { wish } = going
    const isMissed = going.is === 'missed'
    const isIts =
      isAgain ||
      (wish !== undefined &&
        !isMissed &&
        (text.includes(wish.sent) || going.isTaken === true))

    if (isIts) {
      await begin($, going, isAgain)
    } else if (isMissed) {
      await letGo($, going.id)
      if (wish) {
        await forgetGoing($)
        if (!going.isHeard) {
          await tell($, notBegun(wish.sent)).catch(() => undefined)
        }
      } else {
        await noteBegun($)
      }
    } else if (
      !wish &&
      (going.what !== 'critique' || text.includes(RUN_CRITIQUE))
    ) {
      // Another prompt may go before it; what it is to be told waits still.
      await noteBegun($)
    }
  }

  for (const { id, sent } of await allHeld($)) {
    if (!text.includes(sent)) continue

    const held = await letGo($, id)

    if (held && !held.isTold) await tellHeld($, held).catch(() => undefined)
  }
}

/**
 * Has the line stand as before a wish that never began, an approval that lapsed
 * included, if the design is what it was and nobody wrote the line since.
 */
async function giveBack($: EngineInterface, { was }: Wish): Promise<void> {
  if (!was) return

  const place = await placeOf($)
  const isSame = (await fingerprint($, place.home, 'design')) === was.print
  const kept = await readLine($, place)

  if (!isSame || kept.kind !== 'line' || kept.version !== was.version) return

  const { line } = kept

  await writeLine($, place.home, was.line, was.version, {
    ...line,
    status: { ...line.status, design: 'ready' },
  })
}

/** Notes that Claude was never set going with it, and undoes what waited so. */
export async function noteDropped(
  $: EngineInterface,
  id: string,
): Promise<void> {
  await noteJudgeDropped($, id).catch(() => undefined)

  const { value: going } = await $.state.get(KEY)

  if (going?.id !== id) {
    await letGo($, id)
    return
  }
  // Before it reads as missed: until then it holds the approval back.
  if (isWaiting(going)) await giveBack($, going.wish!).catch(() => undefined)

  await noteMissed($, id)
}

/** Whether what was asked by `id` was taken and still has not begun. */
async function isLost($: EngineInterface, id: string): Promise<boolean> {
  const { value } = await $.state.get(KEY)
  const { value: turn } = await $.state.get({ plugin: 'factory', key: 'turn' })

  if (value?.id !== id || value.is !== 'asked' || !value.isTaken) return false

  // Another's turn runs, and a critique waits for its end still.
  return value.what !== 'critique' || turn?.isRunning !== true
}

/**
 * Looks, a good while after a turn, whether what waited for its end began. The
 * prompt of a typed command counts as taken once it is in the queue, and
 * Escape empties that without a word. One not answered yet is on its way
 * still, however long that takes: its own answer tells what became of it.
 */
export async function lookForBegun($: EngineInterface): Promise<void> {
  const { value } = await $.state.get(KEY)

  if (value?.is !== 'asked') return

  $.clock.after(BEGINS_WITHIN_MS, () => {
    void isLost($, value.id)
      .then(isIt => (isIt ? noteDropped($, value.id) : undefined))
      .catch(() => undefined)
  })
}
