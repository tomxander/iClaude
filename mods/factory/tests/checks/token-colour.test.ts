import { describe, expect, test } from 'claude-code/testing'

import {
  coloursIn,
  hexOf,
  lengthAt,
  lengthIn,
  resolved,
  shadowIn,
} from '../../hooks/checks/token-colour'
import { parseTokens } from '../../hooks/docs/tokens'

const tokensOf = (css: string) => parseTokens(`:root{${css}}`).tokens
const valueOf = (css: string, value: string) => resolved(value, tokensOf(css))
const colours = (css: string) => coloursIn(tokensOf(css))
const colour = (css: string, name: string) =>
  colours(css).find(each => each.token.name === `--color-${name}`)!

const near = (actual: number | undefined, expected: number, by = 0.05) =>
  expect(Math.abs((actual ?? NaN) - expected) < by).toBe(true)

const hexIn = (value: string) => {
  const { solid } = colour(`--color-bg: #fff; --color-a: ${value}`, 'a')

  return solid && hexOf(solid)
}

describe('a value with what it refers to', () => {
  test('is followed through other tokens and fallbacks', () => {
    expect(valueOf('--color-a: #123; --color-b: var(--color-a)', 'var(--color-b)')).toBe('#123')
    expect(valueOf('', 'var(--color-x, #456)')).toBe('#456')
    expect(valueOf('--space-1: 4px', '0 var(--space-1) var(--space-9, var(--space-1))')).toBe('0 4px 4px')
  })

  test('is nothing where it leads nowhere, in a ring, or without end', () => {
    expect(valueOf('', 'var(--color-x)')).toBeUndefined()
    expect(valueOf('--color-a: var(--color-b); --color-b: var(--color-a)', 'var(--color-a)')).toBeUndefined()
    const doubling = Array.from(
      { length: 40 },
      (_, i) => `--font-${i}: var(--font-${i + 1}) var(--font-${i + 1})`,
    ).join(';')
    expect(valueOf(`${doubling}; --font-40: a`, 'var(--font-0)')).toBeUndefined()
  })
})

describe('the colours of a design', () => {
  test('are read however CSS writes them', () => {
    expect(hexIn('#ABC')).toBe('#aabbcc')
    expect(hexIn('rgb(10 20 30)')).toBe('#0a141e')
    expect(hexIn('hsl(0, 100%, 50%)')).toBe('#ff0000')
    expect(hexIn('hsl(0.5turn 100% 25%)')).toBe('#008080')
    expect(hexIn('Tomato')).toBe('#ff6347')
    expect(hexIn('oklch(1 0 0)')).toBe('#ffffff')
    expect(hexIn('oklch(62.8% 0.2577 29.23)')).toBe('#ff0000')
    expect(hexIn('oklab(0 0 0)')).toBe('#000000')
    expect(hexIn('rgb(0 0 0 / 50%)')).toBe('#808080')
    expect(hexIn('color-mix(in srgb, red, blue)')).toBeUndefined()
    expect(hexIn('bluish')).toBeUndefined()
  })

  test('text is measured on the background, and on what it is named for', () => {
    const css = '--color-bg: #fff; --color-ink: #767676; --color-accent: #000; --color-on-accent: #fff; --color-on-accent-muted: #777'
    near(colour(css, 'ink').ratio, 4.54)
    expect(colour(css, 'ink')).toMatchObject({ isText: true, on: 'bg', fails: false })
    near(colour(css, 'on-accent').ratio, 21)
    expect(colour(css, 'on-accent').on).toBe('accent')
    expect(colour(css, 'on-accent-muted').on).toBe('accent')
  })

  test('only a colour for text fails AA', () => {
    const css = '--color-bg: #fff; --color-ink: #bbb; --color-line: #eee; --color-surface: #fff; --color-accent: #ff0; --color-ink-inverse: #fff; --color-deep-ink: #eee; --color-on-line: #fff'
    expect(colours(css).filter(({ fails }) => fails).map(({ token }) => token.name)).toEqual([
      '--color-ink',
      '--color-on-line',
    ])
    near(colour(css, 'line').ratio, 1.16)
    expect(colour(css, 'bg').ratio).toBeUndefined()
  })

  test('with nothing to be measured on there is no ratio', () => {
    expect(colour('--color-ink: #111', 'ink').ratio).toBeUndefined()
    expect(colour('--color-bg: #fff; --color-on-dark: #fff', 'on-dark')).toMatchObject({ fails: false })
    expect(colour('--color-bg: #fff; --color-on-dark: #fff', 'on-dark').ratio).toBeUndefined()
  })
})

describe('lengths and shadows', () => {
  test('in px, where they are one length', () => {
    const tokens = tokensOf('--space-1: 1.5rem')
    expect(lengthIn('12px', tokens)).toBe(12)
    expect(lengthIn('var(--space-1)', tokens)).toBe(24)
    expect(lengthIn('0', tokens)).toBe(0)
    for (const value of ['50%', '10', 'calc(1px + 2px)', '1px 2px', '2em', '']) {
      expect(lengthIn(value, tokens)).toBeUndefined()
    }
  })

  test('as they are now, where the window says how long', () => {
    const phone = { across: 390, down: 844 }
    const tokens = tokensOf('--space-1: 8px')
    for (const [value, length] of Object.entries({
      '12px': 12, '1.5rem': 24, '10vw': 39, 'clamp(1rem, 10vw, 2rem)': 32,
      'clamp(1rem, 2vw + 1rem, 2rem)': 23.8, 'min(100vw, 400px)': 390,
      'max(1px, 2px, 3px)': 3, 'calc(2 * var(--space-1) - 4px / 2)': 14, '-4px': -4,
    })) {
      near(lengthAt(value, tokens, phone), length, 0.001)
    }
    for (const value of ['auto', '50%', '10px 4px', 'calc(', 'clamp(1px, 2px)', '']) {
      expect(lengthAt(value, tokens, phone), value).toBeUndefined()
    }
  })

  test('a shadow in its layers, or nothing where one can’t be read', () => {
    expect(shadowIn('0 4px 12px 2px rgb(0 0 0 / .2), 0 1px 0 #000', [])).toEqual([
      { x: 0, y: 4, blur: 12, spread: 2, colour: { rgb: [0, 0, 0], alpha: 0.2 } },
      { x: 0, y: 1, blur: 0, spread: 0, colour: { rgb: [0, 0, 0], alpha: 1 } },
    ])
    expect(shadowIn('none', [])).toEqual([])
    expect(shadowIn('inset 0 1px 2px #000', [])).toBeUndefined()
    expect(shadowIn('0 0 0 3px "></svg>', [])).toBeUndefined()
  })
})
