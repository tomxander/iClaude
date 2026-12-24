import { inOneLine, setToken } from '../docs/tokens'
import type { Token } from '../docs/tokens'
import { oneLine, plain } from '../guide/unseen'
import { NAMED_COLOURS } from './colour-names'
import { colourFor, resolved } from './token-colour'

/** Longer than any value a person types. */
const LONGEST = 500

/** The most of a wrong value that is said back. */
const MOST_SAID = 40

const HEX = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i
const FUNCTION =
  /^(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark|var)\(.+\)$/i

/** One that is read whole here, and so is no colour where that fails. */
const SIMPLE = /^(rgba?|hsla?|oklab|oklch)\((?!\s*from\b)[^()]*\)$/i

const isColour = (value: string) =>
  HEX.test(value) ||
  (SIMPLE.test(value)
    ? colourFor(value) !== undefined
    : FUNCTION.test(value)) ||
  /^(transparent|currentcolor)$/i.test(value) ||
  NAMED_COLOURS.has(value.toLowerCase())

const UNITS =
  'px|rem|em|r?ex|r?ch|r?cap|r?ic|r?lh|%|[sld]?v(?:w|h|i|b|min|max)|cq(?:w|h|i|b|min|max)|pt|pc|in|cm|mm|q'
const NUMBER = '[-+]?(?:\\d*\\.)?\\d+(?:e[-+]?\\d+)?'
const LENGTH = new RegExp(`^${NUMBER}(?:${UNITS})$`, 'i')
const TIME = new RegExp(`^${NUMBER}m?s$`, 'i')
const BARE = new RegExp(`^${NUMBER}$`, 'i')

const isZero = (part: string) => BARE.test(part) && Number(part) === 0

/** Splits at what `at` finds outside brackets; what is in them stays whole. */
function splitOutside(value: string, at: RegExp): string[] {
  const parts = ['']
  let depth = 0

  for (const char of value) {
    if (char === '(') depth++
    if (char === ')') depth--
    if (depth === 0 && at.test(char)) parts.push('')
    else parts[parts.length - 1] += char
  }

  return parts
}

/** A value's parts, what is in brackets being one. */
const partsOf = (value: string) =>
  splitOutside(value, /\s/).filter(part => part !== '')

/** What is worked out by functions that are not looked into here. */
const WORKED_OUT =
  /^(env|round|mod|rem|abs|sign|hypot|sqrt|pow|exp|log|a?sin|a?cos|a?tan2?|fit-content|minmax)\(.+\)$/i

const SUM = /^(calc|min|max|clamp)\(.+\)$/i

/** Whether a sum is one, with its signs apart, as a browser needs them. */
function isSum(part: string, unit?: RegExp): boolean {
  if (!SUM.test(part)) return false

  const pieces = part
    .split(/[\s(),*/]+/)
    .filter(each => !/^([-+]|calc|min|max|clamp|)$/i.test(each))

  return (
    pieces.every(each => BARE.test(each) || unit?.test(each)) &&
    (unit === undefined || pieces.some(each => unit.test(each))) &&
    (!/^clamp/i.test(part) ||
      splitOutside(part.slice('clamp('.length, -1), /,/).length === 3)
  )
}

const isLength = (part: string) =>
  LENGTH.test(part) ||
  isZero(part) ||
  isSum(part, LENGTH) ||
  WORKED_OUT.test(part)

const isNumber = (value: string) => BARE.test(value) || isSum(value)

const isLess = (part: string) => part.startsWith('-')

const areLengths = (value: string, most: number) => {
  const parts = partsOf(value)

  return parts.length > 0 && parts.length <= most && parts.every(isLength)
}

/** One layer: two to four lengths, a colour before or after them, or none. */
function isLayer(layer: string): boolean {
  const all = partsOf(layer).filter(part => !/^inset$/i.test(part))
  const lengths = all.filter(isLength)
  const others = all.filter(part => !isLength(part))

  return (
    lengths.length >= 2 &&
    lengths.length <= 4 &&
    !lengths.some(part => part.endsWith('%')) &&
    !(lengths[2] && isLess(lengths[2])) &&
    others.length <= 1 &&
    others.every(isColour) &&
    // The lengths stand together.
    (others.length === 0 || all[0] === others[0] || all.at(-1) === others[0])
  )
}

const EASING = /^(linear|ease|ease-in|ease-out|ease-in-out|step-start|step-end)$/i

function isEasing(part: string): boolean {
  const curve = /^cubic-bezier\((.*)\)$/i.exec(part)

  return curve
    ? curve[1]!.split(',').length === 4 &&
        curve[1]!.split(',').every(each => isNumber(each.trim()))
    : EASING.test(part) || /^(steps|linear)\(.+\)$/i.test(part)
}

const isTime = (part: string) => TIME.test(part) || isSum(part, TIME)

type Kind = {
  is: (value: string) => boolean
  what: string // `“4” is not …`
  like: string
}

const isSizeWord = (value: string) =>
  /^((x{1,3}-)?(small|large)|medium|smaller|larger)$/i.test(value)

