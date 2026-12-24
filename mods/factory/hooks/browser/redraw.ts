import type { Capture, Corners, Paint } from '../../types'
import { cleanDrawing, colourFrom, escaped, tag } from './clean'
import type { Attributes } from './clean'

type Box = Extract<Paint, { k: 'box' }>
type Text = Extract<Paint, { k: 'text' }>
type Svg = Extract<Paint, { k: 'svg' }>
type Rect = { x: number; y: number; w: number; h: number }

/** How much of a page one drawing shows, in px. */
const SECTION = 2400

/** The most characters of a drawing; the surface refuses one past 131,072. */
const MOST = 120_000

/** Text smaller than this goes first when a drawing is too long. */
const SMALL_PRINT = 11

const FURTHEST = 1_000_000

/** A number to a hundredth, whatever the page made of it. */
const num = (value: unknown): number => {
  const read = typeof value === 'number' && Number.isFinite(value) ? value : 0
  const kept = Math.min(Math.max(read, -FURTHEST), FURTHEST)

  return Math.round(kept * 100) / 100
}

const size = (value: unknown) => Math.max(num(value), 0)

const rectOf = (rect: Rect): Rect => ({
  x: num(rect.x),
  y: num(rect.y),
  w: size(rect.w),
  h: size(rect.h),
})

/** Shapes to refer to, such as gradients, each with an id of its own. */
class Definitions {
  readonly made: string[] = []

  constructor(private readonly prefix: string) {}

  /** Adds what `draw` makes for an id, and answers the reference to it. */
  add(draw: (id: string) => string): string {
    const id = `${this.prefix}-${this.made.length}`
    this.made.push(draw(id))

    return `url(#${id})`
  }
}

const cornersOf = (value: unknown): Corners | undefined =>
  Array.isArray(value) && value.length === 4
    ? (value.map(size) as Corners)
    : undefined

/** A rectangle whose corners are each its own, as path data. */
function roundedPath({ x, y, w, h }: Rect, [tl, tr, br, bl]: Corners): string {
  const right = num(x + w)
  const low = num(y + h)
  const arc = (r: number, toX: number, toY: number) =>
    r > 0 ? `A${r} ${r} 0 0 1 ${num(toX)} ${num(toY)}` : ''

  return [
    `M${num(x + tl)} ${y}H${num(right - tr)}`,
    `${arc(tr, right, y + tr)}V${num(low - br)}`,
    `${arc(br, right - br, low)}H${num(x + bl)}`,
    `${arc(bl, x, low - bl)}V${num(y + tl)}`,
    `${arc(tl, x + tl, y)}Z`,
  ].join('')
}

/** A rectangle, rounded alike or corner by corner. */
function shape(rect: Rect, r: number, corners?: Corners, more: Attributes = {}) {
  return corners && corners.some(each => each !== corners[0])
    ? tag('path', { d: roundedPath(rect, corners), ...more })
    : tag('rect', {
        x: rect.x,
        y: rect.y,
        width: rect.w,
        height: rect.h,
        rx: (corners?.[0] ?? r) || undefined,
        ...more,
      })
}

/** The gradient of a box as a reference; its stops at their places. */
function gradientFill(
  { x, y, w, h }: Rect,
  gradient: NonNullable<Box['gradient']>,
  definitions: Definitions,
): string | undefined {
  const stops = Array.isArray(gradient.stops) ? gradient.stops : []

  if (stops.length === 0) return undefined

  const at = stops.map((_, i) => {
    const place = gradient.at?.[i]

    return typeof place === 'number' && Number.isFinite(place)
      ? place
      : i / Math.max(stops.length - 1, 1)
  })
  // SVG takes no stop off its line, so the line is made to reach them all.
  const from = Math.min(0, ...at)
  const to = Math.max(1, ...at)
  const inner = stops
    .map((stop, i) =>
      tag('stop', {
        offset: Math.round(((at[i]! - from) / (to - from)) * 10_000) / 10_000,
        'stop-color': colourFrom(stop) ?? 'none',
      }),
    )
    .join('')
  const units = { gradientUnits: 'userSpaceOnUse' }
  const { radial } = gradient

  if (radial) {
    const place = `translate(${num(radial.x)} ${num(radial.y)}) scale(${size(radial.rx)} ${size(radial.ry)})`

    return definitions.add(id =>
      tag(
        'radialGradient',
        { id, ...units, cx: 0, cy: 0, r: num(to), gradientTransform: place },
        inner,
      ),
    )
  }

  const angle = (num(gradient.angle) * Math.PI) / 180
  const [across, down] = [Math.sin(angle), -Math.cos(angle)]
  const length = Math.abs(w * across) + Math.abs(h * down)
  const point = (place: number) => [
    num(x + w / 2 + across * length * (place - 0.5)),
    num(y + h / 2 + down * length * (place - 0.5)),
  ]
  const [x1, y1] = point(from)
  const [x2, y2] = point(to)

  return definitions.add(id =>
    tag('linearGradient', { id, ...units, x1, y1, x2, y2 }, inner),
  )
}

