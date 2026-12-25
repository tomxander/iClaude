import { describe, expect, test } from 'claude-code/testing'

import { letterKey } from '../../hooks/browser/letters'
// @ts-expect-error -- plain JavaScript without types, run by Node
import { drawnLetter, lettersOn } from '../../scripts/letters/content.mjs'
// @ts-expect-error -- plain JavaScript without types, run by Node
import { letterKey as keyOfScript } from '../../scripts/letters/key.mjs'
// @ts-expect-error -- plain JavaScript without types, run by Node
import { moved, written } from '../../scripts/letters/outline.mjs'
// @ts-expect-error -- plain JavaScript without types, run by Node
import { wantedIn } from '../../scripts/letters/wanted.mjs'

const text = (s: string, more = {}) => ({
  k: 'text',
  s,
  family: 'Charter, serif',
  weight: 400,
  size: 16,
  ...more,
})

describe('the letters a picture needs', () => {
  test('both sides go by the same key', () => {
    for (const more of [{}, { isItalic: true }, { weight: 700, variant: 'small-caps' }]) {
      const each = text('a', more)
      expect(keyOfScript(each)).toBe(letterKey(each))
    }
  })

  test('each letter once to a font, and those beside each other', () => {
    const [large, small] = wantedIn([
      text('To to'),
      text('office', { size: 40, weight: 700 }),
      text('to'),
      { k: 'box' },
    ]) as any[]

    expect(large.key).toBe('Charter, serif|700||')
    expect(new Set(large.sizes[0].beside)).toEqual(
      new Set(['of', 'ff', 'ffi', 'fi', 'ic', 'ce']),
    )
    expect(small.sizes[0].alone).toEqual(['T', 'o', ' ', 't'])
    expect(small.sizes[0].beside).toEqual(['to', 'To'])
  })

  test('words whose letters join, or that hold a picture, are left', () => {
    for (const s of ['مرحبا', 'שלום', 'नमस्ते', 'Party 🎉', 'x\u0323\u0301']) {
      expect(wantedIn([text(s)]), s).toEqual([])
    }
    // One with its mark is one letter.
    expect((wantedIn([text('e\u0301')]) as any[])[0].sizes[0].alone).toEqual(['é'])
  })
})

describe('outlines', () => {
  test('path data is whole, relative and closes by itself', () => {
    expect(
      written([
        ['m', 10.4, -20],
        ['l', 30, -20],
        ['l', 30, 0],
        ['l', 30.2, 0.3],
        ['l', 10, -20],
        ['z'],
        ['m', 0, 0],
        ['q', 5, 5, 10, 0],
        ['z'],
      ]),
    ).toBe('m10-20l20 0 0 20zm-10 20q5 5 10 0z')
  })

  test('a cubic curve that is a quadratic one is written as that', () => {
    expect(written([['m', 0, 0], ['c', 20, 40, 40, 40, 60, 0], ['z']])).toBe('m0 0q30 60 60 0z')
    expect(written([['m', 0, 0], ['c', 0, 60, 60, 60, 60, 0], ['z']])).toBe('m0 0c0 60 60 60 60 0z')
    expect(() => written([['m', NaN, 0]])).toThrow()
  })

  test('a letter drawn by commands is one only where it is a plain shape', () => {
    const shape = '600 0 0 0 500 700 d1\n0 0 m\n500 0 l\n0 700 l\nh\nf'

    expect(moved(drawnLetter(shape), [0.5, 0, 0, -0.5, 1, 0])).toEqual([
      ['m', 1, 0],
      ['l', 251, 0],
      ['l', 1, -350],
      ['z'],
    ])
    expect(drawnLetter('600 0 d0 0 0 m 5 5 l f')).toBe(undefined)
    expect(drawnLetter('600 0 0 0 9 9 d1 q 9 0 0 9 0 0 cm /X1 Do Q')).toBe(undefined)
  })

  test('letters are found where the page sets them', () => {
    const page = `.5 0 0 -.5 0 100 cm q 2 0 0 2 0 0 cm BT /F4 100 Tf 1 0 0 -1 60 40 Tm
      <0001> Tj 54 0 Td <00020003> Tj ET Q
      BT /F5 10 Tf 1 0 0 1 0 0 Tm [<0001> -500 <0001>] TJ /Span<</ActualText (f\\)i) >> BDC ET`
    const found = lettersOn(page, () => ({ wide: 4, widthOf: () => 0.5 }))

    expect(found.map(({ font, code, at }: any) => [font, code, at[4], at[5]])).toEqual([
      ['/F4', 1, 60, 60],
      ['/F4', 2, 114, 60],
      ['/F4', 3, 164, 60],
      ['/F5', 1, 0, 100],
      ['/F5', 1, 5, 100],
    ])
  })
})
