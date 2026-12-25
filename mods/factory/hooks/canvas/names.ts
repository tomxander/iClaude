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

export const AREAS: Record<Finding['area'], string> = {
  hierarchy: 'What leads',
  spacing: 'Spacing',
  type: 'Type',
  colour: 'Colour',
  consistency: 'Consistency',
  accessibility: 'Ease of use',
  flow: 'Flow',
}

/** A screen at a state, as a name over it. */
export const titleOf = (screen: string, state: StateName = 'default') =>
  state === 'default' ? inWords(screen) : `${inWords(screen)}, ${state}`

export const px = (value: number) => `${Math.round(value * 10) / 10}px`
