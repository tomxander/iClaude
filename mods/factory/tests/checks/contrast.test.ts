import { describe, expect, test } from 'claude-code/testing'

import {
  contrastIn,
  contrastOf,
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
  contrastIn('home', capture(paint, bg)).problems

const unmeasured = (paint: Paint[], bg?: string) =>
  contrastIn('home', capture(paint, bg)).unmeasured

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

  test('a gradient whose stops have no places is judged at the worst of them', () => {
    const fade = box({
      gradient: { angle: 90, stops: ['rgb(0, 0, 0)', 'rgb(255, 255, 255)'] },
    })

    expect(found([fade, text('#fff')])[0]).toMatch(/1\.00:1/)
  })

  test('a text over an image is not refused but named', () => {
    const photo = box({ isImage: true })
    const veil = box({ fill: 'rgba(0, 0, 0, 0.2)' })

    expect(found([photo, veil, text('#fff')])).toEqual([])
    expect(unmeasured([photo, veil, text('#fff')])).toEqual(['Hello'])
    expect(unmeasured([photo, box({ fill: '#fff' }), text('#fff')])).toEqual([])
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

  test('a text over an inline SVG is named, unless a fill covers it', () => {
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
    expect(unmeasured([art, text('#fff')])).toEqual(['Hello'])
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

    expect(contrastIn('home', capture(lines), ', state "empty"').problems).toEqual([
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

  test('a faded element is blended whole, then faded', () => {
    const button = (fill: string, fade: [number, number][]) => [
      box({ fill, fade }),
      { ...text('#fff'), fade } as Paint,
    ]

    // 4.92 and 4.95 in a browser; each colour faded by itself gives less.
    expect(found(button('#1d4ed8', [[1, 0.85]]))).toEqual([])
    expect(found(button('#1f6f43', [[1, 0.9]]))).toEqual([])
    expect(found(button('#1d4ed8', [[1, 0.5]]))[0]).toMatch(/2\.3\d:1/)
    // White faded on white, with nothing of its own behind it.
    expect(found([{ ...text('#000'), fade: [[1, 0.3]] } as Paint])[0]).toMatch(/2\.\d\d:1/)
  })

  test('a faded element within another fades twice', () => {
    const outer: [number, number][] = [[1, 0.8]]
    const inner: [number, number][] = [[1, 0.8], [2, 0.5]]
    const paint = [
      box({ fill: '#000', fade: outer }),
      { ...text('#fff'), fade: inner } as Paint,
    ]

    // Half white on black is 127.5; at .8 on white, 153 on 51.
    near(contrastOf('rgb(153, 153, 153)', 'rgb(51, 51, 51)'), 4.43)
    expect(found(paint)[0]).toMatch(/4\.4\d:1/)
  })

  test('a text cut off is measured where it shows', () => {
    const clip = { x: 0, y: 0, w: 60, h: 100, corners: [0, 0, 0, 0] as [number, number, number, number] }
    const chip = box({ x: 0, w: 300, fill: '#1e2a26', clip })
    const words = { ...text('#fff'), w: 280, clip } as Paint

    expect(found([chip, words])).toEqual([])
    // Past the edge of the page, and wholly cut off.
    expect(found([box({ x: 300, w: 400, fill: '#000' }), { ...text('#fff'), x: 310, w: 380 } as Paint])).toEqual([])
    expect(found([{ ...text('#fff'), x: 100, clip } as Paint])).toEqual([])
  })

  test('a turned box is a ground only where what is around it lets it show', () => {
    const edge = { x: 0, y: 0, w: 390, h: 20, corners: [0, 0, 0, 0] as [number, number, number, number] }
    const turn = [1, 0.01, -0.01, 1, 0, 0] as [number, number, number, number, number, number]
    const dark = box({ fill: '#000', turn })

    expect(found([dark, text('#000')])).toHaveLength(1)
    expect(found([{ ...dark, edge }, text('#000')])).toEqual([])
    // Words that are turned are read where they show too.
    expect(found([dark, { ...text('#000'), turn } as Paint])).toHaveLength(1)
    expect(found([dark, { ...text('#000'), turn, edge } as Paint])).toEqual([])
  })

  test('the last letter counts, the space after it does not', () => {
    // White turns too pale to read on under the last 6 px of 100.
    const ends = box({ x: 10, w: 100, fill: '#ffffff' })
    const dark = box({ x: 10, w: 94, fill: '#000000' })

    expect(found([ends, dark, text('#ffffff')])).toHaveLength(1)
    expect(found([ends, dark, { ...text('#ffffff'), spacing: 8 } as Paint])).toEqual([])
  })

  test('a text of two lines is named once, with the worse ratio', () => {
    const whole = 'Two lines of words'

    expect(
      found([
        { ...text('#999999', { s: 'Two lines' }), whole } as Paint,
        { ...text('#aaaaaa', { s: 'of words' }), y: 70, whole } as Paint,
      ]),
    ).toEqual([
      'screens/home.html: the text "Two lines of words" has contrast 2.32:1 and needs 4.5:1.',
    ])
  })

  test('each part of a line counts, but not a sliver without a letter', () => {
    const bar = box({ w: 40, fill: '#111' })

    // The middle of the words is on the page, their start on the bar.
    expect(found([bar, { ...text('#111'), w: 200 } as Paint])[0]).toMatch(/1\.00:1/)
    expect(found([box({ w: 12, fill: '#111' }), { ...text('#111'), w: 200 } as Paint])).toEqual([])
    // A rule of a px through the letters is not what they lie on.
    expect(found([box({ y: 45, h: 1, fill: '#111' }), text('#111')])).toEqual([])
  })

  test('a gradient is judged where the words are', () => {
    const scrim = (y: number) => [
      box({
        h: 300,
        gradient: {
          angle: 0,
          stops: ['rgb(30, 42, 38)', 'rgb(30, 42, 38)', 'rgba(30, 42, 38, 0)'],
          at: [0, 0.4, 1],
        },
      }),
      { ...text('#fff'), y } as Paint,
    ]

    expect(found(scrim(290))).toEqual([])
    expect(found(scrim(30))[0]).toMatch(/1\.\d\d:1/)

    const ring = box({
      w: 200,
      gradient: {
        angle: 0,
        stops: ['#000', '#fff'],
        at: [0.5, 1],
        radial: { x: 100, y: 45, rx: 100, ry: 100 },
      },
    })
    expect(found([ring, { ...text('#fff'), x: 70, w: 60 } as Paint])).toEqual([])
    expect(found([ring, { ...text('#fff'), x: 10, w: 60 } as Paint])).toHaveLength(1)
  })

  test('words filled with a gradient are judged along it', () => {
    const words = (stops: string[]) => ({
      ...text('#777'),
      gradient: { angle: 90, stops, at: [0, 1], over: { x: 10, y: 0, w: 100, h: 60 } },
    }) as Paint

    expect(found([words(['#111', '#eee'])])).toHaveLength(1)
    expect(found([words(['#111', '#444'])])).toEqual([])
  })

  test('signs that only decorate are not held to it', () => {
    for (const s of ['•', '·', '…', '– –', '/', '. . . .']) {
      expect(found([text('#eee', { s })]), s).toEqual([])
    }
    for (const s of ['×', '→', '*', '3', '-5']) {
      expect(found([text('#eee', { s })]), s).toHaveLength(1)
    }
  })

  test('words under an opaque layer are not seen', () => {
    const sheet = box({ fill: '#fff' })

    expect(found([text('#eee'), sheet])).toEqual([])
    expect(found([text('#eee'), box({ x: 50, fill: '#fff' })])).toHaveLength(1)
    expect(found([text('#eee'), box({ fill: 'rgba(0, 0, 0, 0.5)' })])).toHaveLength(1)
    expect(found([text('#eee'), box({ fill: '#fff', fade: [[1, 0.5]] })])).toHaveLength(1)
  })

  test('where a drawing paints nothing, what is beneath it counts', () => {
    // A ring of 100 px in cells of 25: only the middle four are bare.
    const ring = (labels: { s: string; color: string }[] = []): Paint => ({
      k: 'svg',
      x: 0,
      y: 0,
      w: 100,
      h: 100,
      viewBox: '0 0 100 100',
      attrs: {},
      inner: '<circle/>',
      inked: { cell: 25, across: 4, marks: '1111100110011111' },
      labels: labels.map(each => ({ ...each, x: 30, y: 40, w: 40, h: 20, size: 16, weight: 400 })),
    })
    const middle = (color: string) => ({ ...text(color), x: 30, y: 55, w: 40 }) as Paint

    expect(found([ring(), middle('#eee')])).toHaveLength(1)
    expect(found([ring(), middle('#111')])).toEqual([])
    expect(unmeasured([ring(), middle('#111')])).toEqual([])
    expect(unmeasured([ring(), { ...middle('#111'), x: 2, w: 96 } as Paint])).toEqual(['Hello'])
    // Its own words are measured alike.
    expect(found([ring([{ s: 'Pale', color: '#eee' }])])[0]).toContain('"Pale"')
    expect(found([ring([{ s: 'Ink', color: '#111' }])])).toEqual([])
  })
})

describe('contrast: lines drawn along the words', () => {
  const strike = (fill: string) => box({ x: 10, y: 43.7, w: 100, h: 3, fill, isLine: true })

  test('neither one beneath the words nor one over them counts', () => {
    const ink = text('rgb(28, 36, 32)')

    expect(found([strike('rgb(170, 17, 17)'), ink])).toEqual([])
    expect(found([ink, strike('rgb(28, 36, 32)')])).toEqual([])
    // What is behind the line is still what the words are on.
    const pale = text('rgb(200, 200, 200)')
    expect(found([pale, strike('rgb(28, 36, 32)')]).join()).toMatch(/"Hello" has contrast 1\.6/)
    expect(found([strike('rgb(28, 36, 32)'), pale]).join()).toMatch(/"Hello" has contrast 1\.6/)
  })
})

describe('contrast: what cannot be known is named', () => {
  test('words and labels that are marked so, and what lies on such a box', () => {
    const drawing: Paint = {
      k: 'svg',
      x: 0,
      y: 100,
      w: 100,
      h: 100,
      viewBox: '0 0 100 100',
      attrs: {},
      inner: '',
      inked: { cell: 100, across: 1, marks: '0' },
      labels: [
        { s: 'Label', x: 5, y: 110, w: 40, h: 12, size: 12, weight: 400, color: 'rgb(0, 0, 0)', isUnknown: true },
      ],
    }
    const paint = [
      { ...text('rgb(250, 250, 250)', { s: 'Dimmed' }), isUnknown: true as const },
      drawing,
      { ...box({ y: 300, fill: 'rgb(0, 0, 0)' }), isUnknown: true as const },
      { ...text('rgb(0, 0, 0)', { s: 'On it' }), y: 340 },
    ]

    expect(found(paint)).toEqual([])
    expect(unmeasured(paint)).toEqual(['Dimmed', 'Label', 'On it'])
  })

  test('a box that is not known to cover hides nothing', () => {
    const paint = [
      text('rgb(200, 200, 200)'),
      { ...box({ fill: 'rgb(0, 0, 0)' }), isUnknown: true as const },
    ]

    expect(found(paint)).toHaveLength(1)
  })
})

describe('contrast: what a scroller keeps out of view', () => {
  const view = (color: string): Paint[] => [
    box({ fill: 'rgb(0, 0, 0)' }),
    text(color, { s: 'Far down' }),
  ]
  const look = (views: Paint[][]) =>
    contrastIn('home', { ...capture([text('rgb(0, 0, 0)')]), views })

  test('is measured on what it has behind it once scrolled to', () => {
    expect(look([view('rgb(255, 255, 255)')])).toEqual({ problems: [], unmeasured: [] })
    expect(look([view('rgb(60, 60, 60)')]).problems.join()).toMatch(
      /^screens\/home\.html: the text "Far down" has contrast 1\.\d+:1 and needs 4\.5:1\.$/,
    )
  })
})
