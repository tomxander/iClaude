import { describe, expect, test } from 'claude-code/testing'

import {
  heldIn,
  ignoredIn,
  ignoredTold,
  questionOf,
  questionsOf,
} from '../../hooks/checks/token-ask'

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

  test('a --font-* is asked about as a family alone', () => {
    const font = { name: '--font-body', group: 'font', value: 'Georgia, serif' }

    expect(questionOf(font, '12px', [font])).toEqual({
      value: '12px',
      properties: ['font-family'],
    })
  })
})

describe('the values of the person’s own that the file still holds', () => {
  const now = [
    { name: '--color-ink', group: 'color', value: '#222' },
    { name: '--space-1', group: 'space', value: '4px' },
    { name: '--space-2', group: 'space', value: '8px * 2' },
    { name: '--space-3', group: 'space', value: '20px' },
  ]
  const edits = [
    { name: '--space-2', from: '8px', to: '12px' },
    { name: '--space-2', from: '12px', to: '8px * 2' },
    { name: '--space-1', from: '4px', to: '6px' },
    { name: '--space-3', from: '16px', to: '20px' },
    { name: '--color-ink', from: '#111', to: '#222' },
    { name: '--color-ink', from: '#222', to: '#333' },
  ]

  test('each with what the token had before any change, the last change first', () => {
    const held = heldIn(edits, now)

    // --space-1 was put back by another hand, and --color-ink holds an
    // earlier value of theirs.
    expect(held.map(({ name }) => name)).toEqual(['--color-ink', '--space-3', '--space-2'])
    expect(held.map(({ to, from }) => [to.value, from?.value])).toEqual([
      ['#222', '#111'],
      ['20px', '16px'],
      ['8px * 2', '8px'],
    ])
    expect(questionsOf(held).map(({ value }) => value)).toEqual([
      '#222', '#111', '20px', '16px', '8px * 2', '8px',
    ])
    expect(heldIn([], now)).toEqual([])
  })

  test('one is ignored where no property takes it, and one took what was there', () => {
    const held = heldIn(edits, now)

    expect(ignoredIn(held, [true, true, true, true, false, true])).toEqual(['--space-2'])
    // Its own value refused too: it holds a part of a declaration.
    expect(ignoredIn(held, [true, true, true, true, false, false])).toEqual([])
    // Not answered, of which nothing is claimed; an answer to the first alone.
    expect(ignoredIn(held, [])).toEqual([])
    expect(ignoredIn(held, [false])).toEqual(['--color-ink'])
    expect(ignoredIn(held, [false, true, false, true, false, true])).toEqual([
      '--color-ink', '--space-3', '--space-2',
    ])
  })

  test('a first value typed back is the design’s own, and nothing is asked of it', () => {
    const weight = { name: '--font-weight-bold', group: 'font', value: '700' }
    const back = [
      { name: '--font-weight-bold', from: '700', to: '800' },
      { name: '--font-weight-bold', from: '800', to: '700' },
    ]

    expect(heldIn(back, [weight])).toEqual([])
    expect(ignoredIn(heldIn(back, [weight]), [false, false])).toEqual([])
    // While it holds the other value it is asked about, with its own.
    expect(
      heldIn(back.slice(0, 1), [{ ...weight, value: '800' }]).map(({ to, from }) => [
        to.value,
        from?.value,
      ]),
    ).toEqual([['800', '700']])
  })

  test('as the person is told of them', () => {
    expect(ignoredTold([])).toBeUndefined()
    expect(ignoredTold(['--space-2'])).toBe(
      'A browser ignores the value you gave --space-2, so what uses it falls back to its default.',
    )
    expect(ignoredTold(['--a', '--b', '--c'])).toBe(
      'A browser ignores the values you gave --a, --b and --c, so what uses them falls back to its default.',
    )
  })
})
