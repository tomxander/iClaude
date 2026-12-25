import type { Paint } from '../../types'
import { tag } from './clean'
import type { Attributes } from './clean'

/** A thing as drawn, and the ids of the definitions it refers to. */
export type Drawn = { paint: Paint; markup: string; uses: string[] }

/** The style written once around all, where there are texts to share one. */
export type Shared = Attributes | undefined

/** For each attribute, the value most of the styles have. */
export function styleShared(styles: Attributes[]): Shared {
  const [first] = styles

  if (!first || styles.length < 2) return undefined

  return Object.fromEntries(
    Object.keys(first).map(name => {
      const counts = new Map<Attributes[string], number>()

      for (const style of styles) {
        counts.set(style[name], (counts.get(style[name]) ?? 0) + 1)
      }

      return [name, [...counts].sort(([, a], [, b]) => b - a)[0]![0]]
    }),
  )
}

type Fade = [group: number, opacity: number]

const fadeOf = ({ fade }: Paint): Fade[] =>
  Array.isArray(fade)
    ? fade.filter(
        (each): each is Fade =>
          Array.isArray(each) && each.length === 2 && each.every(Number.isFinite),
      )
    : []

/** All in order, what is faded together in one group. */
export function faded(items: Drawn[]): string {
  const written: string[] = []
  const open: number[] = []
  const closeTo = (depth: number) => {
    while (open.length > depth) {
      open.pop()
      written.push('</g>')
    }
  }

  for (const { paint, markup } of items) {
    const fade = fadeOf(paint)
    const parting = fade.findIndex(([group], i) => open[i] !== group)

    closeTo(parting < 0 ? fade.length : parting)
    for (const [group, opacity] of fade.slice(open.length)) {
      const kept = Math.min(Math.max(opacity, 0), 1)

      open.push(group)
      written.push(`${tag('g', { opacity: Math.round(kept * 1000) / 1000 }).slice(0, -2)}>`)
    }
    written.push(markup)
  }
  closeTo(0)

  return written.join('')
}

/** What the group of a faded thing takes, opened and closed. */
const FADE_LENGTH = '<g opacity="0.123"></g>'.length

const areaOf = (paint: Paint) => (paint.k === 'text' ? 0 : paint.w * paint.h)

/** What to miss first: small drawings, small print from below, small boxes. */
function byWorth(a: Drawn, b: Drawn): number {
  const rank = { svg: 0, text: 1, box: 2 }

  if (a.paint.k !== b.paint.k) return rank[a.paint.k] - rank[b.paint.k]
  if (a.paint.k === 'text' && b.paint.k === 'text') {
    return a.paint.size - b.paint.size || b.paint.y - a.paint.y
  }

  return areaOf(a.paint) - areaOf(b.paint)
}

/** As much as fits in `room`, with how much of each kind does not. */
export function asLongAsFits(
  items: Drawn[],
  definitions: Map<string, string>,
  room: number,
) {
  const uses = new Map<string, number>()
  let length = 0

  items.forEach(({ paint, markup, uses: ids }, i) => {
    const fade = fadeOf(paint)
    const isAsBefore =
      i > 0 && String(fadeOf(items[i - 1]!.paint)) === String(fade)

    length += markup.length + (isAsBefore ? 0 : fade.length * FADE_LENGTH)
    for (const id of ids) {
      if (!uses.has(id)) length += definitions.get(id)!.length
      uses.set(id, (uses.get(id) ?? 0) + 1)
    }
  })

  const dropped = new Set<Drawn>()
  const drop = (item: Drawn) => {
    dropped.add(item)
    length -= item.markup.length
    for (const id of item.uses) {
      uses.set(id, uses.get(id)! - 1)
      if (uses.get(id) === 0) length -= definitions.get(id)!.length
    }
  }

  if (length > room) {
    // One thing alone past the limit goes before all else.
    items.filter(({ markup }) => markup.length > room).forEach(drop)
    for (const item of [...items].sort(byWorth)) {
      if (length <= room) break
      if (!dropped.has(item)) drop(item)
    }
  }

  const count = (kind: Paint['k']) =>
    [...dropped].filter(({ paint }) => paint.k === kind).length

  return {
    kept: items.filter(item => !dropped.has(item)),
    left: room - length,
    leftOut:
      dropped.size > 0
        ? { drawings: count('svg'), texts: count('text'), boxes: count('box') }
        : undefined,
  }
}

/** Less room than this is too little for a word as shapes. */
const LEAST_SHAPE = 100

/**
 * The things of `kept` with the larger words as `draw` has them, for as long
 * as there is room left. `isWhole` asks for all of them: undefined as soon as
 * one does not go in, for drawing the rest would be for nothing.
 */
export function withShapes(
  kept: Drawn[],
  draw: (item: Drawn) => Drawn | undefined,
  definitions: Map<string, string>,
  left: number,
  isWhole: boolean,
): Drawn[] | undefined {
  const used = new Set(kept.flatMap(({ uses }) => uses))
  const taken = new Map<Drawn, Drawn>()
  const words = kept.filter(({ paint }) => paint.k === 'text')

  for (const item of words.sort((a, b) => byWorth(b, a))) {
    const isFull = left + item.markup.length < LEAST_SHAPE
    const other = isFull ? undefined : draw(item)

    if (!other) continue

    const more = other.uses.filter(id => !used.has(id))
    const length = more.reduce(
      (sum, id) => sum + definitions.get(id)!.length,
      other.markup.length - item.markup.length,
    )

    if (length > left) {
      if (isWhole) return undefined
      continue
    }
    left -= length
    more.forEach(id => used.add(id))
    taken.set(item, other)
  }

  return kept.map(item => taken.get(item) ?? item)
}
