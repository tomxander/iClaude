import { describe, expect, test } from 'claude-code/testing'

import { whyNot } from '../../hooks/checks/token-value'
import { earlierOf } from '../../hooks/line/edit-token'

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

describe('a size, a shadow or a time that a browser would drop', () => {
  const rem = { name: '--text-m', group: 'text', value: '1.0625rem' }
  const lead = { name: '--text-lead', group: 'text', value: '1.5' }
  const round = { name: '--radius-m', group: 'radius', value: '6px' }
  const card = { name: '--shadow-card', group: 'shadow', value: '0 1px 2px #0003' }
  const quick = { name: '--motion-quick', group: 'motion', value: '120ms ease' }
  const time = { name: '--motion-time', group: 'motion', value: '120ms' }

  const meant: [typeof gap, string, string][] = [
    [gap, '1,5rem', '1.5rem'],
    [gap, '16 px', '16px'],
    [gap, '1,5 rem', '1.5rem'],
    [rem, '1.5', '1.5rem'],
    [rem, '18', '18px'],
    [gap, 'calc(1rem+4px)', 'calc(1rem + 4px)'],
    [card, '0 2 8 #0003', '0 2px 8px #0003'],
    [card, '0 1,5px 4px #0003', '0 1.5px 4px #0003'],
    [time, '200', '200ms'],
    [time, '0,2s', '0.2s'],
    [lead, '1,4', '1.4'],
  ]

  for (const [token, typed, right] of meant) {
    test(`${token.group}: ${typed} has ${right} suggested`, () => {
      expect(whyNot(token, typed)).toBe(`Did you mean ${right}?`)
      expect(whyNot(token, right)).toBeUndefined()
    })
  }

  test('nonsense is refused with one to go by', () => {
    expect(whyNot(gap, '4xp')).toBe('“4xp” is not a size. Type one like 16px or 1.5rem.')
    expect(whyNot(rem, '16xp')).toContain('is not a size')
    expect(whyNot(round, '-4px')).toContain('is not a size')
    expect(whyNot(card, '4')).toBe('“4” is not a shadow. Type one like 0 2px 8px #0003, or none.')
    expect(whyNot(card, '0 1px 2px #abcde')).toContain('is not a shadow')
    expect(whyNot(card, '0 1px -2px #000')).toContain('is not a shadow')
    expect(whyNot(time, '4px')).toContain('is not a time')
  })

  test('so is a word that says nothing there', () => {
    for (const [token, what] of [[gap, 'a size'], [rem, 'a size'], [round, 'a size'], [card, 'a shadow'], [time, 'a time']] as const) {
      for (const word of ['banana', 'big', 'medium-ish']) {
        expect(whyNot(token, word)).toContain(`“${word}” is not ${what}. Type one like`)
      }
      expect(whyNot(token, 'inherit')).toBeUndefined()
    }
  })

  test('all that a browser takes is let through', () => {
    for (const value of ['0', '-4px', '4px 8px', '2%', '.5em', '2dvh', 'clamp(1rem, 2vw + 4px, 3rem)', 'calc(100% - 2 * 8px)', 'max(8px, 1em)']) {
      expect(whyNot(gap, value)).toBeUndefined()
    }
    expect(whyNot(round, '50% / 20px 4px')).toBeUndefined()
    for (const value of ['none', 'inset 0 1px 0 #fff, 0 8px 24px rgb(0 0 0 / .2)', '0 1px #000', 'rgba(0,0,0,.2) 0 1px 2px 1px']) {
      expect(whyNot(card, value)).toBeUndefined()
    }
  })

  test('a value of another kind is not judged by its name', () => {
    expect(whyNot(quick, '0.2s linear')).toBeUndefined()
    expect(whyNot({ ...rem, value: 'uppercase' }, 'lowercase')).toBeUndefined()
  })

  test('what it refers to is there, of its kind, and does not lead back', () => {
    const tokens = [ink, gap, { name: '--color-text', group: 'color', value: 'var(--color-ink)' }]
    expect(whyNot(ink, 'var(--color-ink)', tokens)).toBe('A value can’t be made of itself.')
    expect(whyNot(ink, 'var(--color-text)', tokens)).toBe('--color-text is made of --color-ink already, so neither would have a value.')
    expect(whyNot(ink, 'var(--color-gone)', tokens)).toBe('There is no --color-gone in the design.')
    expect(whyNot(ink, 'var(--color-gone, red)', tokens)).toBeUndefined()
    expect(whyNot(ink, 'var(--space-2)', tokens)).toContain('is not a colour')
    expect(whyNot(gap, 'var(--color-ink)', tokens)).toContain('is not a size')
    expect(whyNot(gap, 'calc(var(--space-1) * 2)', [...tokens, { name: '--space-1', group: 'space', value: '4px' }])).toBeUndefined()
  })

  test('the name of a token alone is taken for its var()', () => {
    const tokens = [ink, gap, { name: '--color-bg', group: 'color', value: '#fff' }]
    expect(whyNot(ink, '--color-bg', tokens)).toBe('Did you mean var(--color-bg)?')
    expect(whyNot(gap, '--color-bg', tokens)).toBe('Did you mean var(--color-bg)?')
    expect(whyNot(ink, '--color-gone', tokens)).toBe('There is no --color-gone in the design.')
    expect(whyNot(ink, '--color-ink', tokens)).toBe('A value can’t be made of itself.')
    expect(whyNot(font, '--font-head')).toBe('Did you mean var(--font-head)?')
  })

  test('nor is a colour that only looks like one', () => {
    expect(whyNot(ink, 'rgb(banana)')).toContain('is not a colour')
    expect(whyNot(ink, 'rgb(1 2)')).toContain('is not a colour')
    expect(whyNot(ink, 'rgb(from red r g b)')).toBeUndefined()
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
