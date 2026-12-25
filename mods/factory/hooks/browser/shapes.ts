import type { Letters, Paint } from '../../types'
import { lettersFor } from './letters'

type Text = Extract<Paint, { k: 'text' }>
/** A command of an outline with its points, each as it is. */
type Step = [command: string, ...points: number[]]

/** Longer than that is no line of words, or fits no drawing. */
const MOST_LETTERS = 2_000
const MOST_PATH = 120_000

/** How many numbers each command of a letter takes. */
const TAKES: Record<string, number> = { m: 2, l: 2, q: 4, c: 6, z: 0 }

/** What a letter's path says, in the units of its font. */
function stepsOf(path: string): Step[] | undefined {
  const steps: Step[] = []
  let [x, y] = [0, 0]
  let start = [0, 0]

  const parts = path.matchAll(/([mlqcz])([^mlqcz]*)/g)

  for (const [, command = '', its = ''] of parts) {
    const numbers = (its.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number)
    const takes = TAKES[command]!

    if (command === 'z') {
      steps.push(['z'])
      ;[x, y] = start as [number, number]
      continue
    }
    if (numbers.length === 0 || numbers.length % takes !== 0) return undefined

    for (let i = 0; i < numbers.length; i += takes) {
      const points = numbers
        .slice(i, i + takes)
        .map((by, at) => by + (at % 2 ? y : x))

      x = points.at(-2)!
      y = points.at(-1)!
      steps.push([command, ...points])
      if (command === 'm') start = [x, y]
    }
  }

  return steps
}

const own = ({ of }: Letters, letters: string) =>
  Object.hasOwn(of, letters) ? of[letters] : undefined

type Entry = [advance: number, path: string]

/** A letter, how far on it stands and which of the text it is. */
type Placed = { entry: Entry; x: number; at: number }

/**
 * Each letter of a text and how far from its start it stands, in px. Undefined
 * where one of them is not known.
 */
function setLetters(text: Text, letters: Letters): Placed[] | undefined {
  const all = [...text.s]

  if (all.length > MOST_LETTERS) return undefined

  const by = text.size / letters.em
  const spacing = text.spacing ?? 0
  const placed: Placed[] = []
  let x = 0

  for (let i = 0; i < all.length; ) {
    // Set apart, a font does not put two letters into one.
    const long = (spacing === 0 ? [3, 2] : []).find(length => {
      const its = all.slice(i, i + length)

      return its.length === length && own(letters, its.join(''))?.[1]
    })
    const count = long ?? 1
    const entry = own(letters, all.slice(i, i + count).join(''))
    const isBlank = /^\s$/.test(all[i]!)

    if (!entry || (entry[1] === '' && !isBlank)) return undefined

    const next = i + count
    const kern = own(letters, all.slice(next - 1, next + 1).join(''))

    if (!isBlank) placed.push({ entry, x, at: i })
    x += entry[0] * by + count * spacing
    if (isBlank) x += text.wordSpacing ?? 0
    if (next < all.length && kern && kern[1] === '') x += kern[0] * by
    i = next
  }

  // As wide as it was in the browser, which may have placed them on whole px.
  const more = text.w > 0 ? (text.w - x) / all.length : 0

  return placed.map(each => ({ ...each, x: each.x + each.at * more }))
}

/** A cubic curve so near a quadratic one that it may be that. */
function lowered([x0, y0]: [number, number], step: Step): Step {
  if (step[0] !== 'c') return step

  const [x1, y1, x2, y2, x, y] = step.slice(1) as number[] as [
    number, number, number, number, number, number,
  ]
  const off = Math.hypot(x - 3 * x2 + 3 * x1 - x0, y - 3 * y2 + 3 * y1 - y0)

  // So much of that is the furthest the two are from each other.
  return off * 0.048 < 0.5
    ? ['q', (3 * (x1 + x2) - x0 - x) / 4, (3 * (y1 + y2) - y0 - y) / 4, x, y]
    : step
}

/** Outlines as path data in whole units, each point from the one before. */
function written(steps: Step[]) {
  let path = ''
  let last = ''
  let [x, y] = [0, 0]
  let start: [number, number] = [0, 0]
  const write = (command: string, numbers: number[]) => {
    const isNew = command !== last || command === 'm'

    path += isNew ? command : ''
    path += numbers
      .map((each, i) => (each >= 0 && (i > 0 || !isNew) ? ` ${each}` : each))
      .join('')
    last = command
  }

  for (const [command, ...points] of steps) {
    if (command === 'z') {
      if (last !== 'm' && last !== 'z') write('z', [])
      ;[x, y] = start
      continue
    }

    const by = points.map((at, i) => Math.round(at) - (i % 2 ? y : x))
    const [dx, dy] = by.slice(-2) as [number, number]

    if (command !== 'm' && by.every(each => each === 0)) continue
    if (command !== 'm' && (command === 'l' || isStraight(by))) {
      if (dy === 0) write('h', [dx])
      else if (dx === 0) write('v', [dy])
      else write('l', [dx, dy])
    } else write(command, by)

    x += dx
    y += dy
    if (command === 'm') start = [x, y]
  }

  return { path, end: [x, y] as [number, number] }
}

/** Whether a curve is the straight way to its end, as near as a unit shows. */
function isStraight(by: number[]): boolean {
  const [dx, dy] = by.slice(-2) as [number, number]
  const length = Math.hypot(dx, dy)

  for (let i = 0; i < by.length - 2; i += 2) {
    const [x, y] = [by[i]!, by[i + 1]!]
    const along = x * dx + y * dy

    if (length === 0 || along < 0 || along > length * length) return false
    if (Math.abs(x * dy - y * dx) > 0.5 * length) return false
  }

  return true
}

