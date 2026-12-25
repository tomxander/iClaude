import { describe, expect, test } from 'claude-code/testing'

import { contrastIn } from '../../hooks/checks/contrast'
import { redraw } from '../../hooks/browser/redraw'
// @ts-expect-error A script beside the mod, without types of its own.
import { STYLES, paintOf } from '../../scripts/paint/index.mjs'
import type { Capture, Paint } from '../../types'
// @ts-expect-error What tests/fixtures/record.mjs kept of parts.html.
import kept from '../fixtures/parts.mjs'

type Box = Extract<Paint, { k: 'box' }>
type Text = Extract<Paint, { k: 'text' }>
type Svg = Extract<Paint, { k: 'svg' }>

const answer = async (asked: Record<string, string[]>) =>
  Object.fromEntries(
    Object.entries(asked).map(([kind, keys]) => [
      kind,
      keys.map(key => kept.answers[kind]?.[key]),
    ]),
  )

const drawnUp = async (): Promise<Capture> => ({
  ...kept.size,
  ...(await paintOf(kept.snapshot, kept.settled, kept.size, answer)),
})

const textIn = ({ paint }: Capture, s: string) => {
  const found = paint.find((each): each is Text => each.k === 'text' && each.s === s)
  if (!found) throw new Error(`no text "${s}"`)

  return found
}

/** The boxes that hold the start of a text, the lowest first. */
const boxesAt = ({ paint }: Capture, { x, y }: Text) =>
  paint.filter(
    (each): each is Box =>
      each.k === 'box' &&
      each.x <= x + 1 &&
      each.y <= y - 4 &&
      each.x + each.w > x + 1 &&
      each.y + each.h > y - 4,
  )

const under = (capture: Capture, s: string) => boxesAt(capture, textIn(capture, s))
const placeOf = ({ paint }: Capture, each: Paint) => paint.indexOf(each)

