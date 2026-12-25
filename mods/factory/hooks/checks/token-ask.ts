import type { Question } from '../../types'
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
  font: TEXT,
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
