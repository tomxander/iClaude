import type { Token } from '../docs/tokens'
import { WHITE, over, parseColour, ratioOf } from './colour'
import type { Colour, Rgb } from './colour'
import { NAMED_COLOURS } from './colour-names'

/** Steps from one token to the next that are followed. */
const MOST_STEPS = 60

/** Past this a value only refers to itself, or is no value to be shown. */
const LONGEST = 2000

const REFERENCE =
  /var\(\s*(--[\w-]+)\s*(?:,((?:[^()]|\((?:[^()]|\([^()]*\))*\))*))?\)/

/**
 * A value with each `var()` in it as the tokens have it; undefined where one
 * leads nowhere, or back to itself.
 */
export function resolved(value: string, tokens: Token[]): string | undefined {
  let text = value

  for (let steps = 0; steps < MOST_STEPS; steps++) {
    const found = REFERENCE.exec(text)

    if (!found) return /\bvar\(/.test(text) ? undefined : text

    const [all, name, fallback] = found
    // Of two by one name the last holds, as in a browser.
    const its =
      tokens.findLast(token => token.name === name)?.value ?? fallback?.trim()

    if (its === undefined || text.length + its.length > LONGEST) {
      return undefined
    }

    text =
      text.slice(0, found.index) + its + text.slice(found.index + all.length)
  }

  return undefined
}

/** `50%` of `whole`, a plain number as it is; NaN for all else. */
const amount = (part: string, whole: number) =>
  part === 'none'
    ? 0
    : part.endsWith('%')
      ? (Number(part.slice(0, -1)) / 100) * whole
      : Number(part)

const TURN: Record<string, number> = { deg: 1, turn: 360, rad: 180 / Math.PI, grad: 0.9 }

/** A hue in degrees; one that is left out is at nought. */
function degrees(part: string): number {
  const [, number, unit = 'deg'] =
    /^([-+\d.e]+)(deg|turn|rad|grad)?$/.exec(part) ?? []

  return part === 'none' ? 0 : Number(number) * TURN[unit]!
}

/** A share of light, 0 to 1, as a screen is told of it, 0 to 255. */
const encoded = (light: number) => {
  const c = Math.min(Math.max(light, 0), 1)

  return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
}

function fromOklab(l: number, a: number, b: number): Rgb {
  const long = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const middle = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const short = (l - 0.0894841775 * a - 1.291485548 * b) ** 3

  return [
    encoded(4.0767416621 * long - 3.3077115913 * middle + 0.2309699292 * short),
    encoded(-1.2684380046 * long + 2.6097574011 * middle - 0.3413193965 * short),
    encoded(-0.0041960863 * long - 0.7034186147 * middle + 1.707614701 * short),
  ]
}

function fromHsl(hue: number, saturation: number, light: number): Rgb {
  const s = Math.min(Math.max(saturation, 0), 1)
  const l = Math.min(Math.max(light, 0), 1)

  return [0, 8, 4].map(n => {
    const k = (((n + hue / 30) % 12) + 12) % 12

    return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))
  }) as Rgb
}

const MIXED = /^(hsla?|oklch|oklab)\(([^()]*)\)$/

/** A colour as a person writes one, else nothing. */
export function colourFor(value: string): Colour | undefined {
  const text = value.trim().toLowerCase()
  const hex = NAMED_COLOURS.get(text)
  const plain = parseColour(hex ? `#${hex}` : text)

  if (plain) return plain

  const call = MIXED.exec(text)

  if (!call) return undefined

  const parts = call[2]!.split(/[\s,/]+/).filter(part => part !== '')
  const [first = '', second = '', third = '', last = '1'] = parts

  if (parts.length < 3 || parts.length > 4) return undefined

  const alpha = Math.min(Math.max(amount(last, 1), 0), 1)
  let rgb: Rgb

  switch (call[1]) {
    case 'oklab':
      rgb = fromOklab(amount(first, 1), amount(second, 0.4), amount(third, 0.4))
      break
    case 'oklch': {
      const chroma = amount(second, 0.4)
      const hue = (degrees(third) * Math.PI) / 180

      rgb = fromOklab(
        amount(first, 1),
        chroma * Math.cos(hue),
        chroma * Math.sin(hue),
      )
      break
    }
    default:
      rgb = fromHsl(degrees(first), amount(second, 1), amount(third, 1))
  }

  return [...rgb, alpha].some(Number.isNaN) ? undefined : { rgb, alpha }
}

