import { describe, expect, test } from 'claude-code/testing'

import type { Piece, PieceStyle } from '../../types'
import {
  lookWith,
  styleFor,
  tokenStep,
  tokenText,
  tokensFor,
  valueFor,
} from '../../hooks/checks/part-value'
import type { Kind } from '../../hooks/checks/part-value'
import { parseTokens } from '../../hooks/docs/tokens'

const { tokens } = parseTokens(`:root {
  --color-ink: #111; --color-line: #111; --color-accent: tomato;
  --text-m: 1rem; --text-title: clamp(1.5rem, 4vw, 2rem);
  --text-weight-bold: 700; --text-leading-body: 1.5; --text-tracking: -0.02em;
  --space-0: 0; --space-1: 4px; --space-2: 0.5rem; --space-same: 4px;
  --space-wide: var(--space-2); --radius-m: 12px;
}`)

const the = (name: string) => tokens.find(token => token.name === name)!
const given = (kind: Kind, typed: string | number, isText?: boolean) => {
  const read = valueFor(kind, typed, tokens, isText)

  return 'refused' in read ? read.refused : read.value
}

describe('a value typed for a setting', () => {
  test('is a number and its unit, in px without one', () => {
    for (const [kind, typed, value] of [
      ['size', '14', '14px'],
      ['size', ' 14 PX ', '14px'],
      ['size', '1.5rem', '1.5rem'],
      ['size', '1,25em', '1.25em'],
      ['space', '014.50', '14.5px'],
      ['space', '-0px', '--space-0'],
      ['corner', '50%', '50%'],
      ['corner', '0', '0'],
      ['around', '-8', '-8px'],
      ['leading', '24', '24px'],
      ['leading', '1.4', '1.4'],
      ['leading', '120%', '120%'],
      ['weight', '450', '450'],
      ['weight', 100, '100'],
      ['colour', 'rgb(300 0 0)', '#ff0000'],
      ['colour', 'teal', '#008080'],
      ['colour', '#0008', '#00000088'],
    ] as const) {
      expect(given(kind, typed), `${kind} ${typed}`).toBe(value)
    }
  })

  test('that a token has is that token, whatever unit it was typed in', () => {
    expect(given('space', '4')).toBe('--space-1')
    expect(given('space', '0.25rem')).toBe('--space-1')
    expect(given('around', '8px')).toBe('--space-2')
    expect(given('size', '16')).toBe('--text-m')
    expect(given('corner', '12')).toBe('--radius-m')
    expect(given('weight', '700')).toBe('--text-weight-bold')
    expect(given('leading', '1.5')).toBe('--text-leading-body')
    // By the name that is meant for it, where two have one colour.
    expect(given('colour', '#111111', true)).toBe('--color-ink')
    expect(given('colour', '#111', false)).toBe('--color-line')
    // A size that changes with the window is no one number.
    expect(given('size', '24')).toBe('24px')
  })

  test('is refused in plain words where it can not be', () => {
    expect(given('size', '')).toBe('Type a value first.')
    expect(given('size', 'big')).toBe('“big” is not a text size. Type one like 14 or 1.5rem.')
    expect(given('size', '0')).toBe('A text size can’t be less than 1.')
    expect(given('size', '5000')).toBe('“5000” is too large for a text size.')
    expect(given('space', '-1')).toBe('A space can’t be less than 0.')
    expect(given('space', '50%')).toContain('is not a space')
    expect(given('corner', '101%')).toContain('is too large')
    expect(given('leading', '0')).toContain('can’t be less than')
    for (const weight of ['0', '50', '950', '450.5', '400px', 'bold']) {
      expect(given('weight', weight), weight).toMatch(/^A weight is|is not a weight/)
    }
    expect(given('colour', 'ff0000')).toBe('Did you mean #ff0000?')
    expect(given('colour', 'bluish')).toContain('is not a colour')
    expect(given('size', '--space-1')).toBe('--space-1 is not a text size.')
    expect(given('size', '--text-weight-bold')).toBe('--text-weight-bold is not a text size.')
  })

  test('is never raw text', () => {
    for (const kind of ['size', 'weight', 'leading', 'space', 'around', 'corner', 'colour'] as const) {
      for (const typed of [
        '1px; color: red', '1px}', '1px"', '1px/**/', 'calc(1px + 2px)', 'var(--space-1)',
        '1e3px', '1px 2px', 'url(x)', '1px !important', '--x;', '<b>', 'NaN', '1vw', '\u202e1px',
      ]) {
        expect('refused' in valueFor(kind, typed, tokens), `${kind} ${typed}`).toBe(true)
      }
    }
  })

  test('is read on each side, and one that is wrong refuses all', () => {
    expect(
      styleFor({ padding: { left: '4', right: '5', top: null }, weight: 700, isHidden: false }, tokens),
    ).toEqual({
      style: {
        padding: { left: '--space-1', right: '5px', top: null },
        weight: '--text-weight-bold',
        isHidden: false,
      },
    })
    expect(styleFor({ size: '14', padding: { left: 'x' } }, tokens)).toMatchObject({ refused: expect.any(String) })
    expect(styleFor({ padding: { inline: '4' } } as PieceStyle, tokens)).toMatchObject({ refused: expect.any(String) })
  })

  test('has its tokens offered by kind', () => {
    const names = (kind: Kind) => tokensFor(kind, tokens).map(({ name }) => name)
    expect(names('size')).toEqual(['--text-m', '--text-title'])
    expect(names('weight')).toEqual(['--text-weight-bold'])
    expect(names('leading')).toEqual(['--text-leading-body'])
  })
})

