import { describe, expect, test } from 'claude-code/testing'

import { whyNot } from '../../hooks/checks/token-value'
import { GOOD_VALUES, SLIPS } from '../fixtures/token-values'

const others = [
  { name: '--color-ink', group: 'color', value: 'rgb(42 31 26)' },
  { name: '--space-1', group: 'space', value: '4px' },
]
const tokenOf = (name: string, value: string) => ({
  name,
  value,
  group: name.split('-')[2]!,
})

describe('a value that a browser takes for the token', () => {
  for (const [name, present, typed] of GOOD_VALUES) {
    test(`${name}, ${present}: ${typed}`, () => {
      expect(whyNot(tokenOf(name, present), typed, others)).toBeUndefined()
    })
  }

  test('a colour that is mixed of a token written as rgb() is one', () => {
    const typed =
      '0 2px 8px color-mix(in srgb, var(--color-ink) 20%, transparent)'
    expect(
      whyNot(tokenOf('--shadow-card', '0 1px 2px #0003'), typed, others),
    ).toBeUndefined()
  })
})

describe('a value that a browser would drop for the token', () => {
  for (const [name, present, typed, right] of SLIPS) {
    test(`${name}, ${present}: ${typed}`, () => {
      const why = whyNot(tokenOf(name, present), typed, others)

      if (right === undefined) {
        expect(why).toContain(' is not ')
      } else {
        expect(why).toBe(`Did you mean ${right}?`)
        expect(whyNot(tokenOf(name, present), right, others)).toBeUndefined()
      }
    })
  }
})
