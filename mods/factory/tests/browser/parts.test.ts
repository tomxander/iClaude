import { describe, expect, test } from 'claude-code/testing'

import { capture } from '../../hooks/browser/capture'
import { faultsFrom, piecesFrom } from '../../hooks/browser/parts'
import { CHROME, engineWithBrowser, pictureOf } from '../fixtures/browser'
import type { Fault, Piece } from '../../types'

const CARD: Piece = {
  at: 120,
  tag: 'article',
  kind: 'Group',
  name: 'Card',
  in: -1,
  x: 0,
  y: 10.5,
  w: 390,
  h: 80,
  fill: 'rgb(1, 2, 3)',
  padding: [8, 8, 8, 8],
  margin: [-4, 0, 16, 0],
  gap: 4,
  radius: 12,
  corners: [12, 12, 0, 0],
}
const LINK: Piece = {
  at: 180,
  tag: 'a',
  kind: 'Link',
  name: 'Start cooking',
  in: 0,
  x: 8,
  y: 20,
  w: 90,
  h: 20,
  words: 'Start cooking',
  to: 'cooking',
  ink: 'rgba(1, 2, 3, 0.5)',
  size: 16,
  weight: 700,
  leading: 24,
  align: 'center',
}
const HIDDEN: Piece = { ...CARD, at: 300, isHidden: true, x: 0, y: 0, w: 0, h: 0 }
const CUT: Fault = { is: 'cut', at: 180, text: '"Start cooking" is cut off.' }

const read = async (more: object) => {
  const $ = engineWithBrowser(
    { [CHROME]: 'x' },
    {
      env: { PATH: '/usr/bin' },
      run: () => JSON.stringify({ ...pictureOf(), ...more }),
    },
  )

  return capture($, { root: '/work', screen: 'home', width: 390, state: 'default' })
}

describe('capture: the parts of a page and its faults', () => {
  test('come with the picture', async () => {
    const parts = { pieces: [CARD, LINK, HIDDEN], faults: [CUT, { is: 'wide', text: 'It is.' }] }

    expect(await read(parts)).toEqual({ ...pictureOf(), ...parts })
    // As from a script that knows neither.
    expect(await read({})).toEqual(pictureOf())
  })

  test('a picture without parts it can tell is still one, but not without its faults', async () => {
    expect(await read({ pieces: 'x', faults: [] })).toEqual({ ...pictureOf(), faults: [] })
    expect(await read({ pieces: [CARD], faults: [{ is: 'odd', text: 'x' }] })).toMatchObject({
      failed: 'what the browser script answered could not be read',
    })
  })
})

describe('piecesFrom', () => {
  test('texts are one line, short, and hold nothing unseen', () => {
    const [piece] = piecesFrom([
      { ...LINK, in: -1, name: `Start\n\u202ecooking ${'x'.repeat(200)}`, words: 'a\u202eb' },
    ])!

    expect(piece!.name).toMatch(/^Start \ufffdcooking x+…$/)
    expect(piece!.name).toHaveLength(60)
    // They are to be found in the file again as they are.
    expect('words' in piece!).toBe(false)
  })

  test('only what is known of a piece is kept, and what is no such value goes', () => {
    expect(
      piecesFrom([
        {
          ...LINK,
          in: -1,
          to: '../secret',
          ink: 'url(x)',
          fill: 3,
          size: null,
          weight: 'bold',
          align: 'justify',
          leading: '24px',
          padding: [1, 2, 3],
          margin: [1, 2, 3, 'auto'],
          corners: [1, 2, 3, -4],
          gap: -4,
          isHidden: 'yes',
          extra: 'x',
        },
      ]),
    ).toEqual([
      { at: 180, tag: 'a', kind: 'Link', name: 'Start cooking', in: -1, x: 8, y: 20, w: 90, h: 20, words: 'Start cooking' },
    ])
  })

  test('one that is none takes all with it: each is told by its place', () => {
    for (const wrong of [
      null,
      { ...LINK, at: -1 },
      { ...LINK, at: 1.5 },
      { ...LINK, at: CARD.at },
      { ...LINK, tag: 'a b' },
      { ...LINK, kind: 'Odd' },
      { ...LINK, name: 7 },
      { ...LINK, name: ' ' },
      { ...LINK, in: 1 },
      { ...LINK, in: -2 },
      { ...LINK, x: null },
      { ...LINK, w: -1 },
    ]) {
      expect(piecesFrom([CARD, wrong]), JSON.stringify(wrong)).toBe(undefined)
    }
    expect(piecesFrom(undefined)).toBe(undefined)
    expect(
      piecesFrom(Array.from({ length: 401 }, (_, at) => ({ ...CARD, at }))),
    ).toBe(undefined)
  })
})

describe('faultsFrom', () => {
  test('sentences are cleaned as other texts of the page are', () => {
    expect(faultsFrom([{ ...CUT, text: ' "A\n\u001bb"  is cut off. ', more: 1 }])).toEqual([
      { ...CUT, text: '"A \ufffdb" is cut off.' },
    ])
    expect(faultsFrom([{ ...CUT, at: 'x' }])).toEqual([{ is: 'cut', text: CUT.text }])
  })

  test('what is no list of them is none', () => {
    for (const wrong of ['x', [1], [{ is: 'cut' }], [{ is: 'cut', text: '' }]]) {
      expect(faultsFrom(wrong), JSON.stringify(wrong)).toBe(undefined)
    }
  })
})