describe('paintOf: a page as Chrome laid it out', () => {
  test('the record holds the styles that are asked for', () => {
    // Else: node tests/fixtures/record.mjs
    expect(kept.styles).toEqual(STYLES)
  })

  test('a faded element is a group, and its colours stay whole', async () => {
    const page = await drawnUp()
    const [outer] = textIn(page, 'Group').fade!

    expect(outer![1]).toBe(0.8)
    expect(under(page, 'Group')).toMatchObject([{ fill: 'rgb(0, 0, 0)', fade: [outer] }])
    expect(textIn(page, 'Group').color).toBe('rgb(255, 255, 255)')
    expect(textIn(page, 'Nested').fade).toMatchObject([outer, [textIn(page, 'Nested').fade![1]![0], 0.5]])
  })

  test('a url() background is a picture, of its own size where it has one', async () => {
    const page = await drawnUp()

    expect(under(page, 'On a picture')).toMatchObject([{ isImage: true, w: 200, h: 40 }])
    expect(under(page, 'Beside an icon')).toMatchObject([{ fill: 'rgb(238, 238, 238)' }])
    expect(page.paint.some(each => each.k === 'box' && each.isImage && each.w === 16 && each.x === 176)).toBe(true)
  })

  test('a gradient keeps its angle and the places of its stops', async () => {
    const page = await drawnUp()

    expect(under(page, 'Along')[0]!.gradient).toEqual({
      angle: 90,
      stops: ['rgb(0, 0, 0)', 'rgb(255, 255, 255)'],
      at: [0, 0.5],
    })
  })

  test('what a parent cuts off, with its round corners', async () => {
    const page = await drawnUp()
    const words = textIn(page, 'Cut off by what it stands in, all of it')

    expect(words.clip).toMatchObject({ x: 0, w: 200, h: 40, corners: [8, 8, 8, 8] })
    expect(under(page, words.s).at(-1)!.clip).toEqual(words.clip)
  })

  test('a turned box and its text turn alike', async () => {
    const page = await drawnUp()
    const { turn } = textIn(page, 'Turned')

    expect(turn!.slice(0, 2)).toEqual([0.99863, -0.05234])
    expect(page.paint.filter(each => each.turn?.[1] === turn![1])).toHaveLength(2)
  })

  /** The box with a side or a ground of this colour. */
  const boxOf = ({ paint }: Capture, colour: string) => {
    const found = paint.find(
      (each): each is Box =>
        each.k === 'box' &&
        (each.fill === colour || each.border.some(([wide, its]) => wide > 0 && its === colour)),
    )
    if (!found) throw new Error(`no box of ${colour}`)

    return found
  }
  /** Where the middle of a turned box comes to be. */
  const middleOf = ({ x, y, w, h, turn }: Box) => {
    const [a, b, c, d, e, f] = turn!
    const [mx, my] = [x + w / 2, y + h / 2]

    return { x: a * mx + c * my + e, y: b * mx + d * my + f }
  }

  test('a tick and a chevron before and after words are drawn turned', async () => {
    const page = await drawnUp()
    const tick = boxOf(page, 'rgb(33, 34, 35)')
    const chevron = boxOf(page, 'rgb(36, 37, 38)')
    const words = textIn(page, 'Ticked')

    // As it is before the turn, and that by which it is turned.
    expect(tick).toMatchObject({ x: 6, w: 10, h: 16 })
    expect(tick.border.map(([wide]) => wide)).toEqual([0, 2, 2, 0])
    expect(tick.turn!.slice(0, 4)).toEqual([0.70711, 0.70711, -0.70711, 0.70711])
    // About its own middle, and up by a tenth of its height.
    expect(Math.abs(middleOf(tick).x - 11) < 0.1).toBe(true)
    expect(Math.abs(middleOf(tick).y - (tick.y + 8 - 1.6)) < 0.1).toBe(true)
    expect(Math.abs(tick.y - (words.y - 15)) < 3).toBe(true)

    expect(chevron).toMatchObject({ x: 188, w: 12, h: 12 })
    expect(chevron.turn!.slice(0, 2)).toEqual([0.70711, 0.70711])
    // Moved left by half its own width with `translate`.
    expect(Math.abs(middleOf(chevron).x - 188) < 0.1).toBe(true)
  })

  test('words of a turned pseudo-element turn with it, others do not', async () => {
    const page = await drawnUp()

    expect(textIn(page, '›').turn!.slice(0, 4)).toEqual([0, 1, -1, 0])
    for (const s of ['Ticked', 'Onwards', 'Unfolded', 'On a slant', 'Beneath']) {
      expect(textIn(page, s).turn, s).toBe(undefined)
    }
    // A transform does nothing to what is in line with words.
    expect(page.paint.some(each => each.k === 'box' && each.turn && each.border[0]?.[1] === 'rgb(48, 49, 50)')).toBe(false)
  })

  test('words on a turned box, and a box that one cuts off, are measured where they are', async () => {
    const page = await drawnUp()
    const { problems, unmeasured } = contrastIn('parts', page)
    const ribbon = boxOf(page, 'rgb(42, 43, 44)')

    expect(boxOf(page, 'rgb(39, 40, 41)').turn![2] < -0.2).toBe(true)
    expect(ribbon.turn!.slice(0, 2)).toEqual([0.70711, 0.70711])
    // What cuts it off is not turned with it.
    expect(ribbon.edge).toMatchObject({ x: 0, w: 200, h: 80 })
    expect(textIn(page, 'New').edge).toEqual(ribbon.edge)
    for (const s of ['On a slant', 'New', 'Beneath', 'Ticked']) {
      expect(problems.join('\n'), s).not.toContain(`"${s}"`)
      expect(unmeasured, s).not.toContain(s)
    }

    const pale = page.paint.map(each =>
      each === boxOf(page, 'rgb(39, 40, 41)') ? { ...each, fill: 'rgb(240, 240, 240)' } : each,
    )
    expect(contrastIn('parts', { ...page, paint: pale }).problems.join('\n')).toContain('"On a slant"')
  })

  test('a box turned in depth is told as one that is not drawn right', async () => {
    const page = await drawnUp()

    expect(page.paint.filter(each => each.isRough)).toEqual([boxOf(page, 'rgb(45, 46, 47)')])
    expect(redraw(page, 0).isRough).toBe(true)
    expect(redraw({ ...page, paint: page.paint.filter(each => !each.isRough) }, 0).isRough).toBe(undefined)
  })

  test('a text ends in dots where its box or its lines do', async () => {
    const page = await drawnUp()
    const words = page.paint.flatMap(each => (each.k === 'text' ? [each.s] : []))

    expect(words.filter(s => s.endsWith('…'))).toEqual(['Ended in d…', 'two lines…'])
    expect(words).not.toContain('it there may be')
  })

  test('a field shows its placeholder, inside its padding', async () => {
    const page = await drawnUp()
    const words = textIn(page, 'Placeholder')

    expect(words.color).toBe('rgb(117, 117, 117)')
    expect(under(page, 'Placeholder')).toHaveLength(1)
    expect(words.x > under(page, 'Placeholder')[0]!.x).toBe(true)
  })

  test("CSS's own order: below, then as it comes, then by z-index", async () => {
    const page = await drawnUp()
    const [behind] = under(page, 'Behind')

    expect(behind!.fill).toBe('rgb(17, 34, 51)')
    expect(placeOf(page, behind!) < placeOf(page, textIn(page, 'Behind'))).toBe(true)

    const order = ['None', 'One', 'Two'].map(s => placeOf(page, textIn(page, s)))
    expect([...order].sort((a, b) => a - b)).toEqual(order)
  })

  test('what is closed is not there', async () => {
    const words = (await drawnUp()).paint.flatMap(each => (each.k === 'text' ? [each.s] : []))

    expect(words).toContain('Summary')
    expect(words.join(' ')).not.toMatch(/Bare|Closed/)
  })

  test('shadows with an edge and outlines are drawn, blurred ones are not', async () => {
    const page = await drawnUp()
    const line = page.paint.find(
      (each): each is Box => each.k === 'box' && each.border[0]?.[1] === 'rgb(7, 8, 9)',
    )!

    const inset = 'rgb(4, 5, 6)'
    expect(under(page, 'Ringed')).toMatchObject([
      { w: 204, h: 44, border: Array(4).fill([2, 'rgb(1, 2, 3)']) },
      { w: 200, h: 40, border: [[0, inset], [0, inset], [3, inset], [0, inset]] },
    ])
    expect(line).toMatchObject({ w: 208, h: 48, r: 8 })
    // The one whose edge is blurred, wherever it would be.
    expect(JSON.stringify(page.paint)).not.toContain('28, 29, 30')
    expect(placeOf(page, line) > placeOf(page, textIn(page, 'Outlined'))).toBe(true)
  })

  test('lines set in columns are each in their own', async () => {
    const page = await drawnUp()

    expect(textIn(page, 'First column').x).toBe(0)
    expect(textIn(page, 'the second')).toMatchObject({ x: 110, y: textIn(page, 'First column').y })
  })

  test('small capitals, an underline of its own, and a hyphen', async () => {
    const page = await drawnUp()
    const offset = textIn(page, 'Offset')

    expect(textIn(page, 'Caps 12').variant).toBe('small-caps tabular-nums')
    expect(textIn(page, 'Plain').decoration).toBe('underline')
    expect(offset.decoration).toBe(undefined)
    expect(page.paint).toContainEqual({
      k: 'box',
      x: offset.x,
      y: Math.round((offset.y + 4) * 10) / 10,
      w: offset.w,
      h: 3,
      r: 0,
      border: [],
      fill: 'rgb(10, 11, 12)',
      isLine: true,
    })
    expect(textIn(page, 'Hyphen-').w > 50).toBe(true)
  })

  test('each side of a border has its own stroke', async () => {
    const page = await drawnUp()

    expect(under(page, 'Bordered')[0]!.strokes).toEqual(['double', 'double', 'double', 'dotted'])
  })

  test('a drawing has what it borrows, where it paints and its words', async () => {
    const page = await drawnUp()
    const ring = page.paint.find(
      (each): each is Svg => each.k === 'svg' && each.inner.includes('lent'),
    )!

    expect(ring.inner).toMatch(/^<defs><linearGradient id="lent">.*rgb\(19, 20, 21\)/)
    expect(ring.labels).toMatchObject([{ s: 'In', size: 9, color: 'rgb(170, 187, 204)' }])
    // The middle of the ring is bare, its edge is not.
    const { cell, across, marks } = ring.inked!
    const at = (x: number, y: number) =>
      marks[Math.floor(y / cell) * across + Math.floor(x / cell)]
    expect([at(30, 30), at(4, 30), at(30, 56)]).toEqual(['0', '1', '1'])
  })

  test('a drawing within one says where it may paint past its edge', async () => {
    const page = await drawnUp()
    const map = page.paint.find(
      (each): each is Svg => each.k === 'svg' && each.inner.includes('50%'),
    )!

    expect(map.inner).toMatch(/^<svg x="50%" y="50%" overflow="visible"><path [^>]*><\/path><\/svg><svg x="2"[^>]*><path/)
    expect(map.inner.match(/overflow/g)).toHaveLength(1)
  })

  test('words filled with a gradient, and words that run down', async () => {
    const page = await drawnUp()

    expect(textIn(page, 'Filled').gradient).toMatchObject({
      stops: ['rgb(22, 23, 24)', 'rgb(25, 26, 27)'],
      over: { x: 0, w: 200 },
    })
    expect(textIn(page, 'Down').turn!.slice(0, 4)).toEqual([0, 1, -1, 0])
  })

  test('a line through words lies over them, and is marked', async () => {
    const page = await drawnUp()
    const words = textIn(page, 'Struck')
    const line = page.paint[placeOf(page, words) + 1]!

    expect(line).toMatchObject({ h: 3, fill: 'rgb(170, 17, 17)', isLine: true })
  })

  test('what a colour paints is told by its alpha', async () => {
    const { problems, unmeasured } = contrastIn('parts', await drawnUp())

    for (const s of ['On bare', 'On black', 'On rust', 'Rusty']) {
      expect(unmeasured, s).toContain(s)
      expect(problems.join('\n'), s).not.toContain(`"${s}"`)
    }
    for (const s of ['See', 'Clear']) expect(unmeasured, s).not.toContain(s)
  })

  test('words of a drawing: faded, along a path, and filled with no colour', async () => {
    const page = await drawnUp()
    const { labels } = page.paint.find(
      (each): each is Svg => each.k === 'svg' && !!each.labels?.some(({ s }) => s === 'Faded'),
    )!
    const label = (words: string) => labels!.filter(({ s }) => s === words)

    expect(label('Faded')).toMatchObject([{ color: 'rgba(17, 34, 51, 0.25)' }])
    expect(label('In a faded group')).toMatchObject([{ color: 'rgba(17, 34, 51, 0.25)' }])
    expect(label('Not painted')).toEqual([])
    // One for each letter, where it is on the path.
    const arc = label('Pale words on an arc')
    expect(arc).toHaveLength(16)
    expect(arc[8]!.y < arc[0]!.y - 5).toBe(true)

    const { problems, unmeasured } = contrastIn('parts', page)
    expect(problems.join('\n')).toMatch(/"Faded".*"In a faded group".*"Pale words on an arc"/s)
    for (const s of ['By gradient', 'Outlined words', 'Filtered', 'Foreign']) {
      expect(unmeasured, s).toContain(s)
    }
  })

  test('what a scroller keeps out of view is measured as if scrolled to', async () => {
    const page = await drawnUp()
    const inView = page.paint.flatMap(each => (each.k === 'text' ? [each.s] : []))
    const later = page.views!.flat().flatMap(each => (each.k === 'text' ? [each.s] : []))

    expect(inView).toContain('Row one')
    expect(inView).not.toContain('Row four')
    expect([...new Set(later)].sort()).toEqual([
      'Chip two', 'Row four', 'Row three', 'Row two', 'Tilted far',
    ])

    const problems = contrastIn('parts', page).problems.join('\n')
    expect(problems).toMatch(/"Row three" has contrast 1\..*"Row four" has contrast 1\./s)
    expect(problems).toMatch(/"Chip two" has contrast 1\./)
    expect(problems).not.toMatch(/Row one|Row two|Never/)
  })

  test('tilted words alone at the end of a dark pane are measured on the pane', async () => {
    const page = await drawnUp()
    const view = page.views!.find(each =>
      each.some(its => its.k === 'text' && its.s === 'Tilted far'),
    )!

    // Nothing else of the pane is out of view with them, and they are turned.
    expect(view.flatMap(its => (its.k === 'text' ? [its.s] : []))).toEqual(['Tilted far'])
    expect(view.find(its => its.k === 'text')!.turn).toBeDefined()
    // The pane they lie on is there to measure them by, though it is not turned.
    expect(
      view.some(its => its.k === 'box' && its.fill === 'rgb(17, 34, 51)' && !its.turn),
    ).toBe(true)
    expect(contrastIn('parts', page).problems.join('\n')).not.toContain('Tilted far')
  })

  test('a symbol that may paint past its edge still does where it is used', async () => {
    const page = await drawnUp()
    const used = page.paint.filter(
      (each): each is Svg => each.k === 'svg' && each.inner.includes('M-9 5H19'),
    )

    expect(used).toHaveLength(1)
    expect(used[0]!.inner.match(/<svg [^>]*viewBox="0 0 10 10"[^>]*>/g)).toEqual([
      '<svg width="10" height="10" viewBox="0 0 10 10" overflow="visible">',
      '<svg width="10" height="10" viewBox="0 0 10 10">',
    ])
    // And the drawing keeps it.
    const { sections } = redraw(page, 0)
    const drawing = Array.from({ length: sections }, (_, at) => redraw(page, at).svg).join('')

    expect(drawing).toContain('viewBox="0 0 10 10" overflow="visible"><path d="M-9 5H19"')
  })

  test('words under a filter, a mask or a blend mode', async () => {
    const page = await drawnUp()
    const { problems, unmeasured } = contrastIn('parts', page)

    expect(textIn(page, 'Dimmed').fade!.map(([, by]) => by)).toEqual([0.3])
    expect(problems.join('\n')).toContain('"Dimmed"')
    for (const s of ['Blurred', 'within', 'Masked', 'Blended']) {
      expect(unmeasured, s).toContain(s)
    }
  })

  test('the chosen of a group of radios styled by its name', async () => {
    const page = await drawnUp()

    expect(under(page, 'Monthly')).toMatchObject([{ fill: 'rgb(0, 51, 102)' }])
    expect(textIn(page, 'Monthly').color).toBe('rgb(255, 255, 255)')
    expect(under(page, 'Yearly')).toEqual([])
  })

  test('the check and the drawing take all of it', async () => {
    const page = await drawnUp()
    const { problems, unmeasured } = contrastIn('parts', page)

    expect(unmeasured[0]).toBe('On a picture')
    expect(problems.join('\n')).not.toMatch(/Group|Behind|Cut off|Turned|Mid|Filled|Down|Ringed/)
    expect(problems.join('\n')).toMatch(/"Along".*"In"/s)
    expect(redraw(page, 0).leftOut).toBe(undefined)
  })
})