/**
 * A letter at a size: its outline, the same as path data after its first
 * point, that point and the last, all from where the letter begins.
 */
type Sized = {
  steps: Step[]
  first: [number, number]
  rest: string
  end: [number, number]
}

// Set on whole units, a letter is written the same wherever it stands: once.
const known = new WeakMap<Entry, Map<number, Sized | undefined>>()

function sized(entry: Entry, by: number): Sized | undefined {
  const sizes = known.get(entry) ?? new Map<number, Sized | undefined>()

  known.set(entry, sizes)
  if (!sizes.has(by)) sizes.set(by, readAt(entry[1], by))

  return sizes.get(by)
}

function readAt(letter: string, by: number): Sized | undefined {
  let at: [number, number] = [0, 0]
  const steps = stepsOf(letter)?.map(([command, ...points]) => {
    const step: Step = [command, ...points.map(each => each * by)]
    const near = lowered(at, step)

    if (points.length > 0) at = step.slice(-2) as [number, number]

    return near
  })
  const [first] = steps ?? []

  if (!steps || !first || first[0] !== 'm') return undefined

  const { path, end } = written(steps)

  return {
    steps,
    first: [Math.round(first[1]!), Math.round(first[2]!)],
    rest: path.replace(/^m-?\d+[ -]\d+/, ''),
    end,
  }
}

type SetLetter = Sized & { x: number }

/** From where to where the letters cross a strip, for a line to end there. */
function crossings(letters: SetLetter[], top: number, low: number) {
  const spans: [number, number][] = []

  for (const { steps, x: left } of letters) {
    let [x, y] = [0, 0]
    let span: [number, number] | undefined

    for (const [, ...at] of steps) {
      const [endX = x, endY = y] = at.slice(-2)
      const [high, deep] = [Math.min(y, endY), Math.max(y, endY)]

      if (at.length > 0 && high < low && deep > top) {
        // Where on its way it is in the strip, near enough for a gap.
        const its = [top, low].map(edge => {
          const to = Math.min(Math.max(edge, high), deep)

          return x + ((endX - x) * (to - y)) / (endY - y || 1)
        })

        span = [
          Math.min(span?.[0] ?? Infinity, ...its),
          Math.max(span?.[1] ?? -Infinity, ...its),
        ]
      }
      ;[x, y] = [endX, endY]
    }
    if (span) spans.push([span[0] + left, span[1] + left])
  }

  return spans.sort(([a], [b]) => a - b)
}

const strip = (x: number, y: number, w: number, h: number): Step[] => [
  ['m', x, y],
  ['l', x + w, y],
  ['l', x + w, y + h],
  ['l', x, y + h],
  ['z'],
]

/** The lines along a text, an underline kept off the letters it would cross. */
function linesAlong(
  text: Text,
  decoration: string,
  letters: SetLetter[],
  grid: number,
): Step[] {
  // As Chrome does it: a tenth of the size, and all on whole px.
  const tenth = Math.max(text.size / 10, 1)
  const wide = Math.floor(tenth)
  const from = text.x * grid
  const to = (text.x + text.w) * grid
  const tall = wide * grid

  return decoration.split(' ').flatMap(line => {
    if (line === 'line-through') {
      const up = Math.round(text.size * 0.32 + tenth / 2)

      return strip(from, (text.y - up) * grid, to - from, tall)
    }
    if (line === 'overline') {
      const up = Math.round(text.size) + Math.floor(wide / 2)

      return strip(from, (text.y - up) * grid, to - from, tall)
    }
    if (line !== 'underline') return []

    const top = (text.y + Math.ceil(tenth / 2)) * grid
    const parts: Step[] = []
    let x = from

    // Letters are told of from the line they stand on.
    const high = top - Math.round(text.y * grid)

    for (const [left, right] of crossings(letters, high, high + tall)) {
      if (left - tall > x) parts.push(...strip(x, top, left - tall - x, tall))
      x = Math.max(x, right + tall)
    }
    if (to > x) parts.push(...strip(x, top, to - x, tall))

    return parts
  })
}

/**
 * A text as one path in units of which `grid` go to a px, or undefined where
 * a letter of it is not known.
 */
export function shapeOf(
  text: Text,
  all: Record<string, Letters> | undefined,
  grid: number,
  decoration = '',
): string | undefined {
  const letters = lettersFor(all, text)
  const placed = letters && setLetters(text, letters)

  if (!placed) return undefined

  const by = (text.size / letters.em) * grid
  const line = Math.round(text.y * grid)
  const set: SetLetter[] = []
  let path = ''
  // Where the pen is, for each letter to be told from there.
  let [x, y] = [0, 0]
  for (const { entry, x: from } of placed) {
    const letter = sized(entry, by)

    if (!letter || path.length > MOST_PATH) return undefined

    const left = Math.round((text.x + from) * grid)
    const down = line + letter.first[1] - y

    path += `m${left + letter.first[0] - x}${down < 0 ? '' : ' '}${down}`
    path += letter.rest
    ;[x, y] = [left + letter.end[0], line + letter.end[1]]
    set.push({ ...letter, x: left })
  }
  if (decoration !== '') {
    const lines = linesAlong(text, decoration, set, grid)

    path += written(
      lines.map(([command, ...points]) => [
        command,
        ...points.map((each, i) => each - (i % 2 ? y : x)),
      ]),
    ).path
  }

  return path === '' ? undefined : path
}
