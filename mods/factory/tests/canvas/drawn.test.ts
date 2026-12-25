import { describe, expect, test } from 'claude-code/testing'

import { PIN_ROOM, screenOf } from '../../hooks/canvas/drawn'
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
