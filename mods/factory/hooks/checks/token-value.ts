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

/** Units of what no rule here is about. */
const OTHER = new RegExp(
  `^${NUMBER}(?:fr|deg|grad|rad|turn|k?hz|dpi|dpcm|dppx|x)$`,
  'i',
)

/** What starts as a number does, be it one or not: `1.5.5px`, `4xp`. */
const NUMERIC = /^[-+]?\.*\d[\d.]*[a-z%]*$/i

/** A unit by itself, which has lost its number. */
const UNIT = /^(px|rem|em|%|ms|s)$/i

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
const partsOf = (value: string, at = /\s/) =>
  splitOutside(value, at).filter(part => part !== '')

/**
 * What a part of a value is. `broken` is what no browser takes anywhere; there
 * is none for a form that is not known here, which is let through.
 */
type Sort = 'number' | 'zero' | 'length' | 'time' | 'easing' | 'colour' | 'broken'

const EASING = /^(linear|ease|ease-in|ease-out|ease-in-out|step-start|step-end)$/i

const SUM = /^(calc|min|max|clamp)\(.*\)$/i
const OPERAND = '[-+]?[\\d.]+(?:e[-+]?\\d+)?[a-z%]*'

/** Numbers with a sign between them each, a plus or a minus apart from both. */
const JOINED = new RegExp(
  `^${OPERAND}(?:(?:\\s+[-+]\\s+|\\s*[*/]\\s*)${OPERAND})*$`,
  'i',
)

/** What a sum comes to, worked out from its innermost brackets. */
function sortOfSum(sum: string): Sort | undefined {
  const [whole, name = '', inner = ''] = /([\w.%-]*)\(([^()]*)\)/.exec(sum) ?? []

  if (whole === undefined) return sortOf(sum)
  if (!/^[-+]?(calc|min|max|clamp)?$/i.test(name)) {
    return /^[-+]?[\d.]/.test(name) ? 'broken' : undefined
  }
  // As in `8 px`.
  if (partsOf(inner, /[\s,*/+-]/).some(each => UNIT.test(each))) return 'broken'
  // A name, such as `pi`.
  if (/(^|[\s,*/+-])[a-z]/i.test(inner)) return undefined

  const all = inner.split(',').map(each => each.trim())

  if (
    all.length !== (/clamp/i.test(name) ? 3 : /m/i.test(name) ? all.length : 1) ||
    !all.every(each => JOINED.test(each))
  ) {
    return 'broken'
  }

  const sorts = new Set<Sort>()

  // What is added up, or chosen between, is all of one sort.
  for (const term of all.flatMap(each => each.split(/\s+[-+]\s+/))) {
    const [first = '', ...rest] = term.split(/\s*(?=[*/])/)
    const found = [first, ...rest.map(each => each.slice(1).trim())].map(sortOf)

    if (found.includes('broken')) return 'broken'
    // What is divided by a length may be a number again.
    if (
      found.includes(undefined) ||
      rest.some((each, at) => each.startsWith('/') && !isPlain(found[at + 1]))
    ) {
      return undefined
    }

    sorts.add(found.find(each => !isPlain(each)) ?? 'number')
  }

  const [sort] = sorts

  if (sort === undefined || sorts.size > 1) return 'broken'

  const one = { number: '1', length: '1px', time: '1s' }[sort as 'number']

  return sortOfSum(sum.replace(whole, `${/^[-+]/.exec(name)?.[0] ?? ''}${one}`))
}

const isPlain = (sort: Sort | undefined) => sort === 'number' || sort === 'zero'

function sortOf(part: string): Sort | undefined {
  if (isZero(part)) return 'zero'
  if (BARE.test(part)) return 'number'
  if (LENGTH.test(part)) return 'length'
  if (TIME.test(part)) return 'time'
  if (OTHER.test(part)) return undefined
  if (NUMERIC.test(part) || UNIT.test(part)) return 'broken'
  if (part.startsWith('#')) return HEX.test(part) ? 'colour' : 'broken'
  if (SUM.test(part)) return sortOfSum(part)

  const curve = /^cubic-bezier\((.*)\)$/i.exec(part)?.[1]

  if (curve !== undefined) {
    const points = splitOutside(curve, /,/).map(each => sortOf(each.trim()))

    return points.length === 4 &&
      points.every(each => each === undefined || isPlain(each))
      ? 'easing'
      : 'broken'
  }
  if (EASING.test(part) || /^(steps|linear)\(.+\)$/i.test(part)) return 'easing'

  return isColour(part) ? 'colour' : undefined
}