describe('what a part looks like with it', () => {
  const piece: Piece = {
    at: 1, tag: 'p', kind: 'Text', name: 'x', in: -1, x: 0, y: 0, w: 200, h: 40,
    size: 16, leading: 24, weight: 400, padding: [1, 2, 3, 4], margin: [0, 0, 0, 0],
    radius: 0, corners: [0, 0, 0, 0],
  }
  const look = (style: PieceStyle) => lookWith(piece, style, tokens)

  test('is told in px', () => {
    expect(look({ padding: { left: '1rem' } })).toEqual({ padding: [1, 2, 3, 16] })
    expect(look({ padding: '--space-wide' })).toEqual({ padding: [8, 8, 8, 8] })
    expect(look({ radius: '50%' })).toEqual({ radius: 100, corners: [100, 100, 100, 100] })
    expect(look({ leading: '1.5' })).toEqual({ leading: 24 })
    expect(look({ size: '32' })).toEqual({ size: 32, leading: 48 })
    expect(look({ weight: '700', ink: 'tomato' })).toEqual({ weight: 700, ink: '#ff6347' })
    expect(look({ margin: { top: '-2em' } })).toEqual({ margin: [-32, 0, 0, 0] })
  })

  test('is not known where only a browser can tell', () => {
    expect(look({ size: '--text-title' })).toBeUndefined()
    expect(look({ size: '2em' })).toBeUndefined()
    expect(look({ padding: null })).toBeUndefined()
    expect(look({ padding: { left: null } })).toBeUndefined()
  })
})

describe('a token', () => {
  test('keeps the unit it has', () => {
    const text = (name: string, typed: string) => tokenText(the(name), typed, tokens)
    expect(text('--text-m', '15')).toBe('0.9375rem')
    expect(text('--text-m', '18px')).toBe('1.125rem')
    expect(text('--text-m', '2rem')).toBe('2rem')
    expect(text('--text-m', '0')).toBe('0rem')
    expect(text('--space-1', '5')).toBe('5px')
    expect(text('--space-1', '1rem')).toBe('16px')
    expect(text('--space-0', '3')).toBe('3px')
    // It stays tied to another where it comes to the same.
    expect(text('--space-wide', '8')).toBe('var(--space-2)')
    expect(text('--space-wide', '16')).toBe('1rem')
    // A plain number means px too for one that is worked out from the window.
    expect(text('--text-title', '30')).toBe('30px')
    // Whatever is no one length is as it was typed.
    expect(text('--text-title', 'clamp(1rem, 3vw, 2rem)')).toBe('clamp(1rem, 3vw, 2rem)')
    expect(text('--text-leading-body', '1.4')).toBe('1.4')
    expect(text('--color-ink', '#222')).toBe('#222')
    expect(text('--space-1', '10vw')).toBe('10vw')
  })

  test('goes by steps, and not under what means something', () => {
    const step = (name: string, by: number) => tokenStep(the(name), by, tokens)
    expect(step('--space-1', 1)).toBe('5px')
    expect(step('--text-m', -1)).toBe('0.9375rem')
    expect(step('--space-0', -1)).toBe('0')
    expect(step('--text-weight-bold', 3)).toBe('900')
    expect(step('--text-leading-body', -1)).toBe('1.4')
    expect(step('--text-title', 1)).toBeUndefined()
    expect(step('--color-ink', 1)).toBeUndefined()
    expect(tokenStep({ name: '--space-pull', group: 'space', value: '-4px' }, -1, tokens)).toBe('-5px')
  })
})