const SIZE: Kind = {
  is: value =>
    isSizeWord(value) || (areLengths(value, 1) && !isLess(value)),
  what: 'a size',
  like: 'Type one like 16px or 1.5rem.',
}

const SPACING: Kind = {
  is: value => /^normal$/i.test(value) || areLengths(value, 1),
  what: 'a letter spacing',
  like: 'Type one like 0.02em.',
}

const LINE: Kind = {
  is: value =>
    /^normal$/i.test(value) ||
    ((isNumber(value) || areLengths(value, 1)) && !isLess(value)),
  what: 'a number or a size',
  like: 'Type one like 1.5 or 24px.',
}

const PLAIN: Kind = {
  is: isNumber,
  what: 'a number',
  like: 'Type one like 1.5.',
}

const GAP: Kind = {
  is: value =>
    /^(auto|normal|(min|max|fit)-content)$/i.test(value) ||
    areLengths(value, 4),
  what: 'a size',
  like: SIZE.like,
}

/** Of what is no gap: how wide something is, or its columns. */
const WIDTH: Kind = {
  is: value =>
    /^none$/i.test(value) ||
    partsOf(value).every(part => isLength(part) || /^[\d.]+fr$/i.test(part)),
  what: 'a size',
  like: SIZE.like,
}

const CORNER: Kind = {
  is: value => {
    const sides = splitOutside(value, /\//)

    return (
      sides.length <= 2 &&
      sides.every(side => areLengths(side, 4) && !partsOf(side).some(isLess))
    )
  },
  what: 'a size',
  like: SIZE.like,
}

const SHADOW: Kind = {
  is: value =>
    /^none$/i.test(value) || splitOutside(value, /,/).every(isLayer),
  what: 'a shadow',
  like: 'Type one like 0 2px 8px #0003, or none.',
}

/** A time, or an easing, or both, as they stand together in a transition. */
const MOTION: Kind = {
  is: value =>
    splitOutside(value, /,/).every(each => {
      const parts = partsOf(each)

      return (
        parts.length > 0 && parts.every(part => isTime(part) || isEasing(part))
      )
    }),
  what: 'a time',
  like: 'Type one like 200ms.',
}

const EASE: Kind = {
  ...MOTION,
  what: 'an easing',
  like: 'Type one like ease-out.',
}

/** Whether one of the words of a name is one of these. */
const has = (name: string, words: RegExp) =>
  name.split('-').some(word => words.test(word))

const RATIO = /^(ratio|scale|factor|weight|count|columns)$/
const LEADING = /^(lead|leading|line|height|lh)$/
const TRACKING = /^(track|tracking|spacing|letter|letters|kerning|caps)$/

/**
 * What a token can be, what it is most likely first, for that to be said: the
 * present value and the name are all there is to go by, so where they leave it
 * open there are more. None where not even the present value is known here.
 */
function kindsOf(name: string, group: string, present: string): Kind[] {
  const isNought = isZero(present)
  // A 0 is a length without its unit, and only a name says otherwise.
  const isPlain = (isNumber(present) && !isNought) || has(name, RATIO)
  const number = isPlain ? [PLAIN] : []

  switch (group) {
    case 'text': {
      const isLine =
        isPlain || has(name, LEADING) || /^normal$|%$/i.test(present)
      const isSpacing =
        has(name, TRACKING) ||
        /^normal$/i.test(present) ||
        (LENGTH.test(present) && (isLess(present) || /[\d.]em$/i.test(present)))
      const kinds = [
        ...(isSpacing ? [SPACING] : []),
        ...(isLine ? [LINE] : []),
        SIZE,
        // Nothing says that it is a size, so it may be this too.
        ...(isNought && !isSpacing ? [SPACING] : []),
      ]

      return kinds.some(kind => kind.is(present)) ? kinds : []
    }
    case 'space': {
      const isStep = /^--space-([\d-]+|\d*[xsmlgd]+)$/.test(name)
      const kinds = [...number, GAP, ...(isStep ? [] : [WIDTH])]

      return kinds.some(kind => kind.is(present)) ? kinds : []
    }
    case 'radius':
      return CORNER.is(present) ? [CORNER] : []
    case 'shadow':
      return SHADOW.is(present) ? [SHADOW] : []
    case 'motion':
      return isNought || MOTION.is(present)
        ? [partsOf(present).some(isEasing) ? EASE : MOTION, ...number]
        : [GAP, ...number].filter(kind => kind.is(present))
    default:
      return []
  }
}

/** The unit a bare number most likely had, where the value had one before. */
function unitFor(number: string, { group, value: before }: Token): string {
  if (group === 'shadow') return 'px'

  const [, unit = group === 'motion' ? 'ms' : 'px'] =
    /\d([a-z%]+)$/i.exec(before) ?? []

  // Nobody means sixteen times the size of text.
  return /^r?em$/i.test(unit) && Number(number) > 8 ? 'px' : unit.toLowerCase()
}

/** The same with `mend` done to each part, and all between them as it is. */
const inParts = (value: string, at: RegExp, mend: (part: string) => string) => {
  let from = 0

  return splitOutside(value, at)
    .map(part => {
      const between = value[from + part.length] ?? ''
      from += part.length + 1

      return mend(part) + between
    })
    .join('')
}

/** A sign with nothing between it and what it follows; no part of a name. */
const UNSPACED =
  /var\([^()]*\)(?![-+])|(var\([^()]*\)|\d(?:[a-z]+|%)?|\))([-+])(?=[\d.(v])/gi

/** Slips of a hand, each mended in the parts that have it and nowhere else. */
const slipsOf = (token: Token): ((value: string) => string)[] => [
  value =>
    inParts(value, /\s/, part =>
      part.replace(/^([-+]?\d+),(\d+(?:[a-z]+|%)?)$/i, '$1.$2'),
    ),
  value => {
    const parts = splitOutside(value, /\s/)

    return parts
      .map((part, at) =>
        at === 0
          ? part
          : BARE.test(parts[at - 1]!.replace(',', '.')) &&
              /^(px|rem|em|%|ms|s)$/i.test(part)
            ? part
            : ` ${part}`,
      )
      .join('')
  },
  value =>
    inParts(value, /\s/, part =>
      SUM.test(part)
        ? part.replace(UNSPACED, (all, before?: string, sign?: string) =>
            sign === undefined ? all : `${before} ${sign} `,
          )
        : part,
    ),
  value =>
    inParts(value, /[\s,]/, part =>
      BARE.test(part) && (!isZero(part) || token.group === 'motion')
        ? `${part}${unitFor(part, token)}`
        : part,
    ),
]

/** The value as it was most likely meant, with as few slips as there can be. */
function meant(
  value: string,
  token: Token,
  is: (value: string) => boolean,
): string | undefined {
  const slips = slipsOf(token)
  const some = [...Array(2 ** slips.length).keys()]
    .map(set => slips.filter((_, at) => set & (2 ** at)))
    .toSorted((one, other) => one.length - other.length)

  for (const each of some) {
    const text = each.reduce((so, mend) => mend(so), value)

    if (text !== value && is(text)) return text
  }

  return undefined
}

const namesIn = (value: string) =>
  [...value.matchAll(/var\(\s*(--[\w-]+)\s*(,?)/g)].map(
    ([, name = '', fallback]) => ({ name, hasFallback: fallback === ',' }),
  )

/** Why what the value refers to gives it none. */
function whyNowhere(
  name: string,
  value: string,
  tokens: Token[],
): string | undefined {
  const known = (each: string) => tokens.findLast(token => token.name === each)

  for (const { name: first, hasFallback } of namesIn(value)) {
    if (first === name) return 'A value can’t be made of itself.'
    if (!known(first)) {
      if (hasFallback) continue

      return `There is no ${first} in the design.`
    }

    const seen = new Set<string>()
    const next = [first]

    for (let each = next.pop(); each !== undefined; each = next.pop()) {
      if (each === name) {
        return `${first} is made of ${name} already, so neither would have a value.`
      }
      if (seen.has(each)) continue

      seen.add(each)
      next.push(...namesIn(known(each)?.value ?? '').map(({ name: to }) => to))
    }
  }

  return undefined
}

/**
 * Why a token can't be given this value, in words for whoever typed it, or
 * undefined where it can: what breaks the file, and what a browser would drop
 * without a word. `tokens` are those it may refer to. Where it is open what the
 * token is for, all that fits one of its uses is let through.
 */
export function whyNot(
  token: Token,
  typed: string,
  tokens?: Token[],
): string | undefined {
  const { name, group } = token
  const value = typed.trim()

  if (value === '') return 'Type a value first.'
  if (value.length > LONGEST) return 'That is too long for a value.'
  if (plain(value) !== value) {
    return 'There is something in it that can’t be seen. Type it by hand.'
  }

  try {
    setToken(`:root{${name}:x}`, name, value)
  } catch {
    return 'A value can’t hold ; { } or a comment, and closes every quote and bracket it opens.'
  }

  const nowhere = tokens && whyNowhere(name, value, tokens)

  if (nowhere !== undefined) return nowhere

  const said = `“${oneLine(value, MOST_SAID)}” is not`
  const whole = tokens ? resolved(value, tokens) : value

  // It leans on something that is not for here to judge.
  if (whole === undefined) return undefined

  if (group === 'color') {
    if (isColour(whole)) return undefined

    return HEX.test(`#${value}`)
      ? `Did you mean #${value}?`
      : `${said} a colour. Type one like #2a1f1a, rgb(42 31 26) or tomato.`
  }

  const present = inOneLine(resolved(token.value, tokens ?? []) ?? '')
  const kinds = kindsOf(name, group, present)
  const [first] = kinds
  const isRight = (text: string | undefined) =>
    text !== undefined && kinds.some(kind => kind.is(text))

  if (!first || isRight(whole) || /\bvar\(/.test(whole)) return undefined

  const right = meant(value, { ...token, value: present }, text =>
    isRight(tokens ? resolved(text, tokens) : text),
  )

  return right === undefined
    ? `${said} ${first.what}. ${first.like}`
    : `Did you mean ${right}?`
}