export const hexOf = (rgb: Rgb): string =>
  `#${rgb.map(each => Math.round(each).toString(16).padStart(2, '0')).join('')}`

/** A `--color-*` as it is seen, with its contrast where that is known. */
export type ColourToken = {
  token: Token
  name: string // without its prefix
  solid?: Rgb // on what it is seen on; none where it can't be worked out
  ground?: Rgb // what it is measured on
  on?: string // the name of that
  ratio?: number
  isText: boolean
  fails: boolean // it is for text, and under 4.5
}

const PREFIX = '--color-'

/** The contrast that text of any size needs. */
export const ENOUGH = 4.5

/** Names that say a colour is what text on the background is written in. */
const FOR_TEXT =
  /^(ink|text|muted|fg|foreground|copy|body|heading|title|caption|label|link|placeholder)(-|$)/

const FOR_ELSEWHERE = /-(inverse|inverted|on|bg|line|border)(-|$)/

/** What `on-accent-muted` is on: `accent`, of the colours there are. */
function partnerOf(name: string, names: string[]): string | undefined {
  const words = name.split('-').slice(1)

  for (let length = words.length; length > 0; length--) {
    const partner = words.slice(0, length).join('-')

    if (names.includes(partner)) return partner
  }

  return undefined
}

/** A ratio cut, not rounded: 4.496 is not to be read as enough. */
export const ratioText = (ratio: number): string =>
  `${(Math.floor(ratio * 100 + 1e-6) / 100).toFixed(2)}:1`

/** Every colour of the design, measured on what its name says it is on. */
export function coloursIn(tokens: Token[]): ColourToken[] {
  const own = tokens.filter(({ group }) => group === 'color')
  const seen = new Map<string, Colour>()

  for (const { name, value } of own) {
    const colour = colourFor(resolved(value, tokens) ?? '')

    if (colour) seen.set(name.slice(PREFIX.length), colour)
    else seen.delete(name.slice(PREFIX.length))
  }

  const bg = seen.get('bg')
  const page = bg && over(bg, WHITE)
  const names = [...seen.keys()]

  return own.map(token => {
    const name = token.name.slice(PREFIX.length)
    const colour = seen.get(name)
    const isOn = name.startsWith('on-')
    const on = isOn ? partnerOf(name, names) : name === 'bg' ? undefined : 'bg'
    const under = on === undefined ? undefined : seen.get(on)
    const ground = under && over(under, page ?? WHITE)
    const solid = colour && over(colour, ground ?? page ?? WHITE)
    const ratio = solid && ground && ratioOf(solid, ground)
    const isText = isOn || (FOR_TEXT.test(name) && !FOR_ELSEWHERE.test(name))

    return {
      token,
      name,
      solid,
      ground,
      on: ground && on,
      ratio,
      isText,
      fails: isText && ratio !== undefined && ratio < ENOUGH,
    }
  })
}

/** Pixels to a `rem`, which the mockups leave as browsers have it. */
const REM = 16

const LENGTH = /^(-?(?:\d+\.?\d*|\.\d+))(px|rem)$/i

const pixels = (part: string): number | undefined => {
  const [, number, unit] = LENGTH.exec(part) ?? []

  if (number === undefined) return /^-?0+(\.0+)?$/.test(part) ? 0 : undefined

  return Number(number) * (unit!.toLowerCase() === 'rem' ? REM : 1)
}

/** One length in px, or undefined for whatever else a value may be. */
export const lengthIn = (value: string, tokens: Token[]): number | undefined =>
  pixels((resolved(value, tokens) ?? '').trim())

/** A number with its unit, a word before a bracket, or a sign. */
const PART = /\s*(?:(\d+\.?\d*|\.\d+)([a-z]+|%)?|(calc|min|max|clamp)?(\()|([-+*/),]))/iy

/**
 * How long a value is on a window of a size, in px, also where it is worked
 * out from that: `clamp(1rem, 4vw, 2rem)`. Undefined where it can't be said.
 */
