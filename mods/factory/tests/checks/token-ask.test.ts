import { describe, expect, test } from 'claude-code/testing'

import { questionOf } from '../../hooks/checks/token-ask'

const tokens = [
  { name: '--color-ink', group: 'color', value: 'rgb(42 31 26)' },
  { name: '--space-1', group: 'space', value: '4px' },
  { name: '--space-2', group: 'space', value: 'calc(var(--space-1) * 2)' },
]
const [ink, , gap] = tokens as [(typeof tokens)[0], unknown, (typeof tokens)[0]]

describe('what a browser is asked of a value', () => {
  test('whether a property that such a token serves takes it', () => {
    const served: [group: string, property: string][] = [
      ['color', 'color'],
      ['font', 'font-family'],
      ['text', 'font-size'],
      ['text', 'line-height'],
      ['text', 'letter-spacing'],
      ['text', 'font-weight'],
      ['space', 'padding'],
      ['space', 'max-width'],
      ['space', 'grid-template-columns'],
      ['radius', 'border-radius'],
      ['shadow', 'box-shadow'],
      ['motion', 'transition'],
      ['motion', 'scale'],
    ]

    for (const [group, property] of served) {
      const asked = questionOf({ name: `--${group}-x`, group, value: '0' }, '8px * 2', [])

      expect(asked?.value).toBe('8px * 2')
      expect(asked?.properties, group).toContain(property)
    }
  })

  test('nothing of a token of no known kind', () => {
    expect(
      questionOf({ name: '--z-top', group: 'z', value: '10' }, '11', []),
    ).toBeUndefined()
  })

  test('with every var() as the tokens have it, the changed one as it will be', () => {
    expect(questionOf(gap, 'var(--space-1) var(--space-gone, 1rem)', tokens)?.value).toBe('4px 1rem')
    expect(
      questionOf(tokens[1]!, '6px', tokens)?.value,
    ).toBe('6px')
    expect(
      questionOf(
        { name: '--shadow-card', group: 'shadow', value: 'none' },
        '0 1px 2px color-mix(in srgb, var(--color-ink) 20%, transparent)',
        tokens,
      )?.value,
    ).toBe('0 1px 2px color-mix(in srgb, rgb(42 31 26) 20%, transparent)')
  })

  test('nothing where a var() leads nowhere: a browser would say yes to anything', () => {
    expect(questionOf(gap, 'var(--space-gone)', tokens)).toBeUndefined()
    expect(questionOf(gap, 'calc(var(--space-1) + var(--space-gone))', tokens)).toBeUndefined()
  })

  test('without the mark of weight, which is no part of the value', () => {
    expect(questionOf(ink, 'red !important', tokens)?.value).toBe('red')
    expect(questionOf(ink, 'red ! IMPORTANT ', tokens)?.value).toBe('red')
  })
})
