import { describe, expect, test } from 'claude-code/testing'

import { tokenFor, tokenStep } from '../../hooks/checks/part-value'
import { amountIn, broughtTo, rangeOf } from '../../hooks/checks/token-sum'
import { whyNot } from '../../hooks/checks/token-value'
import { notesIn, parseTokens } from '../../hooks/docs/tokens'
import type { Token } from '../../hooks/docs/tokens'

const PHONE = { across: 390, down: 844 }
const LAPTOP = { across: 1440, down: 900 }

const tokensIn = (inner: string) => parseTokens(`:root { ${inner} }`).tokens
const oneIn = (inner: string): [Token, Token[]] => {
  const tokens = tokensIn(inner)

  return [tokens.at(-1)!, tokens]
}

describe('what a value that is worked out comes to', () => {
  test('is another on a phone than on a laptop', () => {
    const [token, tokens] = oneIn('--text-l: clamp(1rem, 5vw, 2rem)')

    expect(amountIn(token, tokens, PHONE)).toMatchObject({ amount: 19.5 })
    expect(amountIn(token, tokens, LAPTOP)).toMatchObject({ amount: 32 })
    expect(rangeOf(token, tokens)).toEqual({ from: 16, to: 32 })
  })

  test('has no range where the window has no part in it', () => {
    const [token, tokens] = oneIn('--space-1: 4px; --space-2: calc(var(--space-1) * 2)')

    expect(amountIn(token, tokens, PHONE)).toMatchObject({ amount: 8 })
    expect(rangeOf(token, tokens)).toBe(undefined)
  })

  test('is nothing for a word', () => {
    const [token, tokens] = oneIn('--text-l: larger')

    expect(amountIn(token, tokens, PHONE)).toBe(undefined)
    expect(tokenStep(token, 1, tokens, PHONE)).toBe(undefined)
  })
})

describe('a value brought to a number', () => {
  for (const [inner, to, written] of [
    [
      '--text-l: clamp(1rem, 5vw, 2rem)',
      39,
      'clamp(2rem, 10vw, 4rem)',
    ],
    ['--space-l: calc(10px + 1vw)', 27.8, 'calc(20px + 2vw)'],
    [
      '--space-1: 4px; --space-2: calc(var(--space-1) + 4px)',
      16,
      'calc(calc(var(--space-1) * 2) + 8px)',
    ],
    ['--space-l: 8px 16px', 32, '16px 32px'],
    ['--radius-l: calc(10px + 1vw)', 0, 'calc(calc(10px + 1vw) * 0)'],
    ['--space-l: calc(10vw - 39px)', 5, 'calc(10vw - 34px)'],
    ['--space-l: clamp(1px, 10vw - 38px, 90px)', 5, 'calc(clamp(1px, 10vw - 38px, 90px) + 4px)'],
  ] as const) {
    test(`${inner} to ${to}`, () => {
      const [token, tokens] = oneIn(inner)
      const value = broughtTo(token, to, tokens, PHONE)!

      expect(value).toBe(written)
      expect(whyNot(token, value, tokens)).toBe(undefined)
    })
  }

  test('there and back again it comes to what it was', () => {
    const [token, tokens] = oneIn('--text-l: clamp(1.75rem, 8.7vw, 2.125rem)')
    let value = token.value

    for (const by of [1, 1, 1, -1, -1, -1]) {
      value = tokenStep({ ...token, value }, by, tokens, PHONE)!
      expect(whyNot(token, value, tokens)).toBe(undefined)
    }

    const its = amountIn({ ...token, value }, tokens, PHONE)!
    expect(Math.abs(its.amount - 33.93)).toBeLessThan(0.05)
  })

  test('a name that is made larger twice has one factor', () => {
    const [token, tokens] = oneIn(
      '--space-1: calc(1vw + 4px); --space-2: var(--space-1)',
    )
    const once = broughtTo(token, 15.8, tokens, PHONE)!
    const twice = broughtTo({ ...token, value: once }, 31.6, tokens, PHONE)

    expect(once).toBe('calc(var(--space-1) * 2)')
    expect(twice).toBe('calc(var(--space-1) * 4)')
  })
})

