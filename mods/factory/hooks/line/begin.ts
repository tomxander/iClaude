import type { EngineInterface } from 'claude-code'

import type { Going, Held, Wish } from '../../types'
import { NOT_AT_WORK, notBegun, standingText } from '../guide/text'
import { moveLine, withoutLine } from './act'
import {
  allHeld,
  forgetGoing,
  isWaiting,
  letGo,
  noteBegun,
  noteMissed,
} from './going'
import { fingerprint, readLine } from './keep'
import { reviseStation } from './moves'
import { placeOf } from './place'

const KEY = { plugin: 'factory', key: 'going' } as const

/**
 * How long after a turn a prompt that waited for its end may take to begin:
 * the person's own hooks see it first, and may run for half a minute.
 */
const BEGINS_WITHIN_MS = 60_000

/** Tells Claude something that the turn which begins now carries. */
async function tell($: EngineInterface, text: string): Promise<void> {
  await $.session.append({
    message: { type: 'user', content: [{ type: 'text', text }] },
  })
}

/** Tells what was held, as it is true now, with `more` that it needs. */
async function tellHeld(
  $: EngineInterface,
  { note, isWish }: Held,
  more?: string,
): Promise<void> {
  const place = await placeOf($)
  const kept = await readLine($, place)
  const where = standingText(kept, place.home)

  // The line ended meanwhile, and its rules with it.
  if (where === undefined) return

  const isTrue =
    !isWish || (kept.kind === 'line' && kept.line.status.design === 'working')

  await tell(
    $,
    [where, isTrue ? note : NOT_AT_WORK, ...(more ? [more] : [])]
      .filter(Boolean)
      .join('\n\n'),
  )
}

/**
 * Notes that Claude begins with what it was asked last, and tells it how. A
 * wish may have waited for a turn that handed the design over: then the design
 * is at work again. With `isTyped` the person asked by the words they were
 * given for it, which do not say what it was.
 */
async function begin(
  $: EngineInterface,
  going: Going,
  isTyped: boolean,
): Promise<void> {
  const { wish } = going

  if (wish && going.is !== 'begun') {
    // First: from here on it holds the approval back.
    await $.state.set(KEY, { ...going, is: 'asked', isTaken: true })
    await moveLine($, await placeOf($), withoutLine, line =>
      line.station === 'design' ? reviseStation(line) : { refused: '' },
    ).catch(() => undefined)
    if (isTyped) await forgetWords($, wish)
  }

  const held = await letGo($, going.id)

  if (held) {
    await tellHeld(
      $,
      held,
      isTyped && wish ? `What they asked for: ${wish.sent}` : undefined,
    ).catch(() => undefined)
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

  if (held) await tellHeld($, held)
}

const plain = (text: string) => text.trim().toLowerCase()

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

  if (going) {
    const { wish } = going
    const isMissed = going.is === 'missed'
    const isTyped = isMissed && plain(text).startsWith(plain(going.typed))
    const isIts =
      isTyped ||
      (wish !== undefined &&
        (text.includes(wish.sent) || (!isMissed && going.isTaken === true)))

    if (isIts) {
      await begin($, going, isTyped)
    } else if (isMissed) {
      await letGo($, going.id)
      if (wish) {
        await forgetGoing($)
        await tell($, notBegun(wish.sent)).catch(() => undefined)
      } else {
        await noteBegun($)
      }
    } else if (!wish) {
      // Another prompt may go before it; what it is to be told waits still.
      await noteBegun($)
    }
  }

  for (const { id, sent } of await allHeld($)) {
    if (!text.includes(sent)) continue

    const held = await letGo($, id)

    if (held) await tellHeld($, held).catch(() => undefined)
  }
}

/**
 * Has the design wait for the person as before a wish that never began: at the
 * version it had, if it is what it was and nobody wrote the line since.
 */
async function giveBack($: EngineInterface, { was }: Wish): Promise<void> {
  if (!was) return

  const place = await placeOf($)
  const isSame = (await fingerprint($, place.home, 'design')) === was.print

  await moveLine($, place, withoutLine, (line, { version }) =>
    isSame && version === was.version && line.status.design === 'working'
      ? { line: { ...line, status: { ...line.status, design: 'ready' } } }
      : { refused: '' },
  )
}

/** Notes that Claude was never set going with it, and undoes what waited so. */
export async function noteDropped(
  $: EngineInterface,
  id: string,
): Promise<void> {
  const { value: going } = await $.state.get(KEY)

  if (going?.id !== id) {
    await letGo($, id)
    return
  }
  // Before it reads as missed: until then it holds the approval back.
  if (isWaiting(going)) await giveBack($, going.wish!).catch(() => undefined)

  await noteMissed($, id)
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
    void $.state
      .get(KEY)
      .then(({ value: now }) =>
        now?.id === value.id && now.is === 'asked' && now.isTaken
          ? noteDropped($, value.id)
          : undefined,
      )
      .catch(() => undefined)
  })
}
