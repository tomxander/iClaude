import type { Capture, Paint } from '../../types'
import { meet, turned } from './backdrop'
import type { Point, Words } from './backdrop'
import { Unreadable } from './colour'

export { contrastOf } from './colour'

type Text = Extract<Paint, { k: 'text' }>
type Clip = NonNullable<Paint['clip']>

/** What the contrast check finds on a picture of a screen. */
export type Found = {
  problems: string[]
  // The words it could not measure: on a picture, under a filter, or filled
  // with what is no single colour.
  unmeasured: string[]
}

const SHOWN = 40

/** The most places of a line that are looked at. */
const MOST_PLACES = 60

/** Half of what a line across the letters may take without being their ground. */
const HAIR = 1.5

/** Bullets, dots, dashes and slashes: nobody has to read them. */
const DECORATION = /^[\s•·∙◦‣⁃●○■□▪▫….\-–—―_/\\|¦]+$/

const neededFor = (sizePx: number, weight: number) =>
  sizePx >= 24 || (sizePx >= 18.66 && weight >= 700) ? 3 : 4.5

export function passesAA(
  ratio: number,
  sizePx: number,
  weight: number,
): boolean {
  return ratio >= neededFor(sizePx, weight)
}

/** One line of words, `top` and `low` being about where its letters are. */
type Line = Words & {
  s: string
  size: number
  weight: number
  x: number
  w: number
  spacing?: number
  top: number
  low: number
  clip?: Clip
  edge?: Clip
}

const lineOf = (text: Text, at: number): Line => ({
  ...text,
  at,
  s: text.whole ?? text.s,
  top: text.y - text.size * 0.6,
  low: text.y,
})

/** Every line of words in the list, those in drawings too. */
const linesOf = (paint: Paint[]): Line[] =>
  paint.flatMap((each, at) => {
    if (each.k === 'text') return [lineOf(each, at)]
    if (each.k !== 'svg') return []

    const { clip, edge, turn, fade, isUnknown } = each

    return (each.labels ?? []).map(label => ({
      ...label,
      // Beneath its words the drawing itself lies too.
      at: at + 1,
      top: label.y + label.h * 0.25,
      low: label.y + label.h * 0.75,
      clip,
      edge,
      turn,
      fade,
      ...(isUnknown && { isUnknown }),
    }))
  })

/**
 * Places on the page along the letters of a line that can be seen: its middle,
 * from the first letter to the last. None where too little of it shows to read.
 */
function placesOf(line: Line, page: { w: number; h: number }): Point[] {
  const { size, clip, edge, turn } = line
  // After the last letter comes its spacing, with nothing to read.
  const end = line.x + line.w - Math.max(line.spacing ?? 0, 0)
  let [left, right] = [line.x, end]
  let { top, low } = line

  if (clip) {
    left = Math.max(left, clip.x)
    right = Math.min(right, clip.x + clip.w)
    top = Math.max(top, clip.y)
    low = Math.min(low, clip.y + clip.h)
  }
  if (!turn) {
    left = Math.max(left, 0)
    right = Math.min(right, page.w)
  }

  const isSliver =
    right - left < Math.min(size * 0.3, line.w) || low - top < size * 0.15

  if (isSliver) return []

  const inset = Math.min(size * 0.12, (right - left) / 2)
  const [from, to] = [left + inset, right - inset]
  const steps = Math.min(Math.ceil((to - from) / (size * 0.5 || 1)), MOST_PLACES)

  return Array.from({ length: steps + 1 }, (_, i) => {
    const point = { x: from + ((to - from) * i) / (steps || 1), y: (top + low) / 2 }

    return turn ? turned(point, turn) : point
  }).filter(
    ({ x, y }) =>
      x >= 0 &&
      y >= 0 &&
      x <= page.w &&
      y <= page.h &&
      (!edge ||
        (x >= edge.x &&
          x <= edge.x + edge.w &&
          y >= edge.y &&
          y <= edge.y + edge.h)),
  )
}

/** The worst contrast along a line, or that some of it could not be known. */
function worstOf(capture: Capture, line: Line) {
  let worst = Infinity
  let isUnknown = false

  for (const { x, y } of placesOf(line, capture)) {
    // Two places a hair to each side: a thin rule is only ever at one.
    const met = [-HAIR, HAIR]
      .map(off => meet(capture, line, { x: x + off, y: y + off }))
      .filter(each => each !== 'hidden')

    if (met.includes('unknown')) isUnknown = true
    else {
      const ratios = met.map(each => (each === 'unknown' ? 0 : each.ratio))
      if (ratios.length > 0) worst = Math.min(worst, Math.max(...ratios))
    }
  }

  return { worst, isUnknown }
}

/**
 * Each text of a screen that fails AA on what is beneath it, once however many
 * lines it takes. `where` says more of which picture of the screen it is.
 */
export function contrastIn(
  screen: string,
  capture: Capture,
  where = '',
): Found {
  const failed = new Map<string, { named: string; need: number; ratio: number }>()
  const unreadable = new Set<string>()
  const unmeasured = new Set<string>()

  const all = [capture.paint, ...(capture.views ?? [])].flatMap(paint =>
    linesOf(paint).map(line => ({ line, page: { ...capture, paint } })),
  )

  for (const { line, page } of all) {
    if (line.s.trim() === '' || DECORATION.test(line.s)) continue

    const words = Array.from(line.s).slice(0, SHOWN).join('')
    const named = `screens/${screen}.html${where}: the text "${words}"`

    try {
      const { worst, isUnknown } = worstOf(page, line)

      if (!passesAA(worst, line.size, line.weight)) {
        const need = neededFor(line.size, line.weight)
        const key = `${named} needs ${need}`
        failed.set(key, {
          named,
          need,
          ratio: Math.min(worst, failed.get(key)?.ratio ?? worst),
        })
      } else if (isUnknown) unmeasured.add(words)
    } catch (error) {
      if (!(error instanceof Unreadable)) throw error

      unreadable.add(
        `${named} cannot be measured for contrast because of the colour "${error.colour}"; use a hex, rgb() or color(srgb …) colour.`,
      )
    }
  }

  return {
    problems: [
      ...[...failed.values()].map(({ named, need, ratio }) => {
        // Cut, not rounded: 4.497 must not read as 4.50.
        const shown = (Math.floor(ratio * 100) / 100).toFixed(2)

        return `${named} has contrast ${shown}:1 and needs ${need}:1.`
      }),
      ...unreadable,
    ],
    unmeasured: [...unmeasured],
  }
}
