import { describe, expect, test } from 'claude-code/testing'

import { nameOf, spokenOf } from '../../hooks/canvas/names'
import type { Token } from '../../hooks/docs/tokens'

const called = (name: string, group: string) =>
  nameOf({ name, group } as unknown as Token)

describe('what a token is called', () => {
  for (const [name, group, said] of [
    ['--space-xs', 'space', 'XS'],
    ['--space-xl', 'space', 'XL'],
    ['--text-2xl', 'text', '2XL'],
    ['--radius-full', 'radius', 'Round'],
    ['--color-on-accent', 'color', 'Text on accent'],
    ['--color-on-accent-deep', 'color', 'Text on accent deep'],
  ] as const) {
    test(`${name} is ${said}`, () => {
      expect(called(name, group)).toBe(said)
    })
  }

  test('and the same where it stands by itself', () => {
    expect(spokenOf('--color-on-accent')).toBe('Text on accent')
    expect(spokenOf('--space-xl')).toBe('Space XL')
  })
})
