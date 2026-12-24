export type Rgb = [number, number, number]
export type Colour = { rgb: Rgb; alpha: number }

export const WHITE: Rgb = [255, 255, 255]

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
export function parseColour(css: string): Colour | undefined {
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

export const over = ({ rgb, alpha }: Colour, under: Rgb): Rgb =>
  under.map((low, i) => rgb[i]! * alpha + low * (1 - alpha)) as Rgb

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map(value => {
    const c = value / 255

    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as Rgb

  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** The WCAG contrast of two solid colours. */
export const ratioOf = (a: Rgb, b: Rgb) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y)

  return (high! + 0.05) / (low! + 0.05)
}

/** The WCAG contrast of `fg` on `bg`; NaN where a colour cannot be read. */
export function contrastOf(fg: string, bg: string): number {
  const text = parseColour(fg)
  const under = parseColour(bg)

  if (!text || !under) return NaN

  const ground = over(under, WHITE)

  return ratioOf(over(text, ground), ground)
}

export class Unreadable extends Error {
  constructor(readonly colour: string) {
    super(colour)
  }
}

export const colourOf = (css: string): Colour => {
  const colour = parseColour(css)
  if (!colour) throw new Unreadable(css)

  return colour
}
