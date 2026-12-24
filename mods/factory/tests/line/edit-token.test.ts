import { describe, expect, test } from 'claude-code/testing'

import { earlierOf, whyNot } from '../../hooks/line/edit-token'

const ink = { name: '--color-ink', group: 'color', value: '#111' }
const gap = { name: '--space-2', group: 'space', value: '8px' }
const steps = { name: '--space-steps', group: 'space', value: '10' }
const font = { name: '--font-body', group: 'font', value: 'serif' }

describe('what a token may be set to', () => {
  test('a colour, however written', () => {
    for (const value of ['#fff', '#ffffff80', 'tomato', 'rgb(1 2 3)', 'oklch(0.5 0.1 20)', 'color-mix(in oklab, var(--color-a), white 10%)', 'var(--color-bg)', 'currentColor']) {
      expect(whyNot(ink, value)).toBeUndefined()
    }
  })

  test('nothing that is no colour, with what to type instead', () => {
    expect(whyNot(ink, 'bluish')).toBe(
      '“bluish” is not a colour. Type one like #2a1f1a, rgb(42 31 26) or tomato.',
    )
    expect(whyNot(ink, '2a1f1a')).toBe('Did you mean #2a1f1a?')
    expect(whyNot(ink, '#12345')).toContain('is not a colour')
  })

  test('nothing that would break the file', () => {
    for (const value of ['red; }', 'red}', '/* red', 'rgb(1', '"a']) {
      expect(whyNot(font, value)).toBe(
        'A value can’t hold ; { } or a comment, and closes every quote and bracket it opens.',
      )
    }
  })

  test('no length without its unit, unless it had none', () => {
    expect(whyNot(gap, '12')).toBe('Did you mean 12px?')
    expect(whyNot(gap, '0')).toBeUndefined()
    expect(whyNot(gap, '0.75rem')).toBeUndefined()
    expect(whyNot(steps, '12')).toBeUndefined()
  })

  test('not nothing, nor without end, nor unseen characters', () => {
    expect(whyNot(font, ' ')).toBe('Type a value first.')
    expect(whyNot(font, 'a'.repeat(501))).toContain('too long')
    expect(whyNot(font, 'a\u202eb')).toContain('can’t be seen')
  })
})

describe('the value a token had before', () => {
  const edits = [
    { name: '--color-ink', from: '#111', to: '#222' },
    { name: '--space-2', from: '8px', to: '9px' },
    { name: '--color-ink', from: '#222', to: '#333' },
  ]

  test('is that of the last change that still holds', () => {
    expect(earlierOf(edits, [{ ...ink, value: '#333' }, gap])).toEqual(edits[2])
    expect(earlierOf(edits, [{ ...ink, value: '#222' }, gap])).toEqual(edits[0])
    expect(earlierOf(edits, [{ ...ink, value: '#abc' }, gap])).toBeUndefined()
    expect(earlierOf([], [ink])).toBeUndefined()
  })
})
