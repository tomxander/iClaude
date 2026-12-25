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

/** What a token is called in the studio, without its group. */
export function nameOf({ name, group }: Token): string {
  const own = name.slice(group.length + 3)

  return (group === 'color' ? ROLES[own] : undefined) ?? inWords(own)
}

/** The same where it stands by itself: `Quiet text`, `Space 3`. */
export const spokenOf = (name: string): string =>
  ROLES[name.replace(/^--color-/, '')] ??
  inWords(name.replace(/^--(?:color-)?/, ''))

/** The problem in a few words, where the critic gave none of its own. */
export const PROBLEMS: Record<Finding['area'], string> = {
  hierarchy: 'It is unclear what leads',
  spacing: 'The space is off',
  type: 'The lettering is off',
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
