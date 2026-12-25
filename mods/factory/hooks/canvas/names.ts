import type { Finding, StateName } from '../../types'
import type { Token } from '../docs/tokens'

const ROLES: Record<string, string> = {
  bg: 'Background',
  ink: 'Main text',
  'on-ink': 'Reversed text',
  muted: 'Quiet text',
  line: 'Lines',
  accent: 'Accent',
}

/** `on-accent` as a person says it: `On accent`. */
export const inWords = (name: string): string => {
  const words = name.replaceAll('-', ' ').trim()

  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** A size by its letters, as on a label in clothes: `xl`, `2xl`, `s`. */
const LABEL = /\b(?:\d*x+[sl]|[sml])\b/g

const LETTERS: Record<string, string> = { s: 'small', m: 'medium', l: 'large' }

/** Such a size in words: `xl` is `extra large`, and `2xl` `extra large 2`. */
const inLetters = (label: string): string => {
  const [, times = '', extra = '', size = ''] =
    /^(\d*)(x*)([sml])$/.exec(label) ?? []
  const more = Number(times || extra.length)

  return `${extra && 'extra '}${LETTERS[size]}${more > 1 ? ` ${more}` : ''}`
}

/** What a value is called, its size in words. */
const asValue = (own: string) => inWords(own.replace(LABEL, inLetters))

/** A colour by what it is for, and what is written on one by that one. */
const asColour = (own: string): string =>
  ROLES[own] ??
  (isOnColour(own)
    ? `Text on ${asColour(own.slice(3)).toLowerCase()}`
    : inWords(own))

/** What the colour is called that a colour for text is written on. */
export const groundName = (own: string) => asColour(own.slice(3))

/** Whether a colour is for text on another, by its name without its group. */
export const isOnColour = (own: string) => own.startsWith('on-')

/** What a token is called in the studio, without its group. */
export function nameOf({ name, group }: Token): string {
  const own = name.slice(group.length + 3)

  if (group === 'color') return asColour(own)

  // Its number says `Full`; the two stand side by side.
  return group === 'radius' && own === 'full' ? ROUNDEST : asValue(own)
}

/** What the roundest corner is called, beside its number. */
export const ROUNDEST = 'Round'

/** The same where it stands by itself: `Quiet text`, `Space 3`. */
export const spokenOf = (name: string): string =>
  name.startsWith('--color-')
    ? asColour(name.slice('--color-'.length))
    : asValue(name.replace(/^--/, ''))

/** The problem in a few words, where the critic gave none of its own. */
export const PROBLEMS: Record<Finding['area'], string> = {
  hierarchy: 'It is unclear what leads',
  spacing: 'The space is off',
  type: 'The text style is off',
  colour: 'The colours are off',
  consistency: 'Not alike everywhere',
  accessibility: 'Hard to use or read',
  flow: 'Hard to find the way',
}

/** A screen at a state, as a name over it. */
export const titleOf = (screen: string, state: StateName = 'default') =>
  state === 'default' ? inWords(screen) : `${inWords(screen)}, ${state}`

/** A length or a number as it is said wherever it stands: `21.6`, `Full`. */
export const amountSaid = (value: number, isCorner = false) =>
  isCorner && isRound(value) ? 'Full' : String(Math.round(value * 10) / 10)

/** From here on a corner is as round as it gets. */
const ROUND = 200

export const isRound = (length: number) => length >= ROUND

/** What is typed for a value: `Full`, as it is said, for the roundest. */
export const typedAs = (typed: string) =>
  /^\s*(?:full|round)\s*$/i.test(typed) ? '999px' : typed

/** So much of a text as has room, cut between words where that can be. */
export function shortened(text: string, most: number): string {
  if ([...text].length <= most) return text

  const part = [...text].slice(0, most).join('')
  // It doesn't end on a comma or on an article either.
  const end = part.search(/(?:[\s,.:;]+(?:an?|the))?[\s,.:;]+\S*$/i)

  return `${end > most / 3 ? part.slice(0, end) : part.trimEnd()}…`
}

export const px = (value: number) => `${Math.round(value * 10) / 10}px`

/** What a screen can look like, as a person says it. */
export const STATES: Record<StateName, string> = {
  default: 'As usual',
  empty: 'Empty',
  loading: 'Loading',
  error: 'Error',
}
