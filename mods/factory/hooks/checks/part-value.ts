import type { Piece, PieceStyle, Setting } from '../../types'
import { CORNERS, SIDES } from '../docs/markup'
import type { Token } from '../docs/tokens'
import { oneLine } from '../guide/unseen'
import {
  colourFor,
  coloursIn,
  hexOf,
  lengthAt,
  lengthIn,
  resolved,
} from './token-colour'
import { amountIn, broughtTo, isSame, lined, typable } from './token-sum'
import type { Amount, Window } from './token-sum'
import { whyNot } from './token-value'

/** The most of a wrong value that is said back. */
const MOST_SAID = 40

/** Pixels to a `rem`, which the mockups leave as browsers have it. */
const REM = 16

const isLength = (value: string) =>
  /^(?:[+]?(?:\d*\.)?\d+(?:px|r?em|r?ch|r?ex|r?lh|%|[sld]?v(?:w|h|i|b|min|max)|cq(?:w|h|i|b|min|max)|pt|pc|in|cm|mm|q)|0|(?:calc|min|max|clamp)\(.+\))$/i.test(
    value,
  )

/** Text tokens that are a length and yet no size of letters. */
const NO_SIZE =
  /-(?:track|tracking|spacing|letter|letters|kerning|leading|lh|height|weight)(?:-|$)/
const LEADING = /-(?:leading|lh|height|line)(?:-|$)/
const WEIGHT = /-weight(?:-|$)/

/** A kind of setting: what it may be given, and how that is said. */
type Takes = {
  group: string // of the tokens
  what: string
  like: string
  units: string[] // beside px, rem and em
  least?: number // px; anything without
  most?: number
}

const SIZE_LIKE = 'Type one like 14 or 1.5rem.'

const KINDS = {
  colour: {
    group: 'color',
    what: 'a colour',
    like: 'Type one like #2a1f1a, rgb(42 31 26) or tomato.',
    units: [],
  },
  size: {
    group: 'text',
    what: 'a text size',
    like: SIZE_LIKE,
    units: [],
    least: 1,
    most: 1000,
  },
  weight: {
    group: 'text',
    what: 'a weight',
    like: 'Type one from 100 to 900.',
    units: [],
    least: 100,
    most: 900,
  },
  leading: {
    group: 'text',
    what: 'a line height',
    like: 'Type one like 24 or 1.5.',
    units: ['%'],
    least: 1,
    most: 1000,
  },
  space: {
    group: 'space',
    what: 'a space',
    like: SIZE_LIKE,
    units: [],
    least: 0,
  },
  // It may be less than nothing, which draws two parts together.
  around: { group: 'space', what: 'a space', like: SIZE_LIKE, units: [] },
  corner: {
    group: 'radius',
    what: 'a corner',
    like: 'Type one like 14, 1.5rem or 50%.',
    units: ['%'],
    least: 0,
  },
} satisfies Record<string, Takes>

export type Kind = keyof typeof KINDS

/** The kind of each setting that takes a value. */
export const KIND_OF = {
  fill: 'colour',
  ink: 'colour',
  size: 'size',
  weight: 'weight',
  leading: 'leading',
  padding: 'space',
  margin: 'around',
  gap: 'space',
  radius: 'corner',
} as const satisfies Partial<Record<keyof PieceStyle, Kind>>

type Valued = keyof typeof KIND_OF

/** No screen has anything as large, and a round corner is often 9999px. */
const MOST = 9999

/** The least and the most of a kind, in px or as a weight. */
export const limitsOf = (kind: Kind): [least: number, most: number] => {
  const { least = -MOST, most = MOST }: Takes = KINDS[kind]

  return [least, most]
}

/** The tokens a setting may be given, for the panel to offer no others. */
export const tokensFor = (kind: Kind, tokens: Token[]): Token[] =>
  tokens.filter(({ name, group, value }) => {
    if (group !== KINDS[kind].group) return false
    if (kind === 'colour') return true

    const text = (resolved(value, tokens) ?? '').trim()

    switch (kind) {
      case 'weight':
        return WEIGHT.test(name) && isWeight(Number(text))
      case 'leading':
        return (
          LEADING.test(name) &&
          (isLength(text) || (/^[\d.]+$/.test(text) && Number(text) > 0))
        )
      case 'size':
        return !NO_SIZE.test(name) && isLength(text)
      default:
        return isLength(text)
    }
  })

