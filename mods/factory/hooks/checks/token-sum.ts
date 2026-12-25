import { inOneLine } from '../docs/tokens'
import type { Token } from '../docs/tokens'
import { lengthAt, lengthIn, resolved } from './token-colour'

/** The window that a value is seen in. */
export type Window = { across: number; down: number }

/** Of what is no length of its own: a number, with the unit it stays in. */
const SHARE =
  /^([-+]?(?:\d*\.)?\d+)(%|em|r?ch|r?ex|r?cap|r?ic|r?lh)$/i

const UNIT =
  'px|rem|em|r?ex|r?ch|r?cap|r?ic|r?lh|%|[sld]?v(?:w|h|i|b|min|max)|cq(?:w|h|i|b|min|max)|pt|pc|in|cm|mm|q'

/** `var()`, with what stands in for it where there is none. */
const NAMED = String.raw`var\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)`

/** What a sum is made of that has a length: so often a name, a name, a number. */
const TERM = new RegExp(
  String.raw`calc\(\s*(${NAMED})\s*\*\s*((?:\d*\.)?\d+)\s*\)|(${NAMED})|(?<![\w#.])((?:\d*\.)?\d+)(${UNIT})(?![\w%])`,
  'gi',
)

const HAS_UNIT = new RegExp(String.raw`\d(?:${UNIT})(?![\w%])`, 'i')

/** Two that are nearer than this are read as one. */
const NEAR = 0.05

/** Two sizes of a length, or of a share, that are the same for a person. */
export const isSame = (one: number, other: number, isLength: boolean) =>
  Math.abs(one - other) < (isLength ? 0.005 : 0.0005)

/** With so many digits that no proportion is lost over many small steps. */
const tidy = (amount: number) => Number(amount.toFixed(5))

/** What stands beside each other in one value: `8px 16px` is two. */
export function partsOf(value: string): string[] {
  const parts = ['']
  let depth = 0

  for (const char of value) {
    if (char === '(') depth++
    if (char === ')') depth--
    if (depth === 0 && /[\s/]/.test(char)) parts.push('')
    else parts[parts.length - 1] += char
  }

  return parts.filter(part => part !== '')
}

/** The same with something done to each part, and all between them kept. */
function eachPart(value: string, mend: (part: string) => string): string {
  let from = 0

  return partsOf(value)
    .map(part => {
      const at = value.indexOf(part, from)
      const between = value.slice(from, at)

      from = at + part.length

      return between + mend(part)
    })
    .join('')
}

/** A length as it would be typed: in one line, with no comment in it. */
export const typable = (value: string) =>
  inOneLine(value).replace(/(?<=\() | (?=\))/g, '')

const linedOf = new WeakMap<Token[], Token[]>()

/** The tokens with each value in one line, without the comments in it. */
export function lined(tokens: Token[]): Token[] {
  const known = linedOf.get(tokens)

  if (known) return known

  const all = tokens.map(token => ({ ...token, value: typable(token.value) }))

  linedOf.set(tokens, all)

  return all
}

/** What a value of the app comes to, for a person to read and to change. */
export type Amount =
  /** `more` are the lengths of one that has several, itself the longest. */
  | { is: 'length'; amount: number; more: number[] }
  /** A number that stays in its unit, as `1.5` or `0.02em` is. */
  | { is: 'share'; amount: number; unit: string }

/** What a hundred per cent are of, about; none where only the page knows. */
const wholeOf = ({ group }: Token, { across }: Window) =>
  group === 'text' ? 16 : group === 'space' ? across : undefined

/**
 * How much a value is in a window, also where it is worked out from that or
 * is several in one; undefined where it is a word, or only a browser knows.
 */
export function amountIn(
  token: Token,
  all: Token[],
  at: Window,
): Amount | undefined {
  const tokens = lined(all)
  const value = typable(token.value)
  const plain = lengthIn(value, tokens)

  if (plain !== undefined) return { is: 'length', amount: plain, more: [] }

  const text = (resolved(value, tokens) ?? '').trim()
  const [, number, unit] = SHARE.exec(text) ?? []

  if (number !== undefined) {
    return { is: 'share', amount: Number(number), unit: unit! }
  }

  const window = { ...at, whole: wholeOf(token, at) }
  const each = partsOf(text).map(part => lengthAt(part, tokens, window))

  if (each.length === 0 || each.includes(undefined)) return undefined

  const lengths = each as number[]
  const amount = lengths.reduce((most, each) =>
    Math.abs(each) > Math.abs(most) ? each : most,
  )

  return HAS_UNIT.test(text) || lengths.length > 1
    ? { is: 'length', amount, more: lengths.length > 1 ? lengths : [] }
    : { is: 'share', amount, unit: '' }
}

/**
 * A value that is worked out, so many times as large: every length in it, for
 * it to grow with the window as it did. A value it is made of stays tied.
 */
function times(value: string, by: number, tokens: Token[]): string {
  return value.replace(
    TERM,
    (
      all: string,
      counted: string | undefined,
      count: string,
      named: string | undefined,
      number: string,
      unit: string,
    ) => {
      const name = counted ?? named

      if (name === undefined) return `${tidy(Number(number) * by)}${unit}`
      // One that is a mere number is how often, and not how long.
      if (!HAS_UNIT.test(resolved(name, tokens) ?? '')) return all

      const next = tidy((counted === undefined ? 1 : Number(count)) * by)

      return next === 1 ? name : `calc(${name} * ${next})`
    },
  )
}

const NUMBER = String.raw`(?:\d*\.)?\d+`

/** What is `n` times as large as something, or by so many px larger. */
const COUNTED = new RegExp(String.raw`^calc\((.+) \* (${NUMBER})\)$`)
const ADDED = new RegExp(String.raw`^calc\((.+) ([-+]) (${NUMBER})px\)$`)