export function lengthAt(
  value: string,
  tokens: Token[],
  {
    across,
    down,
    whole = NaN,
  }: { across: number; down: number; whole?: number | undefined },
): number | undefined {
  const text = (resolved(value, tokens) ?? '').trim()
  const units: Record<string, number> = {
    ...{ px: 1, rem: REM, em: REM, '%': whole / 100 },
    // On a screen as print has them.
    ...{ in: 96, cm: 96 / 2.54, mm: 96 / 25.4, q: 96 / 101.6, pt: 4 / 3, pc: 16 },
    // Of the letters, about: a browser has them from the font.
    ...{ ch: REM / 2, ex: REM / 2, cap: REM * 0.7, ic: REM, lh: REM * 1.5 },
  }
  const sides: Record<string, number> = {
    ...{ w: across / 100, h: down / 100, i: across / 100, b: down / 100 },
    min: Math.min(across, down) / 100,
    max: Math.max(across, down) / 100,
  }
  const unitOf = (unit: string): number => {
    const side = /^(?:[sld]?v|cq)(w|h|i|b|min|max)$/.exec(unit)?.[1]

    return side === undefined
      ? (units[unit.replace(/^r(?=ch|ex|cap|ic|lh)/, '')] ?? NaN)
      : sides[side]!
  }
  const parts: RegExpExecArray[] = []

  PART.lastIndex = 0
  while (PART.lastIndex < text.length) {
    const part = PART.exec(text)

    if (!part) return undefined
    parts.push(part)
  }

  let at = 0
  const signIs = (signs: string) => {
    const sign = parts[at]?.[5]

    if (sign === undefined || !signs.includes(sign)) return undefined
    at++

    return sign
  }
  const one = (): number => {
    if (signIs('-')) return -one()

    const [, number, unit, name = 'calc', bracket] = parts[at++] ?? []

    if (number !== undefined) {
      return Number(number) * (unit ? unitOf(unit.toLowerCase()) : 1)
    }
    if (bracket === undefined) return NaN

    const all = [sum()]

    while (signIs(',')) all.push(sum())
    if (!signIs(')')) return NaN

    switch (name.toLowerCase()) {
      case 'min':
        return Math.min(...all)
      case 'max':
        return Math.max(...all)
      case 'clamp':
        return all.length === 3
          ? Math.max(all[0]!, Math.min(all[1]!, all[2]!))
          : NaN
      default:
        return all.length === 1 ? all[0]! : NaN
    }
  }
  const product = (): number => {
    let its = one()

    for (let sign = signIs('*/'); sign; sign = signIs('*/')) {
      its = sign === '*' ? its * one() : its / one()
    }

    return its
  }
  const sum = (): number => {
    let its = product()

    for (let sign = signIs('+-'); sign; sign = signIs('+-')) {
      its = sign === '+' ? its + product() : its - product()
    }

    return its
  }
  const length = sum()

  return at === parts.length && Number.isFinite(length) ? length : undefined
}

export type Shade = {
  x: number
  y: number
  blur: number
  spread: number
  colour: Colour
}

/**
 * The layers of a `box-shadow`, the first on top; none for `none`, and
 * undefined where one of them can't be drawn, as one inside the box.
 */
export function shadowIn(value: string, tokens: Token[]): Shade[] | undefined {
  const text = resolved(value, tokens)?.trim()

  if (text === undefined) return undefined
  if (/^none$/i.test(text)) return []

  const layers: Shade[] = []

  for (const layer of text.split(/,(?![^()]*\))/)) {
    const parts = layer.trim().match(/[^\s()]+(?:\([^()]*\))?/g) ?? []
    const lengths = parts.map(pixels)
    const sizes = lengths.filter(each => each !== undefined)
    const [name, ...others] = parts.filter((_, at) => lengths[at] === undefined)
    const colour = colourFor(name ?? '#000')
    const [x, y, blur = 0, spread = 0] = sizes

    if (!colour || others.length > 0) return undefined
    if (x === undefined || y === undefined || sizes.length > 4) return undefined

    layers.push({ x, y, blur: Math.max(blur, 0), spread, colour })
  }

  return layers
}
