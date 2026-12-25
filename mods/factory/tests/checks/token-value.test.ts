import { describe, expect, test } from 'claude-code/testing'

import { WORDS, whyNot } from '../../hooks/checks/token-value'
import {
  GOOD_VALUES,
  MANY,
  NO_COLOUR,
  ONLY_A_BROWSER,
  SLIPS,
} from '../fixtures/token-values'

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
        // Nor is what is given as an example one that would be refused.
        const like = /Type one like (.+?)(?: or (.+?))?(?:, or none)?\.$/.exec(why!)!
        for (const each of like.slice(1).filter(Boolean)) {
          expect(whyNot(tokenOf(name, present), each, others)).toBeUndefined()
        }
      } else {
        expect(why).toBe(`Did you mean ${right}?`)
        expect(whyNot(tokenOf(name, present), right, others)).toBeUndefined()
      }
    })
  }
})

describe('a value of a form that is left to the browser', () => {
  for (const [name, present, typed] of ONLY_A_BROWSER) {
    test(`${name}, ${present}: ${typed}`, () => {
      expect(whyNot(tokenOf(name, present), typed, others)).toBeUndefined()
    })
  }
})

/** Its numbers as anyone means them: a comma between two digits is a decimal one. */
const numbersIn = (value: string) =>
  [
    ...value
      .replace(/\([^()]*\)/g, inner => inner.replaceAll(',', ' ; '))
      .replace(/(^|\s)([-+]?\d+),(?=\d)/g, '$1$2.')
      .matchAll(/#[\da-f]+|(?:\d*\.)?\d+/gi),
  ].map(([each]) => (each.startsWith('#') ? each : Number(each)))

const layersIn = (value: string) =>
  value
    .replace(/\([^()]*\)/g, '')
    .replace(/(^|\s)([-+]?\d+),(?=\d)/g, '$1$2.')
    .split(',').length

describe('whatever is typed, a suggestion', () => {
  const suggested = MANY.flatMap(([name, present, typed]) => {
    const why = whyNot(tokenOf(name, present), typed, others)
    const right = /^Did you mean (.*)\?$/.exec(why ?? '')?.[1]

    return right === undefined ? [] : [{ name, present, typed, right }]
  })
  const wrong = (is: (each: (typeof suggested)[number]) => boolean) =>
    suggested.filter(each => !is(each))

  test('is there for most slips', () => {
    expect(suggested.length).toBeGreaterThan(300)
  })

  test('has every number typed, in order', () => {
    expect(
      wrong(({ typed, right }) =>
        numbersIn(typed).join() === numbersIn(right).join(),
      ),
    ).toEqual([])
  })

  test('has as many layers as were meant', () => {
    expect(
      wrong(({ typed, right }) => layersIn(typed) === layersIn(right)),
    ).toEqual([])
  })

  test('is taken itself', () => {
    expect(
      wrong(({ name, present, right }) =>
        whyNot(tokenOf(name, present), right, others) === undefined,
      ),
    ).toEqual([])
  })

  test('is never made around a colour that is none', () => {
    const typed = MANY.filter(([, , each]) => each.includes(NO_COLOUR))

    expect(typed.length).toBeGreaterThan(50)
    expect(
      typed.filter(
        ([name, present, each]) =>
          !whyNot(tokenOf(name, present), each, others)?.includes(' is not a shadow.'),
      ),
    ).toEqual([])
  })

  test('of a time is never a thousand times what it was', () => {
    const inMs = (time: string) => parseFloat(time) * (/\dms$/.test(time) ? 1 : 1000)

    expect(
      wrong(({ name, typed, right }) =>
        name !== '--motion-quick' || !/^[\d.,]+$/.test(typed) || inMs(right) === 0 ||
        (inMs(right) >= 20 && inMs(right) <= 2000),
      ),
    ).toEqual([])
  })
})

/** What of a token has a word of each list, as it stands there. */
const LISTED = {
  text: ['--text-body', '1rem'],
  weight: ['--text-weight', '600'],
  space: ['--space-2', '8px'],
  shadow: ['--shadow-card', '0 1px 2px #0003'],
  motion: ['--motion-quick', '200ms'],
} as const

test('every word that is listed for a use is let through there', () => {
  for (const [use, [name, present]] of Object.entries(LISTED)) {
    for (const word of WORDS[use as keyof typeof LISTED]) {
      // That one says where a shadow falls, and is none by itself.
      const typed = word === 'inset' ? 'INSET 0 1px 2px' : word.toUpperCase()
      expect(whyNot(tokenOf(name, present), typed), word).toBeUndefined()
    }
  }
})
