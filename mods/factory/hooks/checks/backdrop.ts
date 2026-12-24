import type { Capture, Gradient, Paint } from '../../types'
import { WHITE, colourOf, over, ratioOf } from './colour'
import type { Colour, Rgb } from './colour'

type Box = Extract<Paint, { k: 'box' }>
type Drawing = Extract<Paint, { k: 'svg' }>
type Turn = NonNullable<Paint['turn']>
export type Point = { x: number; y: number }
type Rect = { x: number; y: number; w: number; h: number }

/** Words to measure: where they are, and what they are filled with. */
export type Words = {
  // Its place in the list: what comes before it is beneath.
  at: number
  color: string
  gradient?: Gradient & { over: Rect }
  turn?: Turn
  fade?: Paint['fade']
  isUnknown?: true
}

/** What the eye meets at a point of the words. */
export type Met = { ratio: number } | 'hidden' | 'unknown'

const isWithin = ({ x, y }: Point, area: Rect) =>
  x >= area.x && x <= area.x + area.w && y >= area.y && y <= area.y + area.h

/** Where on the page a point of a turned thing is. */
export const turned = ({ x, y }: Point, [a, b, c, d, e, f]: Turn): Point => ({
  x: a * x + c * y + e,
  y: b * x + d * y + f,
})

/** The point of a turned thing that is at this place on the page. */
const turnedBack = ({ x, y }: Point, [a, b, c, d, e, f]: Turn): Point => {
  const scale = a * d - b * c

  return {
    x: (d * (x - e) - c * (y - f)) / scale,
    y: (a * (y - f) - b * (x - e)) / scale,
  }
}

const pointIn = (paint: Paint, onPage: Point) =>
  paint.turn ? turnedBack(onPage, paint.turn) : onPage

/** Whether a drawing may have paint there; all of it may where it can't say. */
function isInked({ x, y, inked }: Drawing, point: Point): boolean {
  if (!inked) return true

  const column = Math.min(Math.floor((point.x - x) / inked.cell), inked.across - 1)
  const row = Math.floor((point.y - y) / inked.cell)

  return inked.marks[row * inked.across + column] === '1'
}

/** Whether a box or a drawing is at a place, lines along words left out. */
function isAt(paint: Paint, onPage: Point): paint is Box | Drawing {
  if (paint.k === 'text' || (paint.k === 'box' && paint.isLine)) return false

  const point = pointIn(paint, onPage)

  return (
    isWithin(point, paint) &&
    (!paint.clip || isWithin(point, paint.clip)) &&
    (!paint.edge || isWithin(onPage, paint.edge)) &&
    (paint.k === 'box' || isInked(paint, point))
  )
}

/** Hides all that is beneath it. */
const isOpaque = (box: Box) =>
  !box.fade?.length &&
  !box.isUnknown &&
  ((box.fill !== undefined && colourOf(box.fill).alpha === 1) ||
    (box.gradient !== undefined &&
      box.gradient.stops.length > 0 &&
      box.gradient.stops.every(stop => colourOf(stop).alpha === 1)))

/** `top` over what may be see-through itself. */
function mixed(top: Colour, under: Colour): Colour {
  const alpha = top.alpha + under.alpha * (1 - top.alpha)

  return {
    alpha,
    rgb: top.rgb.map((value, i) =>
      alpha === 0
        ? 0
        : (value * top.alpha + under.rgb[i]! * under.alpha * (1 - top.alpha)) /
          alpha,
    ) as Rgb,
  }
}

const between = (a: Colour, b: Colour, share: number): Colour => {
  const alpha = a.alpha + (b.alpha - a.alpha) * share

  // As CSS does it: what is see-through has no say in the colour.
  return {
    alpha,
    rgb: a.rgb.map((value, i) =>
      alpha === 0
        ? 0
        : (value * a.alpha * (1 - share) + b.rgb[i]! * b.alpha * share) / alpha,
    ) as Rgb,
  }
}

/**
 * A gradient's colour at a point of the area it fills. Where it does not say
 * where its stops are, it is the stop `pick`, for each to be tried.
 */