const isWeight = (value: number) =>
  Number.isInteger(value) && value >= 100 && value <= 900

/** A number and its unit, and nothing beside them. A comma is a point here. */
const NUMBER =
  /^([-+]?(?:\d{1,5}(?:[.,]\d{1,5})?|[.,]\d{1,5}))\s*(px|rem|em|%)?$/i

function numberIn(text: string): { amount: number; unit: string } | undefined {
  const [, amount, unit = ''] = NUMBER.exec(text.trim()) ?? []

  return amount === undefined
    ? undefined
    : {
        // Never a -0.
        amount: Number(amount.replace(',', '.')) || 0,
        unit: unit.toLowerCase(),
      }
}

/** Under this, a line height without a unit is so many times the text size. */
const MOST_TIMES = 4

type Read = { value: string } | { refused: string }

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

const near = (one: number, other: number) => Math.abs(one - other) < 0.005

/** The token whose value this is, the first of several. */
const tokenOf = (kind: Kind, tokens: Token[], isIt: (token: Token) => boolean) =>
  tokensFor(kind, tokens).find(isIt)?.name

/** A length of a token by its name, as the last of two by one name has it. */
const lengthOf = ({ name }: Token, tokens: Token[]) =>
  lengthIn(`var(${name})`, tokens)

const bareOf = ({ name }: Token, tokens: Token[]) => {
  const text = resolved(`var(${name})`, tokens)?.trim() ?? ''

  return /^(?:\d*\.)?\d+$/.test(text) ? Number(text) : undefined
}

function colourRead(text: string, tokens: Token[], isText: boolean): Read {
  const colour = colourFor(text)

  if (!colour) {
    return {
      refused: colourFor(`#${text}`)
        ? `Did you mean #${text}?`
        : `“${oneLine(text, MOST_SAID)}” is not a colour. ${KINDS.colour.like}`,
    }
  }

  const rgb = colour.rgb.map(each => Math.min(Math.max(each, 0), 255))
  const hex = hexOf(rgb as typeof colour.rgb)

  if (colour.alpha < 1) {
    const alpha = Math.round(colour.alpha * 255)

    return { value: `${hex}${alpha.toString(16).padStart(2, '0')}` }
  }

  const same = coloursIn(tokens).filter(({ token }) => {
    const its = colourFor(resolved(token.value, tokens) ?? '')

    return its?.alpha === 1 && hexOf(its.rgb) === hex
  })

  // Of two names for one colour, the one that is meant for this.
  return {
    value: (same.find(each => each.isText === isText) ?? same[0])?.token.name ?? hex,
  }
}

/**
 * What a setting is given, read: a token by its name, or a number with its
 * unit, or a colour as a hex. One that a token has is that token, for it to
 * follow a change of it. Nothing of what was typed is in it but a number.
 */
