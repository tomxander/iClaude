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
  'px|rem|r?em|r?ex|r?ch|cap|ic|r?lh|%|[sld]?v(?:w|h|i|b|min|max)|cq(?:w|h|i|b|min|max)|pt|pc|in|cm|mm|q'
const NUMBER = '[-+]?(?:\\d+\\.)?\\d*\\.?\\d+'
const LENGTH = new RegExp(`^${NUMBER}(?:${UNITS})$`, 'i')
const TIME = new RegExp(`^${NUMBER}m?s$`, 'i')
const BARE = new RegExp(`^${NUMBER}$`)

const isZero = (part: string) => BARE.test(part) && Number(part) === 0

/** Whether a sum is one, with its signs apart, as a browser needs them. */
const isSum = (part: string) =>
  /^(calc|min|max|clamp)\(.+\)$/i.test(part) &&
  part
    .split(/[\s(),*/]+/)
    .every(
      each =>
        /^([-+]|calc|min|max|clamp|)$/i.test(each) ||
        BARE.test(each) ||
        LENGTH.test(each),
    )

const isLength = (part: string) =>
  LENGTH.test(part) || isZero(part) || isSum(part)

/** A value's parts, what is in brackets being one. */
const partsOf = (value: string) =>
  value.match(/(?:[^\s()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))+/g) ?? []

const areLengths = (value: string, most: number, mayBeLess = false) => {
  const parts = partsOf(value)

  return (
    parts.length > 0 &&
    parts.length <= most &&
    parts.every(part => isLength(part) && (mayBeLess || !part.startsWith('-')))
  )
}

/** One layer: two to four lengths, a colour before or after them, or none. */
function isLayer(layer: string): boolean {
  const all = partsOf(layer).filter(part => !/^inset$/i.test(part))
  const lengths = all.filter(isLength)
  const others = all.filter(part => !isLength(part))

  return (
    lengths.length >= 2 &&
    lengths.length <= 4 &&
    !lengths[2]?.startsWith('-') &&
    others.length <= 1 &&
    others.every(isColour) &&
    // The lengths stand together.
    (others.length === 0 || all[0] === others[0] || all.at(-1) === others[0])
  )
}

type Kind = {
  is: (value: string) => boolean
  what: string // `“4” is not …`
  like: string
}

const SIZE = { what: 'a size', like: 'Type one like 16px or 1.5rem.' }

const PLAIN: Kind = {
  is: value => BARE.test(value),
  what: 'a number',
  like: 'Type one like 1.5.',
}

/** What the values of a group can be, by what the present one is. */
const KINDS: Record<string, Kind[]> = {
  space: [PLAIN, { ...SIZE, is: value => areLengths(value, 4, true) }],
  text: [PLAIN, { ...SIZE, is: value => areLengths(value, 1) }],
  radius: [
    {
      ...SIZE,
      is: value =>
        /^[^/]+(\/[^/]+)?$/.test(value) &&
        value.split('/').every(side => areLengths(side, 4)),
    },
  ],
  shadow: [
    {
      is: value =>
        /^none$/i.test(value) ||
        value.split(/,(?![^()]*\))/).every(isLayer),
      what: 'a shadow',
      like: 'Type one like 0 2px 8px #0003, or none.',
    },
  ],
  motion: [
    PLAIN,
    {
      is: value => TIME.test(value),
      what: 'a time',
      like: 'Type one like 200ms.',
    },
  ],
}

/** The unit a bare number most likely had, where the value had one before. */
function unitFor(number: string, before: string): string {
  const [, unit = 'px'] = /([a-z%]+)$/i.exec(before) ?? []

  // Nobody means sixteen times the size of text.
  return /^r?em$/i.test(unit) && Number(number) > 8 ? 'px' : unit.toLowerCase()
}

/** The value as it was most likely meant, one slip after the other mended. */
function meant({ is }: Kind, value: string, { group, value: before }: Token) {
  const slips: ((text: string) => string)[] = [
    text => text.replace(/(\d),(\d)/g, '$1.$2'),
    text => text.replace(/(\d)\s+(px|rem|em|%|ms|s)(?![\w(])/gi, '$1$2'),
    text => text.replace(/([\w%)])([-+])(?=[\d.(])/g, '$1 $2 '),
    text =>
      BARE.test(text)
        ? `${text}${unitFor(text, before)}`
        : group === 'shadow'
          ? partsOf(text)
              .map(part => (BARE.test(part) && !isZero(part) ? `${part}px` : part))
              .join(' ')
          : text,
  ]
  let text = value

  for (const mend of slips) {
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
 * without a word. `tokens` are those it may refer to. What the present value is
 * says what another can be: a name alone does not.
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
  const kind = KINDS[group]?.find(each => each.is(present))

  if (!kind || kind.is(whole) || /\bvar\(/.test(whole)) return undefined

  const right = meant(kind, value, { ...token, value: present })

  return right === undefined
    ? `${said} ${kind.what}. ${kind.like}`
    : `Did you mean ${right}?`
}
