import type { Capture, Corners, Gradient, Paint, Stroke } from '../../types'
import { cleanDrawing, colourFrom, escaped, tag } from './clean'
import type { Attributes, Budget } from './clean'
import { asLongAsFits, faded, styleShared, withShapes } from './fit'
import type { Drawn, Shared } from './fit'
import { shapeOf } from './shapes'

type Box = Extract<Paint, { k: 'box' }>
type Text = Extract<Paint, { k: 'text' }>
type Svg = Extract<Paint, { k: 'svg' }>
type Rect = { x: number; y: number; w: number; h: number }

/** How much of a page one drawing shows, in px. */
export const SECTION = 1200

/** What is left below the last whole one is shown with it, up to so much. */
const LEAST_SECTION = 240

/** The most characters of a drawing; the surface refuses one past 131,072. */
const MOST = 120_000

/** The same for a small one. */
const MOST_THUMB = 23_999

/** The units to a px that letters are drawn in: the finest that fits. */
const GRIDS = [8, 4]

/** Words lower than that in a small picture are drawn as bars, in px. */
const LEAST_READ = 3

/** A page wider than this is a laptop's. */
const PHONE_WIDEST = 800

/** How many elements a drawing may draw again by reference, in all. */
const MOST_REPEATS = 5_000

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

/** Shapes to refer to, such as gradients; two alike are one. */
class Definitions {
  // `prefix` tells them from those of another drawing in the same document.
  constructor(private readonly prefix = '') {}

  /** What each is, by its id. */
  readonly made = new Map<string, string>()
  private readonly ids = new Map<string, string>()
  private used = new Set<string>()

  /** Adds what `draw` makes for an id, and answers the reference to it. */
  add(draw: (id: string) => string): string {
    const alike = draw('')
    const id = this.ids.get(alike) ?? `factory-${this.prefix}${this.ids.size}`

    this.ids.set(alike, id)
    this.made.set(id, draw(id))
    this.used.add(id)

    return `url(#${id})`
  }

  /** The ids asked for since this was last called. */
  taken(): string[] {
    const ids = [...this.used]
    this.used = new Set()

    return ids
  }
}

const cornersOf = (value: unknown): Corners | undefined =>
  Array.isArray(value) && value.length === 4
    ? (value.map(size) as Corners)
    : undefined

/** How far a corner is rounded across and down, which may differ. */
type Round = [across: number, down: number]

/**
 * A rectangle whose corners are each its own, as path data. A corner that is
 * not round both ways is square.
 */
function cornersPath({ x, y, w, h }: Rect, rounds: Round[]): string {
  const [tl, tr, br, bl] = rounds.map(
    ([across, down]): Round => (across > 0 && down > 0 ? [across, down] : [0, 0]),
  ) as [Round, Round, Round, Round]
  const right = num(x + w)
  const low = num(y + h)
  const arc = ([across, down]: Round, toX: number, toY: number) =>
    across > 0 ? `A${across} ${down} 0 0 1 ${num(toX)} ${num(toY)}` : ''

  return [
    `M${num(x + tl[0])} ${y}H${num(right - tr[0])}`,
    `${arc(tr, right, y + tr[1])}V${num(low - br[1])}`,
    `${arc(br, right - br[0], low)}H${num(x + bl[0])}`,
    `${arc(bl, x, low - bl[1])}V${num(y + tl[1])}`,
    `${arc(tl, x + tl[0], y)}Z`,
  ].join('')
}

/** The same, each corner round alike both ways. */
const roundedPath = (rect: Rect, corners: Corners): string =>
  cornersPath(rect, corners.map((r): Round => [r, r]))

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

