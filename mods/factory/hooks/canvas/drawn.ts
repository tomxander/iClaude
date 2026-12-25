import type { Capture, Piece } from '../../types'
import { SECTION } from '../browser/redraw'
import { drawingOf } from '../panes/pictures'

/**
 * The studio's own small drawings, and a screen as it lies on the canvas. An
 * app draws an Svg as a picture, so what is of the app's look alone is grey
 * that reads on light and dark; coral marks what is picked.
 */

const PICKED = '#D97757'
const GREY = '#8A8880'
const FAINT = '#80808066'

/** Room round a screen, for the handles of a part at its edge. */
export const EDGE = 6

/** The window a page is seen through, and the corners it has on the canvas. */
export const windowOf = (width: 390 | 1440) =>
  width === 390
    ? { across: 390, down: 844, round: 36 }
    : { across: 1440, down: 900, round: 16 }

/** Of a page longer than this the canvas shows the start. */
const MOST_SECTIONS = 8

const svg = (width: number, height: number, inner: string, from = 0) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 ${from} ${width} ${height}">${inner}</svg>`

const round1 = (value: number) => Math.round(value * 10) / 10

/** Nothing to see: what gives a place its size in pixels. */
export const strut = (width: number, height: number) => svg(width, height, '')

/**
 * The dotted ground. Far larger than any pane, so that the app shrinks it to
 * the canvas's width, and taller than the canvas, which cuts what is over.
 */
export function ground(room: number, height: number): string {
  // Whole tiles, an odd number of them: the same margin on both sides.
  const width = (Math.floor(room / 32) * 2 + 1) * 16

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 4}" height="${height * 4}" viewBox="0 0 ${width} ${height}">` +
    '<defs><pattern id="dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="8" cy="8" r="0.9" fill="#80808055"/></pattern></defs>' +
    `<rect width="${width}" height="${height}" fill="url(#dots)"/></svg>`
  )
}

/** One stretch of a screen on the canvas, to be put right under the last. */
export type Stretch = { source: string; width: number; height: number }

const boxAt = ({ x, y, w, h }: Piece, scale: number) => ({
  left: EDGE + x * scale - 1.5,
  top: EDGE + y * scale - 1.5,
  wide: w * scale + 3,
  tall: h * scale + 3,
})

function handles(piece: Piece, scale: number): string {
  const { left, top, wide, tall } = boxAt(piece, scale)
  const handle = (x: number, y: number) =>
    `<rect x="${round1(x - 3)}" y="${round1(y - 3)}" width="6" height="6" rx="1" fill="#fff" stroke="${PICKED}"/>`

  return (
    `<rect x="${round1(left)}" y="${round1(top)}" width="${round1(wide)}" height="${round1(tall)}" rx="2" fill="none" stroke="${PICKED}" stroke-width="1.5"/>` +
    handle(left, top) +
    handle(left + wide, top) +
    handle(left, top + tall) +
    handle(left + wide, top + tall)
  )
}

/** How many sections of a page the canvas shows. */
const countOf = (capture: Capture, isWhole: boolean) =>
  isWhole ? Math.min(drawingOf(capture, 0, true).sections, MOST_SECTIONS) : 1

/** Whether a page goes on under what the canvas shows of it. */
export const isCut = (capture: Capture) =>
  drawingOf(capture, 0, true).sections > MOST_SECTIONS

/** How tall a screen is drawn: all of it, or the window's height alone. */
export function heightOn(capture: Capture, isWhole: boolean): number {
  if (!isWhole) return windowOf(capture.w === 390 ? 390 : 1440).down

  const { sections } = drawingOf(capture, 0, true)

  return sections > MOST_SECTIONS ? MOST_SECTIONS * SECTION : capture.h
}

/**
 * A screen as it lies on the canvas, in stretches: an Svg holds only so much.
 * The edge and the handles are drawn over all of them, each showing its part.
 */