/** What a token is for: all that may be meant, and how that is said. */
type Use = {
  takes: Sort[]
  isNegative?: boolean // whether it can be less than nothing
  isEase?: boolean // an easing, and no time by itself
  isWeight?: boolean // from 1 to 1000
  what: string // `“4” is not …`
  like: string
}

const SIZE = { what: 'a size', like: 'Type one like 16px or 1.5rem.' }

/** The groups whose values are looked into, beside colours. */
const GROUPS = new Set(['text', 'space', 'radius', 'shadow', 'motion'])

/** Whether one of the words of a name is one of these. */
const has = (name: string, words: RegExp) =>
  name.split('-').some(word => words.test(word))

const RATIO = /^(ratio|scale|factor|count|columns)$/
const LEADING = /^(lead|leading|line|height|lh)$/
const TRACKING = /^(track|tracking|spacing|letter|letters|kerning|caps)$/

/**
 * The present value and the name are all there is to go by. None where they
 * leave it open, so that only what is broken anywhere is refused.
 */
function useOf(name: string, group: string, present: string): Use | undefined {
  if (group === 'shadow') {
    return {
      takes: ['zero', 'length', 'colour'],
      isNegative: true,
      what: 'a shadow',
      like: 'Type one like 0 2px 8px #0003, or none.',
    }
  }
  if (group === 'text' && has(name, /^weight$/)) {
    return {
      takes: ['number'],
      isWeight: true,
      what: 'a font weight',
      like: 'Type one like 600.',
    }
  }

  const sorts = partsOf(present, /[\s,/]/).map(sortOf)

  if (sorts.some(each => each === undefined || each === 'broken')) {
    return undefined
  }

  // A 0 is a length without its unit, and only a name says otherwise.
  const isNumber = sorts.includes('number') || has(name, RATIO)
  const isNought = sorts.every(each => each === 'zero')
  const number: Sort[] = isNumber ? ['number'] : []

  if (group === 'motion' && !sorts.includes('length') && !sorts.includes('number')) {
    const isCurve = sorts.every(each => each === 'easing')

    return {
      // Of a 0 it is not known whether it is how long or how far.
      takes: ['time', 'easing', ...number, ...(isNought ? (['length'] as const) : [])],
      isNegative: true,
      isEase: isCurve && has(name, /^(ease|easing|curve)$/),
      ...(isCurve
        ? { what: 'an easing', like: 'Type one like ease-out.' }
        : { what: 'a time', like: 'Type one like 200ms.' }),
    }
  }
  if (group === 'text') {
    const isLine = isNumber || has(name, LEADING) || present.endsWith('%')
    const isSpacing =
      has(name, TRACKING) || present.startsWith('-') || /[\d.]em$/i.test(present)

    return {
      takes: ['zero', 'length', ...(isLine ? (['number'] as const) : [])],
      isNegative: isSpacing || isNought,
      ...(isSpacing
        ? { what: 'a letter spacing', like: 'Type one like 0.02em.' }
        : isLine
          ? { what: 'a number or a size', like: 'Type one like 1.5.' }
          : SIZE),
    }
  }

  return {
    takes: ['zero', 'length', ...number],
    isNegative: group !== 'radius',
    ...(isNumber ? { what: 'a number', like: 'Type one like 1.5.' } : SIZE),
  }
}

/** Whether the parts of one layer stand as they can. */
function isLayer(layer: string, group: string, use: Use): boolean {
  const parts = partsOf(layer).filter(part => !/^inset$/i.test(part))
  const sorts = parts.map(sortOf)
  const isKnown = !sorts.includes(undefined)

  // Beside a word it may be of another property, but for a shadow.
  if (!isKnown && group !== 'shadow') return true
  if (!sorts.every(each => each === undefined || use.takes.includes(each))) {
    return false
  }
  if (!isKnown) return true
  if (!use.isNegative && parts.some(part => part.startsWith('-'))) return false

  switch (group) {
    case 'text':
      return (
        parts.length === 1 &&
        !(use.isWeight && (Number(layer) < 1 || Number(layer) > 1000))
      )
    case 'radius':
      return parts.length > 0 && parts.length <= 4
    case 'shadow': {
      const isFirst = sorts[0] === 'colour'
      const lengths = parts.filter((_, at) => sorts[at] !== 'colour')
      const from = isFirst ? 1 : 0

      return (
        // One colour at most, before or after the lengths.
        parts.length - lengths.length <= 1 &&
        !sorts.slice(from, from + lengths.length).includes('colour') &&
        lengths.length >= 2 &&
        lengths.length <= 4 &&
        !lengths.some(part => part.endsWith('%')) &&
        !lengths[2]?.startsWith('-')
      )
    }
    case 'motion': {
      const easings = sorts.filter(each => each === 'easing').length

      return parts.length > 0 && easings <= 1 && (!use.isEase || easings === 1)
    }
    default:
      return parts.length > 0
  }
}

