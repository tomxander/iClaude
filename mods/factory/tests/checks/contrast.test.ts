import { describe, expect, test } from 'claude-code/testing'

import {
  contrastOf,
  contrastProblems,
  passesAA,
} from '../../hooks/checks/contrast'
import type { Capture, Paint } from '../../types'

const box = (more: Partial<Extract<Paint, { k: 'box' }>> = {}): Paint => ({
  k: 'box',
  x: 0,
  y: 0,
  w: 390,
  h: 100,
  r: 0,
  border: [],
  ...more,
})

const text = (
  color: string,
  more: { s?: string; size?: number } = {},
): Paint => ({
  k: 'text',
  x: 10,
  y: 50,
  w: 100,
  s: 'Hello',
  color,
  size: 16,
  weight: 400,
  family: 'serif',
  ...more,
})

const capture = (paint: Paint[], bg = 'rgb(255, 255, 255)'): Capture => ({
  w: 390,
  h: 800,
  bg,
  paint,
})

const found = (paint: Paint[], bg?: string) =>
  contrastProblems('home', capture(paint, bg))

const near = (actual: number, expected: number) =>
  expect(Math.abs(actual - expected) < 0.01).toBe(true)

describe('contrast', () => {
  test('ratios of hex and computed colours', () => {
    near(contrastOf('#000000', '#ffffff'), 21)
    near(contrastOf('#767676', '#ffffff'), 4.54)
    near(contrastOf('rgb(0 0 0)', 'color(srgb 1 1 1)'), 21)
    near(contrastOf('#000', 'rgba(255, 255, 255, 1)'), 21)
  })

  test('a see-through text colour is blended over the background', () => {
    near(contrastOf('rgba(0, 0, 0, 0)', '#ffffff'), 1)
    near(
      contrastOf('color(srgb 0 0 0 / 0.5)', '#fff'),
      contrastOf('rgb(127.5, 127.5, 127.5)', '#fff'),
    )
  })

  test('a colour it cannot read is not a number', () => {
    expect(Number.isNaN(contrastOf('oklch(0.5 0.1 20)', '#fff'))).toBe(true)
  })

  test('AA asks less of large text', () => {
    expect(passesAA(4.4, 16, 400)).toBe(false)
    expect(passesAA(3.1, 24, 400)).toBe(true)
    expect(passesAA(3.1, 18.66, 700)).toBe(true)
    expect(passesAA(3.1, 18.66, 400)).toBe(false)
  })

  test('a faint text on the page is reported', () => {
    expect(found([text('rgb(170, 170, 170)', { s: 'a'.repeat(50) })])).toEqual([
      `screens/home.html: the text "${'a'.repeat(40)}" has contrast 2.32:1 and needs 4.5:1.`,
    ])
    expect(found([text('rgb(0, 0, 0)')])).toEqual([])
    expect(found([text('rgb(130, 130, 130)', { size: 24 })])).toEqual([])
  })

  test('the box beneath is the last one painted earlier under the centre', () => {
    const black = box({ fill: 'rgb(0, 0, 0)' })
    const elsewhere = box({ x: 300, fill: 'rgb(255, 255, 255)' })
    const outlined = box({ border: [[1, 'rgb(0, 0, 0)']] })

    expect(found([black, elsewhere, outlined, text('#fff')])).toEqual([])
    expect(found([text('#000'), black])).toEqual([])
  })

  test('see-through fills are blended down to the page', () => {
    const veil = box({ fill: 'rgba(0, 0, 0, 0.5)' })

    expect(found([veil, text('#777')])[0]).toMatch(/1\.12:1/)
    expect(found([veil, text('#000')], '#000000')[0]).toMatch(/1\.00:1/)
    expect(found([box({ fill: '#000' }), veil, text('#fff')])).toEqual([])
  })

  test('a gradient is judged at its worst stop', () => {
    const fade = box({
      gradient: { angle: 90, stops: ['rgb(0, 0, 0)', 'rgb(255, 255, 255)'] },
    })

    expect(found([fade, text('#fff')])[0]).toMatch(/1\.00:1/)
  })

  test('a text over an image is left alone', () => {
    const photo = box({ isImage: true })
    const veil = box({ fill: 'rgba(0, 0, 0, 0.2)' })

    expect(found([photo, veil, text('#fff')])).toEqual([])
    expect(found([photo, box({ fill: '#fff' }), text('#fff')]).length).toBe(1)
  })

  test('an unreadable colour is reported, not passed', () => {
    expect(found([text('oklch(0.5 0.1 20)')])[0]).toMatch(
      /cannot be measured.*oklch/,
    )
    expect(found([box({ fill: 'lab(50 0 0)' }), text('#000')])[0]).toMatch(
      /cannot be measured.*lab\(50 0 0\)/,
    )
  })

  test('a text over an inline SVG is left alone, unless a fill covers it', () => {
    const art: Paint = {
      k: 'svg',
      x: 0,
      y: 0,
      w: 390,
      h: 100,
      viewBox: '0 0 1 1',
      attrs: {},
      inner: '<rect width="1" height="1"/>',
    }

    expect(found([art, text('#fff')])).toEqual([])
    expect(
      found([art, box({ fill: 'rgba(0,0,0,0.2)' }), text('#000')]),
    ).toEqual([])
    expect(found([art, box({ fill: '#fff' }), text('#fff')]).length).toBe(1)
    expect(found([{ ...art, x: 300 }, text('#fff')]).length).toBe(1)
  })

  test('a state is named, and the lines of one text are one problem', () => {
    const lines = ['Warm the oil', 'over a low heat'].map(s => ({
      ...text('rgb(170, 170, 170)', { s }),
      whole: 'Warm the oil over a low heat',
    })) as Paint[]

    expect(contrastProblems('home', capture(lines), ', state "empty"')).toEqual([
      'screens/home.html, state "empty": the text "Warm the oil over a low heat" has contrast 2.32:1 and needs 4.5:1.',
    ])
  })

  test('a box cut off by a parent is under a text only where it shows', () => {
    const corners: [number, number, number, number] = [0, 0, 0, 0]
    const dark = box({ fill: '#000', clip: { x: 0, y: 0, w: 390, h: 20, corners } })

    expect(found([dark, text('#000')])).toEqual([])
    expect(found([{ ...dark, clip: { ...dark.clip!, h: 100 } }, text('#000')])).toHaveLength(1)
  })

  test('a turned box and its text are met where they are drawn', () => {
    // A quarter turn about (200, 200): the box goes from the left to the top.
    const turn: [number, number, number, number, number, number] = [0, 1, -1, 0, 400, 0]
    const stamp = box({ x: 0, y: 190, w: 100, h: 20, fill: '#000', turn })

    expect(found([stamp, { ...text('#000'), x: 10, y: 205, w: 60, turn } as Paint])).toHaveLength(1)
    // Now on the page at (200, 40).
    expect(found([stamp, { ...text('#000'), x: 170, y: 45, w: 60 } as Paint])).toHaveLength(1)
    expect(found([stamp, { ...text('#000'), x: 10, y: 205, w: 60 } as Paint])).toEqual([])
  })
})