export function valueFor(
  kind: Kind,
  typed: string | number,
  tokens: Token[],
  isText = false, // of a colour
): Read {
  const text = String(typed).trim()
  const { what, like, units }: Takes = KINDS[kind]
  const no = `“${oneLine(text, MOST_SAID)}” is not ${what}. ${like}`

  if (text === '') return { refused: 'Type a value first.' }
  if (text.startsWith('--')) {
    if (!tokens.some(token => token.name === text)) {
      return {
        refused: `There is no ${oneLine(text, MOST_SAID)} in the design.`,
      }
    }

    return tokensFor(kind, tokens).some(token => token.name === text)
      ? { value: text }
      : { refused: `${text} is not ${what}.` }
  }
  if (kind === 'colour') return colourRead(text, tokens, isText)

  const number = numberIn(text)

  if (!number) return { refused: no }

  const { amount, unit } = number

  if (kind === 'weight') {
    if (unit !== '' || !isWeight(amount)) {
      return { refused: 'A weight is a whole number from 100 to 900.' }
    }

    return {
      value:
        tokenOf(kind, tokens, token => bareOf(token, tokens) === amount) ??
        String(amount),
    }
  }
  if (unit === '%' && !units.includes(unit)) return { refused: no }

  const isTimes =
    kind === 'leading' && unit === '' && amount > 0 && amount < MOST_TIMES
  const px =
    unit === 'rem' ? amount * REM : /^(?:px)?$/.test(unit) ? amount : undefined
  const [least, most] = limitsOf(kind)

  if (isTimes) {
    return {
      value:
        tokenOf(kind, tokens, token => near(bareOf(token, tokens) ?? 0, amount)) ??
        String(amount),
    }
  }
  // Of a share it is not known how much it comes to, but that it is some.
  const isUnder =
    px === undefined
      ? least >= 0 && (amount < 0 || (least > 0 && amount === 0))
      : px < least

  if (isUnder) {
    return { refused: `${capital(what)} can’t be less than ${least}.` }
  }
  if (
    (px ?? amount) > most ||
    (kind === 'corner' && unit === '%' && amount > 100)
  ) {
    return { refused: `“${oneLine(text, MOST_SAID)}” is too large for ${what}.` }
  }
  if ((px ?? amount) < -most) {
    return { refused: `“${oneLine(text, MOST_SAID)}” is too small for ${what}.` }
  }

  return {
    value:
      (px === undefined
        ? undefined
        : tokenOf(kind, tokens, token => near(lengthOf(token, tokens) ?? NaN, px))) ??
      (amount === 0 ? '0' : `${amount}${unit || 'px'}`),
  }
}

/** A style with every value in it read, or why one can't be given. */
export function styleFor(
  style: PieceStyle,
  tokens: Token[],
): { style: PieceStyle } | { refused: string } {
  const all: PieceStyle = { ...style }

  for (const look of Object.keys(KIND_OF) as Valued[]) {
    const wanted = style[look]

    if (wanted == null) continue

    const isWhole = typeof wanted !== 'object'
    const edges: string[] = look === 'radius' ? CORNERS : SIDES
    const read: Record<string, Setting> = {}

    for (const [edge, value] of Object.entries(isWhole ? { all: wanted } : wanted) as [
      string,
      number | Setting | undefined,
    ][]) {
      if (value === undefined) continue
      if (!isWhole && !edges.includes(edge)) {
        return { refused: `A part has no such side.` }
      }
      if (value === null) {
        read[edge] = null
        continue
      }

      const its = valueFor(KIND_OF[look], value, tokens, look === 'ink')

      if ('refused' in its) return its
      read[edge] = its.value
    }

    Object.assign(all, { [look]: isWhole ? read.all : read })
  }

  if (
    style.align != null &&
    !['left', 'center', 'right'].includes(style.align)
  ) {
    return { refused: 'Text is aligned left, center or right.' }
  }

  return { style: all }
}

/** What a value comes to in px, on a part of this size of text and this width. */
function pixelsOf(
  value: string,
  tokens: Token[],
  { size, w }: Pick<Piece, 'size' | 'w'>,
  isCorner: boolean,
): number | undefined {
  const text = value.startsWith('--') ? resolved(`var(${value})`, tokens) : value
  const { amount, unit } = numberIn(text ?? '') ?? {}

  if (amount === undefined) return undefined

  switch (unit) {
    case 'px':
      return amount
    case 'rem':
      return amount * REM
    case 'em':
      return size && amount * size
    case '%':
      return isCorner ? (amount / 100) * w : size && (amount / 100) * size
    default:
      // A line height that is so many times the size of the text.
      return amount === 0 ? 0 : size && amount * size
  }
}

/**
 * What a part looks like with a style it was given, for the panel to say so
 * before a browser does; undefined where only that can tell.
 */
