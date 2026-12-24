import type { Capture, Paint } from '../../types'

type Rgb = [number, number, number]
type Colour = { rgb: Rgb; alpha: number }
type Box = Extract<Paint, { k: 'box' }>
type Text = Extract<Paint, { k: 'text' }>
type Turn = NonNullable<Paint['turn']>

const WHITE: Rgb = [255, 255, 255]
const SHOWN = 40

/** `50%` of `of`, a plain number as it is, `none` as nothing. */
const amount = (part: string, of: number) =>
  part === 'none'
    ? 0
    : part.endsWith('%')
      ? (Number(part.slice(0, -1)) / 100) * of
      : Number(part)

const clamp = (value: number, most: number) =>
  Math.min(Math.max(value, 0), most)

/** A hex, `rgb()`, `rgba()` or `color(srgb …)` colour, else nothing. */
function parseColour(css: string): Colour | undefined {
  const text = css.trim().toLowerCase()
  const hex = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/.exec(text)?.[1]

  if (hex) {
    const long = hex.length < 5 ? hex.replace(/./g, '$&$&') : hex
    const [r = 0, g = 0, b = 0, a = 255] = long
      .match(/../g)!
      .map(pair => parseInt(pair, 16))

    return { rgb: [r, g, b], alpha: a / 255 }
  }

  if (text === 'transparent') return { rgb: [0, 0, 0], alpha: 0 }

  const call = /^(rgba?\(|color\(\s*srgb\s)([^()]*)\)$/.exec(text)

  if (!call) return undefined

  const parts = call[2]!.split(/[\s,/]+/).filter(part => part !== '')
  const isSrgb = call[1]!.startsWith('color')
  const [r, g, b] = parts
    .slice(0, 3)
    .map(part => clamp(isSrgb ? amount(part, 1) * 255 : amount(part, 255), 255))
  const alpha = clamp(amount(parts[3] ?? '1', 1), 1)

  if (parts.length < 3 || parts.length > 4) return undefined
  if ([r!, g!, b!, alpha].some(Number.isNaN)) return undefined

  return { rgb: [r!, g!, b!], alpha }
}

const over = ({ rgb, alpha }: Colour, under: Rgb): Rgb =>
  under.map((low, i) => rgb[i]! * alpha + low * (1 - alpha)) as Rgb

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map(value => {
    const c = value / 255

    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as Rgb

  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

const ratioOf = (text: Colour, under: Rgb) => {
  const [low, high] = [luminance(over(text, under)), luminance(under)].sort(
    (a, b) => a - b,
  )

  return (high! + 0.05) / (low! + 0.05)
}

/** The WCAG contrast of `fg` on `bg`; NaN where a colour cannot be read. */
export function contrastOf(fg: string, bg: string): number {
  const text = parseColour(fg)
  const under = parseColour(bg)

  return text && under ? ratioOf(text, over(under, WHITE)) : NaN
}

const neededFor = (sizePx: number, weight: number) =>
  sizePx >= 24 || (sizePx >= 18.66 && weight >= 700) ? 3 : 4.5

export function passesAA(
  ratio: number,
  sizePx: number,
  weight: number,
): boolean {
  return ratio >= neededFor(sizePx, weight)
}

class Unreadable extends Error {
  constructor(readonly colour: string) {
    super(colour)
  }
}

const colourOf = (css: string) => {
  const colour = parseColour(css)
  if (!colour) throw new Unreadable(css)

  return colour
}

const isOpaque = (box: Box) =>
  (box.fill !== undefined && colourOf(box.fill).alpha === 1) ||
  (box.gradient !== undefined &&
    box.gradient.stops.every(stop => colourOf(stop).alpha === 1))

type Point = { x: number; y: number }

const isWithin = (
  { x, y }: Point,
  area: { x: number; y: number; w: number; h: number },
) =>
  x >= area.x && x <= area.x + area.w && y >= area.y && y <= area.y + area.h

/** Where on the page a point of a turned thing is. */
const turned = ({ x, y }: Point, [a, b, c, d, e, f]: Turn): Point => ({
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

/** A text's `y` is its baseline: this is about the middle of its letters. */
const isUnder = (box: Exclude<Paint, Text>, text: Text) => {
  const middle = { x: text.x + text.w / 2, y: text.y - text.size * 0.3 }
  const onPage = text.turn ? turned(middle, text.turn) : middle
  const point = box.turn ? turnedBack(onPage, box.turn) : onPage

  return isWithin(point, box) && (!box.clip || isWithin(point, box.clip))
}

/**
 * The colours a text may lie on: one, or one per gradient stop, with
 * see-through paint blended down to the page. Nothing over an image or an
 * inline SVG, whose colours are not read.
 */
function backdrops(capture: Capture, at: number, text: Text) {
  const stack: Box[] = []

  for (let i = at - 1; i >= 0; i--) {
    const box = capture.paint[i]!

    if (box.k === 'text' || !isUnder(box, text)) continue
    if (box.k === 'svg' || box.isImage) return undefined

    stack.unshift(box)

    if (isOpaque(box)) break
  }

  let colours: Rgb[] = [over(colourOf(capture.bg), WHITE)]

  for (const box of stack) {
    if (box.fill !== undefined) {
      const fill = colourOf(box.fill)
      colours = colours.map(under => over(fill, under))
    }

    if (box.gradient) {
      const stops = box.gradient.stops.map(colourOf)
      const mixed = colours.flatMap(under =>
        stops.map(stop => over(stop, under)),
      )
      colours = [...new Map(mixed.map(rgb => [rgb.join(), rgb])).values()]
    }
  }

  return colours
}

/**
 * Each text of a screen that fails AA on what is beneath it, once however many
 * lines it takes. `where` says more of which picture of the screen it is.
 */
export function contrastProblems(
  screen: string,
  capture: Capture,
  where = '',
): string[] {
  const problems = new Set<string>()

  capture.paint.forEach((text, at) => {
    if (text.k !== 'text' || text.s.trim() === '') return

    const named = `screens/${screen}.html${where}: the text "${Array.from(text.whole ?? text.s).slice(0, SHOWN).join('')}"`

    try {
      const colour = colourOf(text.color)
      const under = backdrops(capture, at, text)

      if (!under) return

      const worst = Math.min(...under.map(rgb => ratioOf(colour, rgb)))

      if (!passesAA(worst, text.size, text.weight)) {
        // Cut, not rounded: 4.497 must not read as 4.50.
        const shown = (Math.floor(worst * 100) / 100).toFixed(2)
        problems.add(
          `${named} has contrast ${shown}:1 and needs ${neededFor(text.size, text.weight)}:1.`,
        )
      }
    } catch (error) {
      if (!(error instanceof Unreadable)) throw error

      problems.add(
        `${named} cannot be measured for contrast because of the colour "${error.colour}"; use a hex, rgb() or color(srgb …) colour.`,
      )
    }
  })

  return [...problems]
}