/** Whether every bracket in it is closed in it. */
function isClosed(value: string): boolean {
  let depth = 0

  for (const char of value) {
    if (char === '(') depth++
    if (char === ')' && --depth < 0) return false
  }

  return depth === 0
}

const isOne = (value: string) => partsOf(value).length === 1

/** What a value that is `n` times something is of, where it is. */
function countedIn(value: string): { of: string; count: number } | undefined {
  const [, of, count] = COUNTED.exec(value) ?? []

  return of !== undefined && isClosed(of) && isOne(of)
    ? { of, count: Number(count) }
    : undefined
}

/** A value so many times as large, as one factor however often it is done. */
function counted(value: string, by: number): string {
  const { of, count } = countedIn(value) ?? { of: value, count: 1 }
  const next = tidy(count * by)

  return next === 1 ? of : `calc(${of} * ${next})`
}

/** A value by so many px larger, as one number however often it is done. */
function added(value: string, more: number): string {
  const [, of, sign, number] = ADDED.exec(value) ?? []
  const isKnown = of !== undefined && isClosed(of)
  const its = isKnown ? of : value
  const next = tidy(more + (isKnown ? Number(`${sign}${number}`) : 0))

  if (next === 0) return isOne(its) ? its : `calc(${its})`

  return `calc(${its} ${next < 0 ? '-' : '+'} ${Math.abs(next)}px)`
}

/**
 * What stands in a name that holds several lengths, in its place: such a name
 * can't be made larger as a whole.
 */
function spread(value: string, tokens: Token[]): string {
  let text = value

  for (let steps = 0; steps < 10; steps++) {
    const next = eachPart(text, part => {
      const name = /^var\(\s*(--[\w-]+)\s*\)$/.exec(part)?.[1]
      const its = tokens.findLast(token => token.name === name)?.value

      return its !== undefined && !isOne(resolved(part, tokens) ?? '') ? its : part
    })

    if (next === text) break
    text = next
  }

  return text
}

/** A value at nothing still has in it what it was, to grow from again. */
const atNothing = (value: string, tokens: Token[]) =>
  eachPart(value, part => (lengthIn(part, tokens) === 0 ? part : counted(part, 0)))

const fromNothing = (value: string) =>
  eachPart(value, part => {
    const its = countedIn(part)

    return its?.count === 0 ? its.of : part
  })

/** A phone and a laptop, on both of which a value is seen. */
const SEEN: Window[] = [
  { across: 390, down: 844 },
  { across: 1440, down: 900 },
]

/** So many times as large a value is on the other at the most, for its size. */
const MOST_GROWN = 4.5

/**
 * The value written so that it comes to `to` in this window, and in every
 * other to as much more or less in proportion. One that is next to nothing
 * here and large elsewhere gets so many px more, for it not to run away there.
 * Undefined where neither can be.
 */
export function broughtTo(
  token: Token,
  to: number,
  all: Token[],
  at: Window,
): string | undefined {
  const tokens = lined(all)
  const amountOf = (value: string, window = at) =>
    amountIn({ ...token, value }, tokens, window)
  const seen = amountOf(token.value)

  if (!seen) return undefined
  if (isSame(seen.amount, to, seen.is === 'length')) return token.value

  const whole = spread(typable(token.value), tokens)

  if (seen.is === 'share' && (seen.unit !== '' || /^[-+]?[\d.]+$/.test(whole))) {
    return `${tidy(to)}${seen.unit}`
  }

  const value = fromNothing(whole)
  const now = amountOf(value) ?? seen
  const isLength = now.is === 'length'
  const others = SEEN.map(each => Math.abs(amountOf(value, each)?.amount ?? 0))
  const isSmall =
    isLength && Math.max(...others) > Math.abs(now.amount) * MOST_GROWN
  const by = to / now.amount
  const scaled =
    now.amount === 0
      ? []
      : to === 0
        ? [atNothing(value, tokens)]
        : [times(value, by, tokens), eachPart(value, part => counted(part, by))]
  // Several that differ are no longer in proportion with as much more each.
  const isAlike =
    isLength && now.more.every(each => isSame(each, now.amount, true))
  const more = isAlike
    ? [eachPart(value, part => added(part, to - now.amount))]
    : []
  const isAcross = to !== 0 && now.amount > 0 !== to > 0
  const ways =
    isSmall || isAcross ? [...more, ...scaled] : [...scaled, ...more]

  return ways.find(way => {
    const its = amountOf(way)

    return its !== undefined && Math.abs(its.amount - to) < NEAR
  })
}

/** Windows as no one has them, for the least and the most a value can be. */
const ENDS = { least: [0, 160], most: [100_000, 200_000] }

/**
 * From what to what a value goes as the window grows: to its limits where it
 * has some, else on a phone and on a laptop. Undefined where it stays.
 */
export function rangeOf(
  token: Token,
  tokens: Token[],
): { from: number; to: number } | undefined {
  const at = (across: number, down: number) => {
    const its = amountIn(token, tokens, { across, down })

    return its?.is === 'length' ? its.amount : undefined
  }
  const endOr = ([one, other]: number[], real: number | undefined) => {
    const end = at(one!, one!)

    return end !== undefined && end === at(other!, other!) ? end : real
  }
  const from = endOr(ENDS.least, at(SEEN[0]!.across, SEEN[0]!.down))
  const to = endOr(ENDS.most, at(SEEN[1]!.across, SEEN[1]!.down))

  return from === undefined || to === undefined || Math.abs(from - to) < NEAR
    ? undefined
    : { from, to }
}