export function lookWith(
  piece: Piece,
  asked: PieceStyle,
  tokens: Token[],
): Partial<Piece> | undefined {
  const read = styleFor(asked, tokens)

  if ('refused' in read) return undefined

  const { style } = read
  const shown: Partial<Piece> = {}

  for (const look of Object.keys(KIND_OF) as Valued[]) {
    const value = style[look]

    if (value === undefined) continue
    if (value === null) return undefined
    if (look === 'fill' || look === 'ink') {
      const text = String(value)
      const colour = colourFor(
        (text.startsWith('--') ? resolved(`var(${text})`, tokens) : text) ?? '',
      )

      if (!colour) return undefined
      shown[look] = text.startsWith('#') ? text : hexOf(colour.rgb)
      continue
    }
    if (look === 'weight') {
      const text = String(value)
      const weight = Number(
        text.startsWith('--') ? resolved(`var(${text})`, tokens) : text,
      )

      if (!isWeight(weight)) return undefined
      shown.weight = weight
      continue
    }

    // What is an `em` of a size is one of that around the part.
    const on = look === 'size' ? { w: piece.w } : { ...piece, ...shown }
    const edges: string[] = look === 'radius' ? CORNERS : SIDES
    const now =
      look === 'radius'
        ? piece.corners
        : look === 'padding' || look === 'margin'
          ? piece[look]
          : undefined
    const all = edges.map((edge, at) => {
      const its =
        typeof value === 'object'
          ? (value as Record<string, Setting | undefined>)[edge]
          : String(value)

      return its === undefined
        ? now?.[at]
        : its === null
          ? undefined
          : pixelsOf(its, tokens, on, look === 'radius')
    })

    if (all.some(each => each === undefined)) return undefined

    const four = all as [number, number, number, number]

    if (look === 'padding' || look === 'margin') shown[look] = four
    else if (look === 'radius') {
      shown.radius = four[0]
      shown.corners = four
    } else shown[look] = four[0]
    // Mostly it is so many times the size; the next picture tells.
    if (look === 'size' && piece.leading !== undefined && piece.size) {
      shown.leading = (piece.leading * four[0]) / piece.size
    }
  }
  if (style.align != null) shown.align = style.align

  return shown
}

/** With no more digits than a rem takes that is a whole number of px. */
const tidy = (amount: number) => Number(amount.toFixed(5))

/**
 * What was typed for a token in the unit the token has: a number alone is in
 * px, and in a file of rem it is written as rem. Whatever else a token holds,
 * a `clamp()` or a colour, is as it was typed.
 */
export function tokenText(token: Token, typed: string, tokens: Token[]): string {
  const text = typed.trim()
  const present = lengthIn(token.value, tokens)
  const number = numberIn(text)

  if (!number) return text
  if (present === undefined) {
    // Beside a `clamp()` a number alone is a length as anywhere else.
    return number.unit === '' && isLong(token) ? `${tidy(number.amount)}px` : text
  }
  if (number.unit !== '' && !/^(?:px|rem)$/.test(number.unit)) return text

  const now = resolved(token.value, tokens)!.trim()
  const px = number.unit === 'rem' ? number.amount * REM : number.amount

  if (near(px, present)) return token.value

  // Of a 0 it is not known whether it is a length at all.
  if (/^[-+]?[\d.]+$/.test(now) && whyNot(token, text, tokens) === undefined) {
    return text
  }

  return /rem$/i.test(now) ? `${tidy(px / REM)}rem` : `${tidy(px)}px`
}

/** Whether a token is a length by its name, whatever it holds. */
const isLong = ({ name, group }: Token) =>
  group === 'space' ||
  group === 'radius' ||
  (group === 'text' && !NO_SIZE.test(name) && !LEADING.test(name))

/** The kind of setting a token is for; undefined for what has no least. */
const kindOf = ({ name, group }: Token): Kind | undefined =>
  group === 'space'
    ? 'space'
    : group === 'radius'
      ? 'corner'
      : group !== 'text'
        ? undefined
        : WEIGHT.test(name)
          ? 'weight'
          : LEADING.test(name)
            ? 'leading'
            : NO_SIZE.test(name)
              ? undefined
              : 'size'

/** Why a token can't be as little as that; one that is already may be. */
function whyUnder(token: Token, typed: string, tokens: Token[]): string | undefined {
  const kind = kindOf(token)
  const number = numberIn(typed)

  if (kind === undefined || !number) return undefined

  const { amount, unit } = number

  if (kind === 'weight') {
    return unit === '' && !isWeight(amount)
      ? 'A weight is a whole number from 100 to 900.'
      : undefined
  }

  const [least] = limitsOf(kind)
  // A line height without a unit is so many times the size of the text.
  const isTimes = kind === 'leading' && unit === ''
  const px = unit === 'rem' ? amount * REM : amount
  const isUnder = isTimes || !/^(?:px|rem)?$/.test(unit)
    ? amount < 0 || (least > 0 && amount === 0)
    : px < least
  const now = lengthIn(token.value, tokens)

  return isUnder && (now === undefined || now >= least - 0.05)
    ? `${capital(KINDS[kind].what)} can’t be less than ${isTimes ? 0.1 : least}.`
    : undefined
}