function gradientAt(
  { angle, stops, at, radial }: Gradient,
  area: Rect,
  { x, y }: Point,
  pick: number,
): Colour {
  const colours = stops.map(colourOf)
  const last = colours.length - 1

  if (!at || at.length !== stops.length) return colours[Math.min(pick, last)]!

  let place: number

  if (radial) {
    place = Math.hypot(
      (x - radial.x) / (radial.rx || 1e-6),
      (y - radial.y) / (radial.ry || 1e-6),
    )
  } else {
    const turn = (angle * Math.PI) / 180
    const [across, down] = [Math.sin(turn), -Math.cos(turn)]
    const length = Math.abs(area.w * across) + Math.abs(area.h * down)
    const along =
      (x - area.x - area.w / 2) * across + (y - area.y - area.h / 2) * down

    place = 0.5 + along / (length || 1)
  }

  const next = at.findIndex(stop => stop > place)

  if (next === 0) return colours[0]!
  if (next < 0) return colours[last]!

  const from = at[next - 1]!

  return between(
    colours[next - 1]!,
    colours[next]!,
    (place - from) / (at[next]! - from),
  )
}

/** A box's colours at a point, the lowest first. */
const layersOf = (box: Box, point: Point, pick: number): Colour[] => [
  ...(box.fill === undefined ? [] : [colourOf(box.fill)]),
  ...(box.gradient?.stops.length
    ? [gradientAt(box.gradient, box, point, pick)]
    : []),
]

type Layer = { colours: Colour[]; fade?: Paint['fade'] }

/** What layers come to on the page, those of a faded element faded as one. */
function blended(page: Rgb, layers: Layer[]): Rgb {
  const open: { group: number; opacity: number; colour: Colour }[] = [
    { group: NaN, opacity: 1, colour: { rgb: page, alpha: 1 } },
  ]
  const top = () => open[open.length - 1]!
  const close = (depth: number) => {
    while (open.length - 1 > depth) {
      const { colour, opacity } = open.pop()!
      top().colour = mixed(
        { ...colour, alpha: colour.alpha * opacity },
        top().colour,
      )
    }
  }

  for (const { colours, fade = [] } of layers) {
    const shared = fade.findIndex(([group], i) => open[i + 1]?.group !== group)

    close(shared < 0 ? fade.length : shared)
    for (const [group, opacity] of fade.slice(open.length - 1)) {
      open.push({ group, opacity, colour: { rgb: [0, 0, 0], alpha: 0 } })
    }
    for (const colour of colours) top().colour = mixed(colour, top().colour)
  }
  close(0)

  return top().colour.rgb
}

/** What the eye meets where the words are at `onPage`: the worst it may be. */
export function meet(capture: Capture, words: Words, onPage: Point): Met {
  const { paint } = capture

  for (let i = words.at + 1; i < paint.length; i++) {
    const cover = paint[i]!

    if (cover.k === 'box' && isAt(cover, onPage) && isOpaque(cover)) return 'hidden'
  }

  if (words.isUnknown) return 'unknown'

  const beneath: Box[] = []

  for (let i = words.at - 1; i >= 0; i--) {
    const each = paint[i]!

    if (!isAt(each, onPage)) continue
    if (each.k === 'svg' || each.isImage || each.isUnknown) return 'unknown'

    beneath.unshift(each)

    if (isOpaque(each)) break
  }

  const page = over(colourOf(capture.bg), WHITE)
  const gradients = [words.gradient, ...beneath.map(({ gradient }) => gradient)]
  const picks = Math.max(
    1,
    ...gradients.map(each => (each && !each.at ? each.stops.length : 1)),
  )
  const point = words.turn ? turnedBack(onPage, words.turn) : onPage
  let ratio = Infinity

  for (let pick = 0; pick < picks; pick++) {
    const layers = beneath.map(
      (box): Layer => ({
        colours: layersOf(box, pointIn(box, onPage), pick),
        fade: box.fade,
      }),
    )
    const ink = words.gradient?.stops.length
      ? gradientAt(words.gradient, words.gradient.over, point, pick)
      : colourOf(words.color)

    ratio = Math.min(
      ratio,
      ratioOf(
        blended(page, [...layers, { colours: [ink], fade: words.fade }]),
        blended(page, layers),
      ),
    )
  }

  return { ratio }
}