describe('what is typed for one', () => {
  const [token, tokens] = oneIn('--text-l: clamp(1rem, 5vw, 2rem)')

  for (const [typed, value] of [
    ['39', 'clamp(2rem, 10vw, 4rem)'],
    ['39px', 'clamp(2rem, 10vw, 4rem)'],
    ['clamp(1rem, 6vw, 3rem)', 'clamp(1rem, 6vw, 3rem)'],
  ] as const) {
    test(typed, () => {
      expect(tokenFor(token, typed, tokens, PHONE)).toEqual({ value })
    })
  }

  test('nothing is too small to be read', () => {
    expect('refused' in tokenFor(token, '0', tokens, PHONE)).toBe(true)
  })
})

describe('what the file says a value is for', () => {
  test('is the comment behind it, where that is plain words', () => {
    const notes = notesIn(`:root {
  --space-turn: 104px; /* the back and next cards */
  --space-a: 4px; /* var(--space-b) */
  --space-b: 4px;
  /* of the next one */
  --space-c: 4px;
}`)

    expect([...notes]).toEqual([['--space-turn', 'The back and next cards']])
  })
})

/** Pressed so often, all in one run or each by itself, as the file has it. */
function pressed(
  inner: string,
  bys: number[],
  at = PHONE,
  isRun = true,
): { values: string[]; amounts: number[] } {
  const [token, tokens] = oneIn(inner)
  let value = token.value
  const values: string[] = []

  for (const by of bys) {
    const first = isRun ? token.value : value
    const next = tokenStep({ ...token, value }, by, tokens, at, first)!

    // What is aimed at is what is written, for the next press to go on from.
    if (next !== value) {
      expect(tokenFor({ ...token, value }, next, tokens)).toEqual({ value: next })
    }
    value = next
    values.push(value)
  }

  return {
    values,
    amounts: values.map(
      each => amountIn({ ...token, value: each }, tokens, at)!.amount,
    ),
  }
}

const times = (count: number, by: number) => Array<number>(count).fill(by)

describe('plus and minus on what is worked out', () => {
  for (const isRun of [true, false]) {
    const how = isRun ? 'in one run' : 'one by one'

    for (const [inner, at, least] of [
      ['--text-x: calc(1rem + 0.5vw)', LAPTOP, 1],
      ['--text-x: clamp(1rem, 5vw, 2rem)', PHONE, 1],
      ['--text-line: calc(1 + 0.5)', PHONE, 0.1],
      ['--space-x: clamp(1px, 0.5vw, 8px)', PHONE, 0],
      ['--space-x: 5vw', PHONE, 0],
      ['--space-x: 0 2vw', PHONE, 0],
      ['--space-x: calc(1vw + 1px)', PHONE, 0],
      ['--space-x: calc(10vw - 39px)', LAPTOP, 0],
      ['--radius-x: 8px 16px / 4px', PHONE, 0],
    ] as const) {
      test(`${inner} stops at its least, ${how}`, () => {
        const { amounts } = pressed(inner, times(130, -1), at, isRun)

        expect(Math.abs(amounts.at(-1)! - least)).toBeLessThan(0.05)
        expect(Math.min(...amounts)).toBeGreaterThan(least - 0.05)
      })
    }

    test(`from nothing it grows again as it was, ${how}`, () => {
      const down = times(9, -1)
      const { values, amounts } = pressed(
        '--space-x: 0 2vw',
        [...down, ...times(8, 1)],
        PHONE,
        isRun,
      )

      expect(amounts[8]).toBe(0)
      expect(Math.abs(amounts.at(-1)! - 8)).toBeLessThan(0.05)
      expect(values.at(-1)).toMatch(/^0 [\d.]+vw$/)
    })
  }

  for (const inner of [
    '--space-x: clamp(1rem, 5vw, 2rem)',
    '--space-x: calc(10px + 1vw)',
    '--text-line: calc(1 + 0.5)',
    '--space-1: 8px; --space-x: var(--space-1)',
    '--space-1: 8px 16px; --space-x: var(--space-1)',
    '--space-x: 0 0',
    '--space-x: -16px 16px',
  ]) {
    test(`there and back in one run, ${inner} is just what it was`, () => {
      const [{ value }] = oneIn(inner)
      const { values } = pressed(inner, [...times(12, 1), ...times(12, -1)])

      expect(values[0]).not.toBe(value)
      expect(values.at(-1)).toBe(value)
    })
  }

  test('what is next to nothing here does not run away elsewhere', () => {
    const inner = '--space-x: calc(10vw - 39px)'
    const [token, tokens] = oneIn(inner)
    const { values } = pressed(inner, times(3, 1), PHONE, false)

    expect(values.at(-1)).toBe('calc(10vw - 36px)')
    expect(
      amountIn({ ...token, value: values.at(-1)! }, tokens, LAPTOP),
    ).toMatchObject({ amount: 108 })
    expect(tokenFor({ ...token, value: 'calc(10vw - 37px)' }, '40', tokens, PHONE)).toEqual({
      value: 'calc(10vw + 1px)',
    })
  })

  test('a sum without a unit has one factor, however often it is pressed', () => {
    const { values } = pressed('--text-line: calc(1 + 0.5)', times(60, 1), PHONE, false)

    expect(values.at(-1)).toMatch(/^calc\(calc\(1 \+ 0\.5\) \* [\d.]+\)$/)
  })

  test('a name that holds several lengths is written as those', () => {
    const inner = '--space-2: 8px 16px; --space-x: var(--space-2)'
    const [token, tokens] = oneIn(inner)

    expect(tokenStep(token, 1, tokens, PHONE)).toBe('8.5px 17px')
    expect(tokenFor(token, '32', tokens, PHONE)).toEqual({ value: '16px 32px' })
  })

  test('a corner is no rounder than all of it', () => {
    const [token, tokens] = oneIn('--radius-x: 50%')
    const { amounts } = pressed('--radius-x: 50%', times(60, 1))

    expect(amounts.at(-1)).toBe(100)
    expect('refused' in tokenFor(token, '150', tokens, PHONE)).toBe(true)
  })

  test('a width in letters goes by whole ones', () => {
    expect(pressed('--space-x: 65ch', [1]).values).toEqual(['66ch'])
  })
})