/** Under this a line's height in per cent is none that anyone means. */
const LEAST_LINE = 50

/**
 * A number typed alone for what is a share, with the unit it was most likely
 * meant in: `1.5` beside `150%` is so many times the text, `20` beside `1.2em`
 * is in px, and so is `24` beside a line height of `1.5`.
 */
function meantBy(
  token: Token,
  typed: string,
  tokens: Token[],
  at: Window,
): string {
  const number = numberIn(typed)
  const now = amountIn(token, tokens, at)

  if (!number || number.unit !== '' || number.amount === 0) return typed
  if (now?.is !== 'share') return typed

  const { amount } = number
  const kind = kindOf(token)
  const px = `${amount}px`

  if (kind === 'leading') {
    if (now.unit !== '%') return amount >= MOST_TIMES ? px : typed

    return amount > 0 && amount < MOST_TIMES
      ? `${tidy(amount * 100)}%`
      : amount < LEAST_LINE
        ? px
        : typed
  }
  if (now.unit === '' || now.unit === '%') return typed
  // Letters are never so far apart as their own size.
  if (TRACKING.test(token.name)) return Math.abs(amount) >= 1 ? px : typed

  const one = lengthAt(`1${now.unit}`, tokens, at)
  const far = (times: number) => Math.abs(Math.log(Math.abs(times)))

  return one !== undefined &&
    now.amount !== 0 &&
    far(amount / (now.amount * one)) < far(amount / now.amount)
    ? px
    : typed
}

/** What was typed as a number for a value that is worked out, or is a share. */
function amountTyped(
  token: Token,
  typed: string,
  tokens: Token[],
  at: Window,
): number | undefined {
  const number = numberIn(typed)
  const now = amountIn(token, tokens, at)
  const present = resolved(token.value, tokens)?.trim() ?? ''

  // A length or a number by itself is written as such.
  if (
    !number ||
    !now ||
    lengthIn(present, tokens) !== undefined ||
    /^[-+]?(?:\d*\.)?\d+$/.test(present)
  ) {
    return undefined
  }

  const { amount, unit } = number

  if (now.is === 'share') {
    return unit === '' || unit === now.unit.toLowerCase() ? amount : undefined
  }

  return unit === 'rem'
    ? amount * REM
    : /^(?:px)?$/.test(unit)
      ? amount
      : undefined
}

/**
 * What was typed for a token as it is written, or why it can't be. With the
 * window that is on show, a number is what one that is worked out comes to
 * there, and all of it goes along.
 */
export function tokenFor(
  { value: own, ...its }: Token,
  asked: string,
  all: Token[],
  at?: Window,
): Read {
  // As it is now it may stand in several lines, or with a comment.
  if (asked === own) return { value: own }

  const tokens = lined(all)
  const token: Token = { ...its, value: typable(own) }
  const typed = at ? meantBy(token, asked, tokens, at) : asked
  const amount = at && amountTyped(token, typed, tokens, at)

  if (at && amount !== undefined) {
    const [least, most] = amountLimits(token, tokens, at)
    const what = KINDS[kindOf(token) ?? 'around'].what

    if (amount < least) {
      return { refused: `${capital(what)} can’t be less than ${least}.` }
    }
    if (amount > most) {
      return {
        refused: `“${oneLine(asked.trim(), MOST_SAID)}” is too large for ${what}.`,
      }
    }

    const value = broughtTo(token, amount, tokens, at)

    if (value === token.value) return { value: own }
    // The number alone would make an end of all else that it is made of.
    if (value === undefined) {
      return {
        refused: 'One number can’t say all of this. Type the whole value.',
      }
    }

    const why = whyNot(token, value, tokens)

    return why === undefined ? { value } : { refused: why }
  }

  const value = tokenText(token, typed, tokens)
  const why =
    whyUnder(token, typed, tokens) ??
    // Said of what was typed, and not of what it would be written as.
    whyNot(token, value, tokens)?.replaceAll(
      `“${value}”`,
      `“${oneLine(asked.trim(), MOST_SAID)}”`,
    )

  return why === undefined
    ? { value: value === token.value ? own : value }
    : { refused: why }
}

