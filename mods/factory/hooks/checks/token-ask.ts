import type { Question, TokenEdit } from '../../types'
import type { Token } from '../docs/tokens'
import { resolved } from './token-colour'

const TEXT = [
  'font',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-stretch',
  'font-variant',
  'font-feature-settings',
  'font-variation-settings',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'text-indent',
  'text-transform',
  'text-decoration',
]

/**
 * The properties that tokens of each group are used for, widely drawn: a value
 * that none of them takes is of no use to such a token, whatever it is for.
 */
const SERVES: Record<string, string[]> = {
  color: ['color', 'background'],
  // A family and nothing else: a size or a weight typed here would pass for
  // one in the wide list, and a browser drops it where a family is read. A
  // --font-* that holds something else has its own value refused as well, of
  // which nothing is claimed.
  font: ['font-family'],
  text: TEXT,
  space: [
    'padding',
    'margin',
    'gap',
    'inset',
    'width',
    'max-width',
    'flex',
    'aspect-ratio',
    'line-height',
    'border-width',
    'outline-offset',
    'grid-template-columns',
  ],
  radius: ['border-radius'],
  shadow: ['box-shadow', 'text-shadow', 'filter'],
  motion: [
    'transition',
    'transition-duration',
    'transition-timing-function',
    'transition-property',
    'animation',
    'translate',
    'scale',
    'rotate',
    'transform',
    'opacity',
  ],
}

/**
 * What to ask a browser of the value typed for a token, with each `var()` as
 * the tokens have it: left in, a browser would say yes to anything. Undefined
 * where the group is not known, or a `var()` leads nowhere.
 */
export function questionOf(
  { group }: Token,
  typed: string,
  tokens: Token[],
): Question | undefined {
  const properties = SERVES[group]
  // The mark of weight is the declaration's, and no part of the value.
  const value = resolved(typed, tokens)
    ?.replace(/!\s*important\s*$/i, '')
    .trim()

  return properties && value ? { value, properties } : undefined
}

/** Said in place of that the design is checked, where no property takes it. */
export const IGNORED =
  'A browser ignores this value, so what uses it falls back to its default.'

/**
 * A value the person gave a token that the file still holds: what to ask a
 * browser of it, and of the value the token had before they changed it.
 */
export type Held = { name: string; to: Question; from?: Question }

/**
 * Every value of the person's own that the file still holds, the one changed
 * last first. `from` is what the token had before any of their changes: a
 * token whose own value no property of its kind takes holds a part of a
 * declaration, a shadow's colour say, and nothing can be said of what is
 * typed for it.
 */
export function heldIn(edits: TokenEdit[], tokens: Token[]): Held[] {
  const held: (Held & { at: number })[] = []

  for (const token of tokens) {
    const at = edits.findLastIndex(
      ({ name, to }) => name === token.name && to === token.value,
    )
    const to = at < 0 ? undefined : questionOf(token, token.value, tokens)

    if (!to) continue

    const { from: first } = edits.find(({ name }) => name === token.name)!

    // Typed back to what it was, it is the design's own again, and nothing
    // of the person's to warn them of.
    if (first === token.value) continue

    const from = questionOf(token, first, tokens)

    held.push({ name: token.name, to, ...(from && { from }), at })
  }

  return held
    .sort((one, other) => other.at - one.at)
    .map(({ at: _, ...each }) => each)
}

/** What a browser is asked of them, in one list. */
export const questionsOf = (held: Held[]): Question[] =>
  held.flatMap(({ to, from }) => [to, ...(from ? [from] : [])])

/**
 * The tokens whose value a browser ignores, by what it answered to
 * `questionsOf`: no property takes it, though one takes what was there before.
 * What it did not answer is not known, and claims nothing.
 */
export function ignoredIn(
  held: Held[],
  taken: (boolean | null | undefined)[],
): string[] {
  const names: string[] = []
  let at = 0

  for (const { name, from } of held) {
    const isTaken = taken[at++]
    const wasTaken = from ? taken[at++] : true

    if (isTaken === false && wasTaken !== false) names.push(name)
  }

  return names
}

const listed = (names: string[]) =>
  names.length > 1
    ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
    : names[0]

/** The same of values typed before, for as long as the file holds them. */
export const ignoredTold = (names: string[]): string | undefined =>
  names.length === 0
    ? undefined
    : names.length === 1
      ? `A browser ignores the value you gave ${names[0]}, so what uses it falls back to its default.`
      : `A browser ignores the values you gave ${listed(names)}, so what uses them falls back to its default.`