const isList = (group: string) => group === 'shadow' || group === 'motion'

/** Whether nothing in it is known to be a slip. */
function isRight(value: string, group: string, use: Use | undefined): boolean {
  const sorts = partsOf(value, /[\s,/]/).map(sortOf)

  if (sorts.includes('broken')) return false
  // Only words are listed there, such as the names of faces.
  if (!isList(group) && splitOutside(value, /,/).length > 1) {
    return sorts.includes(undefined)
  }
  if (!use) return true
  if (group === 'radius') {
    const sides = splitOutside(value, /\//)

    return sides.length <= 2 && sides.every(side => isLayer(side, group, use))
  }

  return (isList(group) ? splitOutside(value, /,/) : [value]).every(layer =>
    isLayer(layer, group, use),
  )
}

/** How many times as large one may be as the other, to be meant in its place. */
const NEAR = 7

/** In px, or in ms. */
const WORTH: Record<string, number> = { px: 1, em: 16, rem: 16, ms: 1, s: 1000 }

/**
 * The unit a bare number most likely had, going by what the value is now; none
 * where it may be one or another.
 */
function unitFor(number: string, group: string, present: string) {
  if (group === 'shadow') return 'px'

  const isMotion = group === 'motion'
  const [, size = isMotion ? '200' : '', its = isMotion ? 'ms' : 'px'] =
    new RegExp(`(${NUMBER})([a-z%]+)`, 'i').exec(present) ?? []
  const unit = its.toLowerCase()
  const units = /^m?s$/.test(unit)
    ? ['ms', 's']
    : /^r?em$/.test(unit)
      ? [unit, 'px']
      : [unit]

  if (units.length === 1 || isZero(number)) return unit

  const now = Math.abs(Number(size)) * WORTH[unit]!
  const near = units.filter(each => {
    const times = (Math.abs(Number(number)) * WORTH[each]!) / now

    return times <= NEAR && times >= 1 / NEAR
  })

  return near.length === 1 ? near[0] : undefined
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

/** A plus or a minus that is not apart from both; no part of a name. */
const UNSPACED =
  /var\([^()]*\)(?!\s*[-+])|(var\([^()]*\)|\d(?:[a-z]+|%)?|\))(?!\s+[-+]\s)\s*([-+])\s*(?=[\d.(v])/gi

/**
 * Slips of a hand, each mended where it is and nowhere else. A comma right
 * between two digits is a decimal one, so that comes first: a unit on either
 * side of it would make two layers of one.
 */
const slipsOf = (
  group: string,
  present: string,
): ((value: string) => string)[] => [
  value =>
    inParts(value, /\s/, part =>
      part.replace(/^([-+]?\d+),(\d+(?:[a-z]+|%)?)(?=$|,(?!\d))/i, '$1.$2'),
    ),
  value =>
    splitOutside(value, /\s/).reduce((so, part) =>
      UNIT.test(part) && /(^|[\s,])[-+]?[\d.]+$/.test(so)
        ? `${so}${part}`
        : `${so} ${part}`,
    ),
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
      BARE.test(part) && (!isZero(part) || group === 'motion')
        ? `${part}${unitFor(part, group, present) ?? ''}`
        : part,
    ),
]

/** The value as it was most likely meant, with no more mended than it takes. */
function meant(
  value: string,
  group: string,
  present: string,
  is: (value: string) => boolean,
): string | undefined {
  let text = value

  for (const mend of slipsOf(group, present)) {
    text = mend(text)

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
 * without a word. `tokens` are those it may refer to. Only slips that are known
 * here are refused: a value of any other form is for the design check to judge.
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
  const use = useOf(name, group, present)
  // Not even what it is now fits what it seems to be for.
  const known =
    use && (isZero(present) || isRight(present, group, use)) ? use : undefined
  const is = (text: string | undefined) =>
    text !== undefined && isRight(text, group, known)

  if (!GROUPS.has(group) || is(whole) || /\bvar\(/.test(whole)) {
    return undefined
  }

  const right = meant(value, group, present, text =>
    is(tokens ? resolved(text, tokens) : text),
  )

  if (right !== undefined) return `Did you mean ${right}?`

  return known
    ? `${said} ${known.what}. ${known.like}`
    : `${said} a value that a browser can read.`
}