const TRACKING = /-(?:track|tracking|spacing|letter|letters|kerning)(?:-|$)/

/** Under its least by more than what is lost as numbers are rounded. */
const isUnderBy = (now: Amount, least: number) =>
  now.amount < least - (now.is === 'length' ? 0.05 : least * 0.05)

/** How little and how much one that is worked out can be. */
function amountLimits(
  token: Token,
  tokens: Token[],
  at: Window,
): [least: number, most: number] {
  const now = amountIn(token, tokens, at)
  const { name, group } = token
  const unit = now?.is === 'share' ? now.unit : undefined
  const least = WEIGHT.test(name)
    ? 100
    : group === 'text'
      ? unit !== undefined && unit !== '%'
        ? 0.1
        : 1
      : 0

  return [
    // One that is less already is so on purpose.
    TRACKING.test(name) || (now && isUnderBy(now, least)) ? -MOST : least,
    WEIGHT.test(name) ? 900 : group === 'radius' && unit === '%' ? 100 : MOST,
  ]
}

/** How far a press goes with one that is worked out, or is a share. */
function strideOf({ name, group }: Token, unit: string | undefined): number {
  if (WEIGHT.test(name)) return 100
  if (unit === undefined || unit === '%') return 1
  // As many letters or lines: a tenth of one can't be seen.
  if (group !== 'text' && /^r?(?:ch|ic|lh)$/i.test(unit)) return 1

  return TRACKING.test(name) ? 0.01 : 0.1
}

/**
 * A token's value after a press of plus or minus: a length by 1 px, a weight
 * by 100, any other number by a tenth. Undefined for what has no steps. With
 * the window on show it has them too where it is worked out from that. `first`
 * is what it was before the presses that this one goes on from: each step is
 * worked out from that, and one that comes back to it is just that again.
 */
export function tokenStep(
  { value: own, ...its }: Token,
  by: number,
  all: Token[],
  at?: Window,
  first = own,
): string | undefined {
  if (!['text', 'space', 'radius'].includes(its.group)) return undefined

  const tokens = lined(all)
  const token: Token = { ...its, value: typable(own) }
  const from: Token = { ...its, value: typable(first) }
  const next = nextOf(token, by, tokens, at, from)

  if (next === undefined) return undefined
  if (next === token.value) return own
  if (!at) return next

  const [one, other] = [from, { ...its, value: next }].map(each =>
    amountIn(each, tokens, at),
  )

  return one &&
    one.is === other?.is &&
    isSame(one.amount, other.amount, one.is === 'length')
    ? from.value
    : next
}

function nextOf(
  token: Token,
  by: number,
  tokens: Token[],
  at: Window | undefined,
  first: Token,
): string | undefined {
  const { name, group, value } = token
  const px = lengthIn(value, tokens)

  if (px !== undefined) {
    const isTracking = TRACKING.test(name)
    const its = group === 'text' ? 1 : 0
    // One that is less already is so on purpose.
    const least = isTracking || px < its - 0.05 ? -MOST : its
    const next = Math.min(Math.max(px + by, least), MOST)

    return tokenText(token, `${tidy(next)}px`, tokens)
  }

  const text = resolved(value, tokens)?.trim() ?? ''

  if (!/^(?:\d*\.)?\d+$/.test(text)) {
    const now = at && amountIn(token, tokens, at)

    if (!at || !now) return undefined

    const [least, most] = amountLimits(token, tokens, at)
    const stride = strideOf(token, now.is === 'share' ? now.unit : undefined)
    const to = tidy(Math.min(Math.max(now.amount + by * stride, least), most))

    return isSame(now.amount, to, now.is === 'length')
      ? value
      : (broughtTo(first, to, tokens, at) ?? broughtTo(token, to, tokens, at))
  }

  return WEIGHT.test(name)
    ? String(Math.min(Math.max(Number(text) + by * 100, 100), 900))
    : String(tidy(Math.max(Number(text) + by / 10, 0.1)))
}