/** A gradient over a rectangle as a reference; its stops at their places. */
function gradientFill(
  { x, y, w, h }: Rect,
  gradient: Gradient,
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

type Side = { width: number; colour?: string; stroke: Stroke }

const STROKES: readonly unknown[] = ['dashed', 'dotted', 'double']

const sidesOf = (box: Box): Side[] =>
  (Array.isArray(box.border) ? box.border : []).map((side, i) => {
    const width = size(side?.[0])
    const stroke = Array.isArray(box.strokes) ? box.strokes[i] : undefined
    const isKnown =
      STROKES.includes(stroke) && (stroke !== 'double' || width >= 3)

    return {
      width,
      colour: colourFrom(side?.[1]),
      stroke: isKnown ? stroke! : 'solid',
    }
  })

/** How the line of a side is broken up, none where it is whole. */
const dashOf = ({ width, stroke }: Side): Attributes =>
  stroke === 'dashed'
    ? { 'stroke-dasharray': `${num(width * 3)} ${num(width * 2)}` }
    : stroke === 'dotted'
      ? { 'stroke-dasharray': `0 ${num(width * 2)}`, 'stroke-linecap': 'round' }
      : {}

/** A line all round, `inset` from the edge and `width` wide. */
function ring(
  { x, y, w, h }: Rect,
  r: number,
  corners: Corners | undefined,
  inset: number,
  width: number,
  stroke: Attributes,
): string {
  const half = inset + width / 2
  const inner = (radius: number) => num(Math.max(radius - half, 0))

  return shape(
    {
      x: num(x + half),
      y: num(y + half),
      w: size(w - 2 * half),
      h: size(h - 2 * half),
    },
    inner(r),
    corners?.map(inner) as Corners | undefined,
    { fill: 'none', ...stroke, 'stroke-width': width },
  )
}

/** One side alone: a strip along the edge, two, or a broken line in it. */
function drawSide(side: Side, at: number, { x, y, w, h }: Rect): string {
  const { width, colour, stroke } = side
  const isAcross = at % 2 === 0
  // A strip of the side, so far from the edge.
  const strip = (inset: number, deep: number): Rect => {
    const far = at === 1 || at === 2

    return isAcross
      ? { x, y: num(far ? y + h - inset - deep : y + inset), w, h: num(deep) }
      : { x: num(far ? x + w - inset - deep : x + inset), y, w: num(deep), h }
  }

  if (!colour || width === 0 || w === 0 || h === 0) return ''
  if (stroke === 'dashed' || stroke === 'dotted') {
    const line = strip(0, width)
    const half = width / 2
    const round = stroke === 'dotted' ? half : 0

    return tag('path', {
      d: isAcross
        ? `M${num(x + round)} ${num(line.y + half)}H${num(x + w - round)}`
        : `M${num(line.x + half)} ${num(y + round)}V${num(y + h - round)}`,
      stroke: colour,
      'stroke-width': width,
      ...dashOf(side),
    })
  }

  const strips =
    stroke === 'double'
      ? [strip(0, width / 3), strip((width * 2) / 3, width / 3)]
      : [strip(0, width)]

  return strips.map(each => shape(each, 0, undefined, { fill: colour })).join('')
}

/** Whether a side is one unbroken line in a colour, or no line at all. */
const isWhole = ({ width, colour, stroke }: Side) =>
  width === 0 || (colour !== undefined && stroke === 'solid')

/**
 * What a side may paint of its box: from its edge to the middle, between the
 * lines that go from its two corners through the corners inside the border,
 * which is where CSS has one side's colour end and the next begin.
 */
function wedgeOf(at: number, { x, y, w, h }: Rect, widths: number[]): string {
  const [top, right, low, left] = widths as [number, number, number, number]
  // Each corner, and the way from it to the corner inside the border.
  const corners = [
    { x, y, dx: left, dy: top },
    { x: x + w, y, dx: -right, dy: top },
    { x: x + w, y: y + h, dx: -right, dy: -low },
    { x, y: y + h, dx: left, dy: -low },
  ]
  const [from, to] = [corners[at]!, corners[(at + 1) % 4]!]
  const isAcross = at % 2 === 0
  const [length, depth] = isAcross ? [w, h / 2] : [h, w / 2]
  // The widths of the sides it meets, which lean its ends towards each other.
  const lean = isAcross
    ? Math.abs(from.dx) + Math.abs(to.dx)
    : Math.abs(from.dy) + Math.abs(to.dy)
  const far = depth / widths[at]!
  // Where they meet before the middle, it ends in a point.
  const isPoint = lean * far >= length
  const reach = isPoint ? length / lean : far
  const end = ({ x: cx, y: cy, dx, dy }: (typeof corners)[number]) =>
    `${num(cx + dx * reach)} ${num(cy + dy * reach)}`
  const ends = isPoint ? [end(to)] : [end(to), end(from)]

  return `M${num(from.x)} ${num(from.y)}L${num(to.x)} ${num(to.y)}L${ends.join('L')}Z`
}

/** Whether a colour paints nothing at all: none, or one with no strength. */
function isClear(colour: string | undefined): boolean {
  if (colour === undefined || /^transparent$/i.test(colour)) return true
  if (/^#(?:[\da-f]{3}0|[\da-f]{6}00)$/i.test(colour)) return true

  const inner = /^(?:rgb|hsl)a?\((.*)\)$/i.exec(colour)?.[1]
  const alpha = inner?.includes('/')
    ? inner.split('/')[1]
    : inner?.split(',')[3]

  return alpha !== undefined && parseFloat(alpha) === 0
}

/**
 * Corners as a box has room for them. One may be larger than half the box
 * where its neighbours leave it the room; where two ask for more than the
 * side they share has, all are made smaller alike, as CSS does.
 */
function fitted(corners: Corners, { w, h }: Rect): Corners {
  const [tl, tr, br, bl] = corners
  const asked = [
    [w, tl + tr],
    [h, tr + br],
    [w, br + bl],
    [h, bl + tl],
  ] as const
  const by = Math.min(
    1,
    ...asked.map(([side, sum]) => (sum > 0 ? side / sum : 1)),
  )

  return corners.map(each => num(each * by)) as Corners
}

/**
 * The borders of a round box whose sides differ: the border's whole shape in
 * the colour most sides have, and each other side's part of it in its own.
 */
function roundSides(
  sides: Side[],
  box: Rect,
  corners: Corners,
  definitions: Definitions,
): string {
  // A browser paints a border on whole pixels, wherever the box begins: left
  // between them, a thin side is a blur of two rows.
  const [x, y] = [Math.round(box.x), Math.round(box.y)]
  const rect = {
    x,
    y,
    w: Math.round(box.x + box.w) - x,
    h: Math.round(box.y + box.h) - y,
  }
  const widths = sides.map(({ width }) => width)
  const [top, right, low, left] = widths as [number, number, number, number]
  const outer = fitted(corners, rect)
  const inside = {
    x: num(rect.x + left),
    y: num(rect.y + top),
    w: size(rect.w - left - right),
    h: size(rect.h - top - low),
  }
  // Inside the border a corner is rounded less by the side it meets each way.
  const beside = [
    [left, top],
    [right, top],
    [right, low],
    [left, low],
  ]
  const inner = outer.map((each, at): Round => {
    const [across, down] = beside[at] as Round

    return [num(Math.max(each - across, 0)), num(Math.max(each - down, 0))]
  })
  const d =
    roundedPath(rect, outer) +
    (inside.w > 0 && inside.h > 0 ? cornersPath(inside, inner) : '')
  const painted = sides.flatMap((side, at) =>
    side.width > 0 ? [{ ...side, at }] : [],
  )
  const colours = [...new Set(painted.map(({ colour }) => colour))]
  const area = (more: Attributes) =>
    tag('path', { d, 'fill-rule': 'evenodd', ...more })

  // In one colour all round, the shape is the border.
  if (colours.length === 1 && painted.length === 4) {
    return isClear(colours[0]) ? '' : area({ fill: colours[0] })
  }

  // Each colour has the parts of its own sides and nothing of another's, so a
  // see-through side shows what lies behind the box and not its neighbour.
  // Those parts are one cut, for no seam to show between two of them.
  return colours
    .filter(colour => !isClear(colour))
    .map(colour => {
      const own = painted.filter(side => side.colour === colour)
      const isAll = own.length === painted.length

      return area({
        fill: colour,
        // Sides without a width have no part of the shape to keep it from.
        ...(!isAll && {
          'clip-path': definitions.add(id =>
            tag(
              'clipPath',
              { id },
              tag('path', {
                d: own.map(({ at }) => wedgeOf(at, rect, widths)).join(''),
              }),
            ),
          ),
        }),
      })
    })
    .join('')
}

/** The borders of a box, drawn inside its edge as CSS does. */
function bordersOf(
  box: Box,
  rect: Rect,
  corners: Corners | undefined,
  definitions: Definitions,
) {
  const sides = sidesOf(box)
  const [first] = sides
  const r = size(box.r)

  if (sides.length !== 4 || !first) return ''

  const isAlike = sides.every(
    ({ width, colour, stroke }) =>
      width === first.width &&
      colour === first.colour &&
      stroke === first.stroke,
  )

  if (isAlike) {
    const { width, colour, stroke } = first

    if (width === 0 || !colour) return ''

    const line = (inset: number, wide: number) =>
      ring(rect, r, corners, inset, wide, { stroke: colour, ...dashOf(first) })

    return stroke === 'double'
      ? line(0, num(width / 3)) + line((width * 2) / 3, num(width / 3))
      : line(0, width)
  }

  const round = corners ?? ([r, r, r, r] as Corners)

  // On a round box a side is no strip: it is its part of the border's shape.
  if (round.some(Boolean) && sides.every(isWhole)) {
    return roundSides(sides, rect, round, definitions)
  }

  const drawn = sides.map((side, at) => drawSide(side, at, rect)).join('')

  if (drawn === '' || (r === 0 && !corners?.some(Boolean))) return drawn

  const edge = definitions.add(id =>
    tag('clipPath', { id }, shape(rect, r, corners)),
  )

  return tag('g', { 'clip-path': edge }, drawn)
}

/** Where a picture stands that cannot be shown. */
function placeholder(rect: Rect, r = 0, corners?: Corners): string {
  const { x, y, w, h } = rect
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

function drawBox(box: Box, definitions: Definitions): string {
  const rect = rectOf(box)
  const corners = cornersOf(box.corners)
  const r = size(box.r)

  if (box.isImage) return placeholder(rect, r, corners)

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

/** The words of `font-variant` worth keeping. */
const variantOf = (value: unknown) =>
  String(value ?? '')
    .split(' ')
    .filter(word =>
      /^((all-)?(small|petite)-caps|unicase|titling-caps|(lining|oldstyle|tabular|proportional)-nums|(diagonal|stacked)-fractions|ordinal|slashed-zero)$/.test(
        word,
      ),
    )
    .join(' ') || undefined

/** What a text is written in, which texts beside each other mostly share. */
const styleOf = (text: Text): Attributes => ({
  fill: colourFrom(text.color) ?? 'none',
  'font-size': size(text.size),
  'font-weight': num(text.weight) || 400,
  'font-family': String(text.family).replace(/[^\p{L}\p{N}\s,"'._-]/gu, ''),
})

function drawText(
  text: Text,
  definitions: Definitions,
  shared: Shared,
): string {
  const { gradient } = text
  const fill =
    gradient?.over && gradientFill(rectOf(gradient.over), gradient, definitions)
  const style = { ...styleOf(text), ...(fill && { fill }) }

  return tag(
    'text',
    {
      x: num(text.x),
      y: num(text.y),
      ...Object.fromEntries(
        Object.entries(style).filter(([name, value]) => shared?.[name] !== value),
      ),
      'font-style': text.isItalic ? 'italic' : undefined,
      'font-variant': variantOf(text.variant),
      'letter-spacing': num(text.spacing) || undefined,
      'word-spacing': num(text.wordSpacing) || undefined,
      'text-decoration': decorationOf(text.decoration),
      // The width it had in the browser, whatever font is found here.
      textLength: size(text.w) || undefined,
    },
    escaped(String(text.s)),
  )
}

/**
 * A text as the shapes of its letters, in units of which `grid` go to a px;
 * nothing where a letter of it is not known.
 */
function drawLetters(
  text: Text,
  definitions: Definitions,
  shared: Shared,
  { letters, grid }: { letters: Capture['letters']; grid: number },
): string {
  const clean = {
    ...text,
    // As the letters were asked for: one with its mark is one.
    s: String(text.s).normalize('NFC'),
    x: num(text.x),
    // A browser sets a line on whole pixels, or its letters would be blurred.
    y: text.turn ? num(text.y) : Math.round(num(text.y)),
    w: size(text.w),
    size: size(text.size),
    spacing: num(text.spacing),
    wordSpacing: num(text.wordSpacing),
  }
  const d = shapeOf(clean, letters, grid, decorationOf(text.decoration))

  if (!d) return ''

  const { gradient } = text
  const over = gradient?.over && rectOf(gradient.over)
  const scaled = (rect: Rect): Rect => ({
    x: rect.x * grid,
    y: rect.y * grid,
    w: rect.w * grid,
    h: rect.h * grid,
  })
  const { radial } = gradient ?? {}
  const fill =
    (over &&
      gradientFill(
        scaled(over),
        {
          ...gradient!,
          ...(radial && {
            radial: {
              x: num(radial.x) * grid,
              y: num(radial.y) * grid,
              rx: size(radial.rx) * grid,
              ry: size(radial.ry) * grid,
            },
          }),
        },
        definitions,
      )) ??
    colourFrom(text.color) ??
    'none'

  return tag('path', {
    transform: `scale(${Math.round(1e4 / grid) / 1e4})`,
    fill: shared?.fill === fill ? undefined : fill,
    d,
  })
}

/** What a drawing starts from, where the texts around it share a style. */
const PLAIN: Attributes = {
  fill: '#000',
  'font-size': 16,
  'font-weight': 400,
  'font-family': 'serif',
}

function drawSvg(
  svg: Svg,
  prefix: string,
  budget: Budget,
  shared: Shared,
): string {
  const rect = rectOf(svg)
  const { x, y, w, h } = rect
  const viewBox = String(svg.viewBox)
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  const clean = cleanDrawing(svg.attrs, String(svg.inner), prefix, budget)

  if (!clean) return placeholder(rect)

  const { attributes, inner } = clean
  const plain = !shared
    ? {}
    : inner.includes('<text')
      ? PLAIN
      : { fill: PLAIN.fill }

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
      ...plain,
      ...attributes,
    },
    inner,
  )
}

/** A thing as drawn, with what a parent cuts off and how it is turned. */
function placed(
  paint: Paint,
  inner: string,
  definitions: Definitions,
): string {
  const cut = (area: Paint['clip'], what: string) => {
    if (typeof area !== 'object' || area === null) return what

    const edge = definitions.add(id =>
      tag('clipPath', { id }, shape(rectOf(area), 0, cornersOf(area.corners))),
    )

    return tag('g', { 'clip-path': edge }, what)
  }

  if (inner === '') return ''

  let drawn = cut(paint.clip, inner)

  if (Array.isArray(paint.turn) && paint.turn.length === 6) {
    // More places than a length: a matrix multiplies what is far from 0.
    const matrix = paint.turn.map(each =>
      Number.isFinite(each) ? Math.round(each * 1e5) / 1e5 : 0,
    )

    drawn = tag('g', { transform: `matrix(${matrix.join(' ')})` }, drawn)
  }

  return cut(paint.edge, drawn)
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

/** How words are drawn: as text, or as shapes where their letters are known. */
type Look = {
  letters?: Capture['letters']
  // How many units go to a px, the finest first: the coarsest is as good as
  // needed, and shorter.
  grids?: readonly number[]
  // Words smaller than that are a bar.
  least?: number
  prefix?: string // of the ids in it
}

/** Where words stand that are too small to read, in their colour. */
function drawBar(text: Text): string {
  const tall = size(text.size) / 2

  return tag('rect', {
    x: num(text.x),
    y: num(text.y - tall),
    width: size(text.w),
    height: num(tall),
    rx: num(tall / 2),
    fill: colourFrom(text.color) ?? 'none',
    opacity: 0.4,
  })
}

/** What shows between two heights of a page, as one drawing of `most`. */
function drawPage(
  capture: Capture,
  { top, w, height }: { top: number; w: number; height: number },
  shown: { width: number; height: number },
  most: number,
  { letters, grids = [], least = 0, prefix = '' }: Look = {},
) {
  const paints = capture.paint.filter(paint =>
    isBetween(paint, top, top + height),
  )
  const shared = styleShared(
    paints.flatMap(paint => (paint.k === 'text' ? [styleOf(paint)] : [])),
  )
  const definitions = new Definitions(prefix)
  const budget: Budget = { left: MOST_REPEATS }
  const isBar = (text: Text) => !(text.size >= least)
  const draw = (paint: Paint, inner: string): Drawn => ({
    paint,
    markup: placed(paint, inner, definitions),
    uses: definitions.taken(),
  })
  const items = paints
    .map((paint, i): Drawn => {
      const inner =
        paint.k === 'box'
          ? drawBox(paint, definitions)
          : paint.k === 'text'
            ? isBar(paint)
              ? drawBar(paint)
              : drawText(paint, definitions, shared)
            : drawSvg(paint, `factory-${prefix}d${i}`, budget, shared)

      return draw(paint, inner)
    })
    .filter(({ markup }) => markup !== '')
  const page = (defs: string, inner: string) =>
    tag(
      'svg',
      {
        xmlns: 'http://www.w3.org/2000/svg',
        ...shown,
        viewBox: `0 ${top} ${w} ${height}`,
      },
      (defs && tag('defs', {}, defs)) +
        tag('rect', {
          y: top || undefined,
          width: w,
          height,
          fill: colourFrom(capture.bg) ?? '#fff',
        }) +
        (shared && inner ? tag('g', shared, inner) : inner),
    )
  const room = most - page(' ', ' ').length
  const { kept, left, leftOut } = asLongAsFits(items, definitions.made, room)
  let drawn = kept

  for (const [i, grid] of (letters ? grids : []).entries()) {
    const shapes = withShapes(
      kept,
      ({ paint }) => {
        if (paint.k !== 'text' || isBar(paint)) return undefined

        const inner = drawLetters(paint, definitions, shared, { letters, grid })

        return inner === '' ? undefined : draw(paint, inner)
      },
      definitions.made,
      left,
      i < grids.length - 1,
    )

    if (shapes) {
      drawn = shapes
      break
    }
  }

  const used = new Set(drawn.flatMap(({ uses }) => uses))
  const defs = [...definitions.made].filter(([id]) => used.has(id))

  return {
    svg: page(defs.map(([, each]) => each).join(''), faded(drawn)),
    kept,
    leftOut,
  }
}

/**
 * Draws one section of a captured screen as an SVG document. Everything in a
 * capture came from a page a model wrote: only shapes, numbers, colours and
 * escaped text go into the drawing. `isDrawn` has the words as the shapes of
 * their letters, the largest first where there is no room for all.
 */
export function redraw(
  capture: Capture,
  section: number,
  { isDrawn = false }: { isDrawn?: boolean } = {},
): {
  svg: string
  sections: number
  // How much did not fit, where something did not.
  leftOut?: { drawings: number; texts: number; boxes: number }
  // Something in it is turned in a way that can't be drawn.
  isRough?: true
} {
  const w = Math.max(size(capture.w), 1)
  const h = Math.max(size(capture.h), 1)
  const sections = Math.max(Math.ceil((h - LEAST_SECTION) / SECTION), 1)
  const at = Math.min(Math.max(Math.trunc(num(section)), 0), sections - 1)
  const top = at * SECTION
  const height = at === sections - 1 ? h - top : SECTION
  const { svg, kept, leftOut } = drawPage(
    capture,
    { top, w, height },
    { width: w, height },
    MOST,
    isDrawn ? { letters: capture.letters, grids: GRIDS } : {},
  )

  return {
    svg,
    sections,
    ...(leftOut && { leftOut }),
    ...(kept.some(({ paint }) => paint.isRough) && { isRough: true as const }),
  }
}

/** Whether a line of text would be cut through at a height of the page. */
const isCutAt = (paint: Paint, at: number) => {
  if (paint.k !== 'text' || paint.turn) return false

  return (
    num(paint.y) - size(paint.size) * 0.8 < at &&
    num(paint.y) + size(paint.size) * 0.25 > at
  )
}

/** What stands at the window's foot over whatever is behind it, in px. */
export const footIn = ({ h, foot = 0 }: Capture, height: number): number =>
  h > height ? foot : 0

/** A page drawn from a height of it on, and whether something did not fit. */
type Part = Partial<ReturnType<typeof drawPage>> & { svg: string }

/**
 * What a window `height` px high shows of a page from `from` on, drawn `by`
 * as large: what is held at the window's foot stands there, and no line of
 * text is cut through at an edge.
 */
function inWindow(
  capture: Capture,
  { from, height, by }: { from: number; height: number; by: number },
  most: number,
  look: Look,
): Part {
  const w = Math.max(size(capture.w), 1)
  const top = Math.max(num(from), 0)
  const foot = footIn(capture, height)
  const low = top + height - foot
  const draw = (of: Paint[], at: number, tall: number, prefix: string) =>
    drawPage(
      { ...capture, paint: of },
      { top: at, w, height: tall },
      { width: num(w * by), height: num(tall * by) },
      foot > 0 ? most / 2 : most,
      { ...look, prefix },
    )
  const page = draw(
    capture.paint.filter(
      each =>
        !(top > 0 && isCutAt(each, top)) &&
        !(low < capture.h && isCutAt(each, low)),
    ),
    top,
    height - foot,
    '',
  )

  if (foot === 0) return page

  const bar = draw(capture.paint, capture.h - foot, foot, 'foot-')
  const [width, tall] = [num(w * by), num(height * by)]

  return {
    ...((page.leftOut ?? bar.leftOut) && {
      leftOut: page.leftOut ?? bar.leftOut,
    }),
    svg: tag(
      'svg',
      {
        xmlns: 'http://www.w3.org/2000/svg',
        width,
        height: tall,
        viewBox: `0 0 ${width} ${tall}`,
      },
      page.svg +
        bar.svg.replace('<svg', `<svg y="${num((height - foot) * by)}"`),
    ),
  }
}

/** What a window `height` px high shows of a page from `from` on, as large. */
export const redrawFrom = (
  capture: Capture,
  from: number,
  height: number,
): string =>
  inWindow(capture, { from, height, by: 1 }, MOST, {
    letters: capture.letters,
    grids: GRIDS,
  }).svg

/**
 * The top of a page as a small picture `width` px wide, as much as the screen
 * it was made for shows of it.
 */
export function thumb(capture: Capture, width: number): string {
  const w = Math.max(size(capture.w), 1)
  const across = Math.max(size(width), 1)
  const height = num(w * (w > PHONE_WIDEST ? 900 / 1440 : 844 / 390))
  const by = across / w
  const unitsTo = (shown: number) => 1 / Math.max(num(1 / (by * shown)), 0.01)
  const draw = (least: number) =>
    inWindow(capture, { from: 0, height, by }, MOST_THUMB, {
      letters: capture.letters,
      grids: GRIDS.map(unitsTo),
      least: least / by,
    })

  for (const least of [LEAST_READ, LEAST_READ * 2, LEAST_READ * 4]) {
    const { svg, leftOut } = draw(least)
    if (!leftOut) return svg
  }

  return draw(Infinity).svg
}
