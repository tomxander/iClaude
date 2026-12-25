import { describe, expect, test } from 'claude-code/testing'

import {
  PIN_ROOM,
  cornerSign,
  lengthBar,
  letterSizes,
  outline,
  screenOf,
} from '../../hooks/canvas/drawn'
import { partOf } from '../../hooks/canvas/gather'
import type { Capture, Piece } from '../../types'
import { pictureOf } from '../fixtures/browser'

const part = (its: Partial<Piece>): Piece => ({
  at: 0,
  tag: 'p',
  kind: 'Text',
  name: 'Words',
  in: -1,
  x: 20,
  y: 100,
  w: 350,
  h: 24,
  size: 16,
  ...its,
})

/** A phone's screen with these parts on it. */
const screenWith = (...pieces: Piece[]) =>
  ({ ...pictureOf(), w: 390, h: 844, pieces }) as unknown as Capture

const badgesOn = (capture: Capture, ...pins: Piece[]) =>
  screenOf(capture, {
    scale: 1,
    free: PIN_ROOM,
    pins: pins.map((piece, at) => ({ number: at + 1, piece })),
  }).badges

describe('the numbers on a screen', () => {
  test('a button has its number on its outer corner', () => {
    const button = part({
      kind: 'Button',
      fill: 'rgb(0, 0, 0)',
      words: 'Go',
      h: 60,
      w: 300,
    })
    const [badge] = badgesOn(screenWith(button), button)

    expect(badge).toMatchObject({ number: 1, x: 320, y: 100 })
  })

  test('a line of words has it beside them, not on them', () => {
    const line = part({ words: 'My 2 notes' })
    const [badge] = badgesOn(screenWith(line), line)
    const end = 20 + 10 * 16 * 0.56

    expect(badge!.x - 12).toBeGreaterThanOrEqual(end)
    expect(badge!.x).toBeLessThan(end + 30)
  })

  test('it goes to the corner where nothing is said', () => {
    const card = part({ kind: 'Group', fill: 'rgb(9, 9, 9)', w: 200, h: 200 })
    const over = part({ at: 9, x: 190, y: 84, w: 100, words: 'Read this well' })
    const [badge] = badgesOn(screenWith(card, over), card)

    expect(badge!.y).toBeGreaterThan(112)
  })

  test('each stays in the drawing, and none is on another', () => {
    const wide = part({
      kind: 'Group',
      fill: 'rgb(9, 9, 9)',
      x: 0,
      y: 0,
      w: 390,
    })
    const badges = badgesOn(screenWith(wide), wide, wide, wide)

    for (const { x, y } of badges) {
      expect(x).toBeLessThanOrEqual(390 + PIN_ROOM - 12)
      expect(y).toBeGreaterThanOrEqual(12 - PIN_ROOM)
    }
    for (const [at, one] of badges.entries()) {
      for (const other of badges.slice(at + 1)) {
        expect(
          Math.max(Math.abs(one.x - other.x), Math.abs(one.y - other.y)),
        ).toBeGreaterThanOrEqual(24)
      }
    }
  })
})

describe('the line round what is picked', () => {
  const picked = { left: 20, top: 100, wide: 100, tall: 20 }
  const within = { wide: 390, tall: 844 }
  const at = (its: string) =>
    ['x', 'y', 'width', 'height'].map(name =>
      Number(new RegExp(` ${name}="([\\d.]+)"`).exec(its)![1]),
    )

  test('stands off it on every side where there is room', () => {
    expect(at(outline(picked, within))).toEqual([17, 97, 106, 26])
  })

  test('is nearer on the side where words of a neighbour begin', () => {
    const under = { left: 20, top: 122, wide: 100, tall: 16 }
    const [x, y, wide, tall] = at(outline(picked, within, [under]))

    expect([x, y, wide]).toEqual([17, 97, 106])
    // The line is 2 thick, so half of it lies outside its middle.
    expect(y! + tall! + 1).toBeLessThanOrEqual(under.top)
  })

  test('and there not over its own words', () => {
    const own = { left: 20, top: 101, wide: 100, tall: 18 }
    const under = { left: 20, top: 121, wide: 100, tall: 16 }
    const its = outline(picked, within, [under], own)
    const [, y, , tall] = at(its)
    const half = Number(/stroke-width="(\d)"/.exec(its)![1]) / 2

    // As thin as it has to be there, to touch neither.
    expect(half).toBe(0.5)
    expect(y! + tall! - half).toBeGreaterThan(own.top + own.tall)
    expect(y! + tall! + half).toBeLessThan(under.top)
  })
})

describe('the part a finding is about', () => {
  const save = part({ at: 1, name: 'Save' })
  const note = part({ at: 2, name: 'Save the note for later' })
  const about = (text: string, called?: string) =>
    partOf(
      {
        from: 'critic',
        finding: {
          area: 'flow',
          text,
          ...(called !== undefined && { part: called }),
        },
      } as never,
      screenWith(save, note),
    )?.at

  test('is the one the critic calls by its words, cut or whole', () => {
    expect(about('It is low.', 'Save')).toBe(1)
    expect(about('It is low.', 'save the note…')).toBe(2)
  })

  test('is else one named in the text, and none where none is', () => {
    expect(about('Save the note for later is low.')).toBe(2)
    expect(about('It is all low.')).toBeUndefined()
  })
})

describe('signs that are told apart', () => {
  test('corners of 8, 12 and 16, and one that is all round', () => {
    const signs = [8, 12, 16].map(length => cornerSign(length, 16, false))

    expect(new Set([...signs, cornerSign(999, 16, true)]).size).toBe(4)
  })

  test('a length that has no room has a break in its bar', () => {
    const bars = [1, 0.5, 2].map(part => lengthBar(part, 28))

    expect(new Set(bars).size).toBe(3)
    expect(bars.map(bar => (bar.match(/z/g) ?? []).length)).toEqual([0, 0, 2])
  })

  test('letters grow with the sizes, and by enough to be seen', () => {
    const sizes = letterSizes([14, 17, 24, 48])

    sizes.slice(1).forEach((size, at) => {
      expect(size - sizes[at]!).toBeGreaterThan(2)
    })
    expect(sizes[3]!).toBeGreaterThan(sizes[2]! * 1.3)
  })
})