export function boardOf(
  capture: Capture,
  scale: number,
  { isWhole, picked, isPicked }: {
    isWhole: boolean
    picked?: Piece | undefined
    isPicked?: boolean // the screen itself
  },
): Stretch[] {
  const { round } = windowOf(capture.w === 390 ? 390 : 1440)
  const tall = heightOn(capture, isWhole)
  const width = Math.round(capture.w * scale) + EDGE * 2
  const height = Math.round(tall * scale) + EDGE * 2
  const edge = `x="${EDGE}" y="${EDGE}" width="${round1(capture.w * scale)}" height="${round1(tall * scale)}" rx="${round1(round * scale)}"`
  const marks =
    `<rect ${edge} fill="none" stroke="${isPicked ? PICKED : FAINT}"${isPicked ? ' stroke-width="2"' : ''}/>` +
    (picked && picked.w > 0 ? handles(picked, scale) : '')
  const count = countOf(capture, isWhole)
  const ends = Array.from({ length: count }, (_, at) =>
    at === count - 1 ? height : Math.round(EDGE + (at + 1) * SECTION * scale),
  )

  return ends.map((end, at) => {
    const from = ends[at - 1] ?? 0
    const inner = drawingOf(capture, at, true).svg.replace(
      /^<svg [^>]*?width="(\d+(?:\.\d+)?)" height="(\d+(?:\.\d+)?)"/,
      (_, w: string, h: string) =>
        `<svg x="${EDGE}" y="${round1(EDGE + at * SECTION * scale)}" width="${round1(Number(w) * scale)}" height="${round1(Number(h) * scale)}"`,
    )

    return {
      width,
      height: end - from,
      source: svg(
        width,
        end - from,
        `<defs><clipPath id="board-edge"><rect ${edge}/></clipPath></defs><g clip-path="url(#board-edge)">${inner}</g>${marks}`,
        from,
      ),
    }
  })
}

/** A screen's small picture, with the edge and the corners it has at large. */
export const framed = (
  source: string,
  width: number,
  height: number,
  round: number,
) => {
  const edge = `x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="${round1(round)}"`

  return svg(
    width,
    height,
    `<defs><clipPath id="small-edge"><rect ${edge}/></clipPath></defs><g clip-path="url(#small-edge)">${source}</g><rect ${edge} fill="none" stroke="${FAINT}"/>`,
  )
}

const ICONS = {
  undo: '<path d="M10.5 8.2 7 11.7l3.5 3.5M7.5 11.7H17a4 4 0 0 1 0 8h-2.5"/>',
  redo: '<path d="M17.5 8.2 21 11.7l-3.5 3.5M20.5 11.7H11a4 4 0 0 0 0 8h2.5"/>',
  minus: '<path d="M9 14h10"/>',
  plus: '<path d="M9 14h10M14 9v10"/>',
  close: '<path d="M10 10l8 8M18 10l-8 8"/>',
  go: '<path d="M11.5 9.5 16 14l-4.5 4.5"/>',
  down: '<path d="M7.2 11.8 11.7 16.3l4.5-4.5"/>',
  shown:
    '<path d="M6.5 14s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5Z"/><circle cx="14" cy="14" r="2.2"/>',
  hidden:
    '<path d="M6.5 14s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5ZM8 20 20 8"/>',
}

export type Icon = keyof typeof ICONS

/** Where an icon's ink ends: as wide as it is drawn where it closes a line. */
export const ENDS = { plus: 20, close: 19, go: 17, shown: 23 }

export const icon = (name: Icon, isOff = false, width = 28) =>
  svg(
    width,
    28,
    `<g fill="none" stroke="${GREY}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"${isOff ? ' opacity="0.4"' : ''}>${ICONS[name]}</g>`,
  )

/** A colour's dot, which closes a line: its ink ends where the drawing does. */
export const dot = (colour: string) =>
  svg(
    17,
    24,
    `<circle cx="8.5" cy="12" r="8" fill="${colour}" stroke="#80808080"/>`,
  )

/** One colour of a palette; the one in use has a ring inside its edge. */
export const swatch = (colour: string, isOn: boolean) =>
  svg(
    20,
    24,
    isOn
      ? `<circle cx="10" cy="12" r="9" fill="none" stroke="${GREY}" stroke-width="2"/><circle cx="10" cy="12" r="6" fill="${colour}" stroke="#80808080"/>`
      : `<circle cx="10" cy="12" r="9" fill="${colour}" stroke="#80808080"/>`,
  )

/**
 * A screen whose picture is still to come, as large as it will be; `inset` is
 * the room it leaves round itself, as a picture on the canvas does.
 */
export const blank = (width: number, height: number, round: number, inset = 0) =>
  svg(
    width,
    height,
    `<rect x="${inset + 0.5}" y="${inset + 0.5}" width="${width - inset * 2 - 1}" height="${height - inset * 2 - 1}" rx="${round1(round)}" fill="#80808014" stroke="${FAINT}"/>`,
  )