describe('a value in several lines or with a comment', () => {
  for (const value of [
    'clamp(\n    1rem,\n    5vw,\n    2rem\n  )',
    'clamp(1rem, 5vw, /* most */ 2rem)',
  ]) {
    test(value, () => {
      const [token, tokens] = oneIn(`--space-x: ${value}`)

      expect(token.value).toBe(value)
      expect(tokenFor(token, '39', tokens, PHONE)).toEqual({
        value: 'clamp(2rem, 10vw, 4rem)',
      })
      // As it is now it can stay, though no one could type it.
      expect(tokenFor(token, '19.5', tokens, PHONE)).toEqual({ value })
      expect(tokenFor(token, value, tokens)).toEqual({ value })

      const { values } = pressed(`--space-x: ${value}`, [1, -1])

      expect(values).toEqual([
        'clamp(1.05128rem, 5.25641vw, 2.10256rem)',
        'clamp(1rem, 5vw, 2rem)',
      ])
    })
  }
})

describe('a number typed alone for a share', () => {
  for (const [inner, typed, value] of [
    ['--text-line-x: 150%', '1.6', '160%'],
    ['--text-line-x: 150%', '140', '140%'],
    ['--text-line-x: 150%', '24', '24px'],
    ['--text-line-x: 1.5', '24', '24px'],
    ['--text-line-x: 1.5', '1.6', '1.6'],
    ['--text-line-x: calc(1 + 0.5)', '24', '24px'],
    ['--text-x: 1.2em', '1.5', '1.5em'],
    ['--text-x: 1.2em', '20', '20px'],
    ['--space-x: 65ch', '40', '40ch'],
    ['--text-tracking-x: 0.02em', '0.1', '0.1em'],
    ['--text-tracking-x: 0.02em', '2', '2px'],
  ] as const) {
    test(`${typed} beside ${inner}`, () => {
      const [token, tokens] = oneIn(inner)

      expect(tokenFor(token, typed, tokens, PHONE)).toEqual({ value })
      expect(tokenFor(token, value, tokens)).toEqual({ value })
    })
  }
})