/** The borders of a box, drawn inside its edge as CSS does. */
function bordersOf(box: Box, rect: Rect, corners: Corners | undefined, definitions: Definitions) {
  const sides = (Array.isArray(box.border) ? box.border : []).map(
    side => [size(side?.[0]), colourFrom(side?.[1])] as const,
  )
  const [first] = sides
  const { x, y, w, h } = rect
  const r = size(box.r)

  if (sides.length !== 4 || !first) return ''

  if (sides.every(([width, colour]) => width === first[0] && colour === first[1])) {
    const [width, colour] = first

    if (width === 0 || !colour) return ''

    const half = width / 2
    const inset = (radius: number) => num(Math.max(radius - half, 0))
    const dash =
      box.dash === 'dashed'
        ? `${num(width * 3)} ${num(width * 2)}`
        : box.dash === 'dotted'
          ? `0 ${num(width * 2)}`
          : undefined

    return shape(
      {
        x: num(x + half),
        y: num(y + half),
        w: size(w - width),
        h: size(h - width),
      },
      inset(r),
      corners?.map(inset) as Corners | undefined,
      {
        fill: 'none',
        stroke: colour,
        'stroke-width': width,
        'stroke-dasharray': dash,
        'stroke-linecap': box.dash === 'dotted' ? 'round' : undefined,
      },
    )
  }

  const [top, side, low, start] = sides as [typeof first, typeof first, typeof first, typeof first]
  const strips: [Rect, string | undefined][] = [
    [{ x, y, w, h: top[0] }, top[1]],
    [{ x: num(x + w - side[0]), y, w: side[0], h }, side[1]],
    [{ x, y: num(y + h - low[0]), w, h: low[0] }, low[1]],
    [{ x, y, w: start[0], h }, start[1]],
  ]
  const drawn = strips
    .filter(([strip, colour]) => colour && strip.w > 0 && strip.h > 0)
    .map(([strip, colour]) => shape(strip, 0, undefined, { fill: colour }))
    .join('')

  if (drawn === '' || (r === 0 && !corners?.some(Boolean))) return drawn

  const edge = definitions.add(id =>
    tag('clipPath', { id }, shape(rect, r, corners)),
  )

  return tag('g', { 'clip-path': edge }, drawn)
}

function drawBox(box: Box, definitions: Definitions): string {
  const rect = rectOf(box)
  const corners = cornersOf(box.corners)
  const r = size(box.r)
  const { x, y, w, h } = rect

  if (box.isImage) {
    const [right, low] = [num(x + w), num(y + h)]

    return (
      shape(rect, r, corners, { fill: '#d4d4d4' }) +
      tag('path', {
        d: `M${x} ${y}L${right} ${low}M${right} ${y}L${x} ${low}`,
        stroke: '#a3a3a3',
        fill: 'none',
      })
    )
  }

  const fills = [
    colourFrom(box.fill),
    box.gradient && gradientFill(rect, box.gradient, definitions),
  ]

  return (
    fills
      .filter(fill => fill !== undefined)
      .map(fill => shape(rect, r, corners, { fill }))
      .join('') + bordersOf(box, rect, corners, definitions)
  )
}

/** The words of `text-decoration` SVG knows. */
const decorationOf = (value: unknown) =>
  String(value ?? '')
    .split(' ')
    .filter(word => /^(underline|overline|line-through)$/.test(word))
    .join(' ') || undefined

function drawText(text: Text): string {
  return tag(
    'text',
    {
      x: num(text.x),
      y: num(text.y),
      fill: colourFrom(text.color) ?? 'none',
      'font-size': size(text.size),
      'font-weight': num(text.weight) || 400,
      'font-family': String(text.family).replace(/[^\p{L}\p{N}\s,"'._-]/gu, ''),
      'font-style': text.isItalic ? 'italic' : undefined,
      'letter-spacing': num(text.spacing) || undefined,
      'text-decoration': decorationOf(text.decoration),
      // The width it had in the browser, whatever font is found here.
      textLength: size(text.w) || undefined,
    },
    escaped(String(text.s)),
  )
}

function drawSvg(svg: Svg): string {
  const { x, y, w, h } = rectOf(svg)
  const viewBox = String(svg.viewBox)
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  const { attributes, inner } = cleanDrawing(svg.attrs, String(svg.inner))

  return tag(
    'svg',
    {
      x,
      y,
      width: w,
      height: h,
      viewBox:
        viewBox.length === 4 && viewBox.every(Number.isFinite)
          ? viewBox.join(' ')
          : `0 0 ${w} ${h}`,
      ...attributes,
    },
    inner,
  )
}

/** A thing as drawn, with what a parent cuts off and how it is turned. */
function draw(paint: Paint, definitions: Definitions): string {
  let drawn =
    paint.k === 'box'
      ? drawBox(paint, definitions)
      : paint.k === 'text'
        ? drawText(paint)
        : drawSvg(paint)

  if (drawn === '') return ''

  if (typeof paint.clip === 'object' && paint.clip !== null) {
    const { clip } = paint
    const edge = definitions.add(id =>
      tag('clipPath', { id }, shape(rectOf(clip), 0, cornersOf(clip.corners))),
    )

    drawn = tag('g', { 'clip-path': edge }, drawn)
  }

  if (Array.isArray(paint.turn) && paint.turn.length === 6) {
    // More places than a length: a matrix multiplies what is far from 0.
    const matrix = paint.turn.map(each =>
      Number.isFinite(each) ? Math.round(each * 1e5) / 1e5 : 0,
    )

    drawn = tag('g', { transform: `matrix(${matrix.join(' ')})` }, drawn)
  }

  return drawn
}

type Drawn = { paint: Paint; markup: string }

const lengthOf = (items: Drawn[]) =>
  items.reduce((sum, { markup }) => sum + markup.length, 0)

/** As much as fits: without small print, then icons, then what comes last. */
function fitting(items: Drawn[], room: number): Drawn[] {
  let kept = items

  for (const isSpared of [
    ({ paint }: Drawn) => paint.k !== 'text' || !(paint.size < SMALL_PRINT),
    ({ paint }: Drawn) => paint.k !== 'svg',
  ]) {
    if (lengthOf(kept) <= room) return kept
    kept = kept.filter(isSpared)
  }

  let left = room

  return kept.filter(({ markup }) => {
    if (markup.length > room) return false
    left -= markup.length

    return left >= 0
  })
}

/** Whether a thing shows between two heights of the page. */
function isBetween(paint: Paint, from: number, to: number): boolean {
  // Where a turn takes it is not worked out: the drawing cuts it off.
  if (paint.turn) return true

  const [top, low] =
    paint.k === 'text'
      ? [num(paint.y) - size(paint.size) * 1.2, num(paint.y) + size(paint.size) * 0.5]
      : [num(paint.y), num(paint.y) + size(paint.h)]

  return low >= from && top <= to
}

/**
 * Draws one section of a captured screen as an SVG document. Everything in a
 * capture came from a page a model wrote: only shapes, numbers, colours and
 * escaped text go into the drawing.
 */
export function redraw(
  capture: Capture,
  section: number,
): { svg: string; sections: number } {
  const w = Math.max(size(capture.w), 1)
  const h = Math.max(size(capture.h), 1)
  const sections = Math.max(Math.ceil(h / SECTION), 1)
  const at = Math.min(Math.max(Math.trunc(num(section)), 0), sections - 1)
  const top = at * SECTION
  const height = Math.min(h - top, SECTION)
  const items = capture.paint
    .filter(paint => isBetween(paint, top, top + height))
    .map((paint, i): Drawn => {
      const definitions = new Definitions(`factory-${i}`)
      const drawn = draw(paint, definitions)
      const { made } = definitions

      return {
        paint,
        markup: made.length > 0 ? tag('defs', {}, made.join('')) + drawn : drawn,
      }
    })
  const page = (inner: string) =>
    tag(
      'svg',
      {
        xmlns: 'http://www.w3.org/2000/svg',
        width: w,
        height,
        viewBox: `0 ${top} ${w} ${height}`,
      },
      tag('rect', {
        y: top || undefined,
        width: w,
        height,
        fill: colourFrom(capture.bg) ?? '#fff',
      }) + inner,
    )
  const room = MOST - page('').length

  return {
    svg: page(
      fitting(items, room)
        .map(({ markup }) => markup)
        .join(''),
    ),
    sections,
  }
}
