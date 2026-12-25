import type { Capture, Piece } from '../../types'
import { escaped, tag } from '../browser/clean'
import { footIn } from '../browser/redraw'
import { windowDrawn } from '../panes/pictures'

/**
 * The studio's own small drawings, and a screen as it lies on the canvas. An
 * app draws an Svg as a picture, so what is of the app's look alone is grey
 * that reads on light and dark; coral marks what is picked.
 */

const PICKED = '#D97757'
const GREY = '#8A8880'
const FAINT = '#80808066'

/** The window a page is seen through, and the corners it has on the canvas. */
export const windowOf = (width: 390 | 1440) =>
  width === 390
    ? { across: 390, down: 844, round: 32 }
    : { across: 1440, down: 900, round: 24 }

const svg = (width: number, height: number, inner: string, from = 0) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 ${from} ${width} ${height}">${inner}</svg>`

const round1 = (value: number) => Math.round(value * 10) / 10

/** Nothing to see: what gives a place its size in pixels. */
export const strut = (width: number, height: number) => svg(width, height, '')

const downOf = ({ w }: Capture) => windowOf(w === 390 ? 390 : 1440).down

/** How far the next look at a long screen goes on: some of it is seen twice. */
const onOf = (capture: Capture, down: number) =>
  Math.round((down - footIn(capture, down)) * 0.83)

/**
 * How often one goes on to see a long screen to its end, and once at least,
 * where so much of its window is on show.
 */
export const looksAt = (capture: Capture, down = downOf(capture)): number =>
  1 + Math.max(0, Math.ceil((capture.h - down) / onOf(capture, down)))

/** Where such a look at a screen starts, in its pixels. */
const startOf = (capture: Capture, look: number, down: number): number =>
  Math.max(0, Math.min(look * onOf(capture, down), capture.h - down))

/**
 * Where a part stands in the window at a look, as much of it as shows there;
 * undefined where it is over or under that.
 */
export function placeIn(
  capture: Capture,
  { y, h }: Piece,
  look: number,
  down = downOf(capture),
): { top: number; tall: number; isWhole: boolean } | undefined {
  const foot = footIn(capture, down)
  // What is held at the window's foot is there at every look.
  const isHeld = foot > 0 && y >= capture.h - foot
  const at = y - (isHeld ? capture.h - down : startOf(capture, look, down))
  const top = Math.max(at, 0)
  const low = Math.min(at + h, isHeld ? down : down - foot)

  return low > top
    ? { top, tall: low - top, isWhole: low - top >= h - 1 }
    : undefined
}

/** The look that has a part in its window, the first where several have. */
export function lookFor(
  capture: Capture,
  piece: Piece,
  down = downOf(capture),
): number {
  const looks = [...Array(looksAt(capture, down)).keys()]

  return (
    looks.find(look => placeIn(capture, piece, look, down)?.isWhole) ??
    looks.findLast(look => startOf(capture, look, down) <= piece.y) ??
    0
  )
}

/** A number on a part, as large on every screen, and the part it is of. */
export type Pin = { number: number; piece: Piece }

/** Read on light and on dark, and white is read on it. */
const BADGE = '#767570'

const badge = (x: number, y: number, number: number) =>
  `<circle cx="${round1(x)}" cy="${round1(y)}" r="11" fill="${BADGE}"/>` +
  `<text x="${round1(x)}" y="${round1(y + 4.2)}" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="12" font-weight="600" fill="#FFF">${number}</text>`

/** The same by itself, beside what is said of it. */
export const numbered = (number: number) => svg(24, 24, badge(12, 12, number))

/** How near each other two numbers can stand, and both be read. */
const APART = 26

type Rect = {
  left: number
  top: number
  wide: number
  tall: number
  scale: number // of the page it is of
}

/** How far the line round what is picked stands off it, where it can. */
const CLEAR = 3
/** What stays free between it and the words of a neighbour, and its own. */
const AIR = 2
const OWN_AIR = 1

/**
 * Marks what is picked: a line round it, clear of it where there is room, and
 * nearer on a side where it would run over words that stand there, or just
 * inside its own edge.
 */
export function outline(
  { left, top, wide, tall }: Omit<Rect, 'scale'>,
  within: Pick<Rect, 'wide' | 'tall'>,
  words: Omit<Rect, 'scale'>[] = [], // of its neighbours
  own?: Omit<Rect, 'scale'>, // words, that it goes round
): string {
  const low = top + tall
  const far = left + wide
  const isOver =
    (line: Omit<Rect, 'scale'>, air: number) =>
    (each: Omit<Rect, 'scale'>) =>
      each.left < line.left + line.wide + air &&
      line.left < each.left + each.wide + air &&
      each.top < line.top + line.tall + air &&
      line.top < each.top + each.tall + air
  /** The most it can stand off a side with a line so thick, where it can. */
  const offOf = (
    lineAt: (off: number) => Omit<Rect, 'scale'>,
    [air, ownAir]: readonly [number, number],
  ) =>
    [CLEAR, 2.5, 2, 1.5, 1, 0.5, 0, -0.5, -1, -1.5, -2].find(
      each =>
        !words.some(isOver(lineAt(each), air)) &&
        !(own && isOver(lineAt(each), ownAir)(own)),
    )
  const sidesOf = (thick: number, airs: readonly [number, number]) => {
    const half = thick / 2

    return [
      offOf(off => ({ left, top: top - off - half, wide, tall: thick }), airs),
      offOf(off => ({ left, top: low + off - half, wide, tall: thick }), airs),
      offOf(off => ({ left: left - off - half, top, wide: thick, tall }), airs),
      offOf(off => ({ left: far + off - half, top, wide: thick, tall }), airs),
    ]
  }
  // Clear of both, with a thinner line where they stand near, else only not
  // over them.
  const [thick, sides] = (
    [
      [2, sidesOf(2, [AIR, OWN_AIR])],
      [1, sidesOf(1, [1, OWN_AIR])],
      [1, sidesOf(1, [0.5, 0.5])],
    ] as const
  ).find(([, all]) => all.every(off => off !== undefined)) ?? [
    1,
    sidesOf(1, [0, 0]),
  ]
  const [over = 1, under = 1, before = 1, after = 1] = sides
  const x = Math.max(left - before, 1)
  const y = Math.max(top - over, 1)
  const right = Math.min(far + after, within.wide - 1)
  const bottom = Math.min(low + under, within.tall - 1)

  return right <= x || bottom <= y
    ? ''
    : `<rect x="${round1(x)}" y="${round1(y)}" width="${round1(right - x)}" height="${round1(bottom - y)}" rx="6" fill="none" stroke="${PICKED}" stroke-width="${thick}"/>`
}

/** The size a page's drawing says it has, which here is the canvas's to say. */
const HEAD = /^<svg xmlns="[^"]*" width="[^"]*" height="[^"]*"/

/** How a screen lies on the canvas. */
export type Lying = {
  scale: number
  down?: number // so much of its window is on show, all where it isn't told
  look?: number // of a long one, from 0
  picked?: Piece | undefined
  isPicked?: boolean // the screen itself
  free?: number // round it, for the ring of a picked one or for the numbers
  isDim?: boolean // it only stands beside
  pins?: Pin[]
}

/** The room round a screen that can be picked, on every side. */
export const RING = 5

/** The room round one with numbers on it, for them to reach over its edge. */
export const PIN_ROOM = 8

/**
 * A screen as it lies on the canvas: what its window shows of it, with its
 * edge and corners, and on it what is picked and the numbers of the check.
 */
export function screenOf(
  capture: Capture,
  {
    scale,
    down = downOf(capture),
    look = 0,
    picked,
    isPicked = false,
    free = 0,
    isDim = false,
    pins = [],
  }: Lying,
): {
  source: string
  width: number
  height: number
  badges: { number: number; x: number; y: number }[]
} {
  const { across, round } = windowOf(capture.w === 390 ? 390 : 1440)
  const width = Math.round(across * scale)
  const height = Math.round(down * scale)
  const radius = round1(round * scale)
  const page = windowDrawn(
    capture,
    startOf(capture, look, down),
    Math.round(down),
  ).replace(HEAD, `<svg width="${width}" height="${height}"`)
  const rectOf = (piece: Piece | undefined): Rect | undefined => {
    const its = piece && placeIn(capture, piece, look, down)

    return (
      its && {
        left: piece.x * scale,
        top: its.top * scale,
        wide: piece.w * scale,
        tall: its.tall * scale,
        scale,
      }
    )
  }
  // What is read there, for no number to lie on it.
  const words = (capture.pieces ?? []).flatMap(piece => {
    const rect =
      pins.length > 0 && piece.words !== undefined && !piece.isHidden
        ? rectOf(piece)
        : undefined

    return rect ? [{ of: piece.at, ink: inkOf(piece, rect) }] : []
  })
  const badges = badgesOf(
    pins.flatMap(({ number, piece }) => {
      const rect = rectOf(bodyOf(capture.pieces ?? [], piece))

      return rect ? [{ number, of: piece.at, its: inkOf(piece, rect) }] : []
    }),
    words,
    { width, height, free },
  )
  const edge = (inset: number, line: string, thick: number) =>
    `<rect x="${inset}" y="${inset}" width="${width - inset * 2}" height="${height - inset * 2}" rx="${round1(Math.max(radius - inset, 0))}" fill="none" stroke="${line}" stroke-width="${thick}"/>`
  const outlined = rectOf(picked)
  const beside =
    picked && outlined
      ? besideOf(capture.pieces ?? [], picked).flatMap(piece => {
          const rect = rectOf(piece)

          return rect ? [lettersOf(piece, inkOf(piece, rect))] : []
        })
      : []
  const drawn =
    `<defs><clipPath id="board-edge"><rect width="${width}" height="${height}" rx="${radius}"/></clipPath></defs>` +
    `<g clip-path="url(#board-edge)"${isDim ? ' opacity="0.4"' : ''}>${page}</g>` +
    edge(0.5, FAINT, 1) +
    // One grey, clear of the screen, that is seen on light and on dark.
    (isPicked ? edge(-3.5, GREY, 3) : '') +
    (outlined && outlined.wide > 0
      ? outline(
          outlined,
          { wide: width, tall: height },
          beside,
          picked?.words === undefined
            ? undefined
            : lettersOf(picked, inkOf(picked, outlined)),
        )
      : '') +
    badges.map(({ number, x, y }) => badge(x, y, number)).join('')
  return {
    width,
    height,
    badges,
    source: svg(
      width + free * 2,
      height + free * 2,
      free > 0
        ? `<g transform="translate(${free} ${free})">${drawn}</g>`
        : drawn,
    ),
  }
}

/** The words round a part: not its own, and not of what it stands in. */
function besideOf(pieces: Piece[], picked: Piece): Piece[] {
  const at = pieces.findIndex(each => each.at === picked.at)
  const isIn = (piece: Piece, holder: number): boolean =>
    piece.in >= 0 && (piece.in === holder || isIn(pieces[piece.in]!, holder))

  return pieces.filter(
    (each, own) =>
      own !== at &&
      each.words !== undefined &&
      !each.isHidden &&
      !isIn(each, at) &&
      !isIn(pieces[at] ?? picked, own),
  )
}

/** The letters themselves, without the air that their lines have. */
function lettersOf({ size, leading }: Piece, ink: Rect): Rect {
  if (size === undefined || leading === undefined) return ink

  const air = Math.max(0, ((leading - size) / 2) * ink.scale)

  return {
    ...ink,
    top: ink.top + air,
    tall: Math.max(0, ink.tall - air * 2),
  }
}

type Badge = { number: number; x: number; y: number }

/** What a number takes from its middle on, its line included. */
const REACH = 12

/** The same from a part it stands beside: clear of a line round that, too. */
const BESIDE = REACH + 7

/** What of a part is seen: a text no further than its words are long. */
function inkOf({ kind, words, fill, size, align }: Piece, rect: Rect): Rect {
  const isBare = /^(Text|Heading|Link)$/.test(kind) && isClear(fill)

  if (!isBare || words === undefined || size === undefined) return rect

  // Of a text in several lines the box is about what is seen.
  const long = [...words].length * size * LETTER * rect.scale
  const wide = Math.min(rect.wide, long)

  return {
    ...rect,
    wide,
    left:
      rect.left +
      (align === 'right'
        ? rect.wide - wide
        : align === 'center'
          ? (rect.wide - wide) / 2
          : 0),
  }
}

/**
 * What of a part is seen as its box: one with no fill of its own is as large
 * as all in it, which may have nothing at its corners.
 */
function bodyOf(pieces: Piece[], piece: Piece): Piece {
  if (!isClear(piece.fill)) return piece

  const from = pieces.indexOf(piece)
  const isOf = ({ in: at }: Piece): boolean =>
    at === from || (at >= 0 && isOf(pieces[at]!))
  const [largest] = pieces
    .filter(each => !each.isHidden && !isClear(each.fill) && isOf(each))
    .toSorted((one, other) => other.w * other.h - one.w * one.h)

  return largest ?? piece
}

/** How wide a letter is, about, as a share of the text's size. */
const LETTER = 0.56

const isClear = (fill: string | undefined) =>
  fill === undefined || fill === 'transparent' || /,\s*0\)$/.test(fill)

/** How much of a number's square lies on something. */
const covered = ({ x, y }: { x: number; y: number }, its: Rect): number =>
  Math.max(
    0,
    Math.min(x + REACH, its.left + its.wide) - Math.max(x - REACH, its.left),
  ) *
  Math.max(
    0,
    Math.min(y + REACH, its.top + its.tall) - Math.max(y - REACH, its.top),
  )

/**
 * The numbers, each on the outer corner of its part or right beside it: there
 * where it lies on the least of what the screen says, and on no other number.
 */
function badgesOf(
  all: { number: number; of: number; its: Rect }[],
  words: { of: number; ink: Rect }[],
  { width, height, free }: { width: number; height: number; free: number },
): Badge[] {
  const placed: Badge[] = []
  const inside = (value: number, most: number) =>
    Math.min(Math.max(value, REACH - free), most + free - REACH)

  for (const { number, of, its } of all) {
    const { left, top, wide, tall } = its
    const right = left + wide
    const low = top + tall
    const middle = top + tall / 2
    const corners = [
      { x: right, y: top },
      { x: right + BESIDE, y: middle },
      { x: left, y: top },
      { x: right, y: low },
      { x: left, y: low },
      { x: left - BESIDE, y: middle },
    ]
    const places = corners.flatMap(({ x, y }, at) =>
      // Where another has it, further along the part's edge.
      [0, ...placed.keys()].map((_, step) => ({
        x: inside(x + (x > left ? -1 : 1) * step * APART, width),
        y: inside(y, height),
        cost: at * 6 + step * 20,
      })),
    )
    const costOf = ({ x, y, cost }: (typeof places)[number]) =>
      cost +
      words.reduce(
        // The corner of a box is clear, and that of a text is a letter.
        (sum, each) =>
          sum +
          (each.of === of && each.ink.tall > REACH * 2.5
            ? 0
            : covered({ x, y }, each.ink)),
        0,
      ) +
      placed.filter(
        each => Math.abs(each.x - x) < APART && Math.abs(each.y - y) < APART,
      ).length *
        10_000
    const { x, y } = places.reduce((best, each) =>
      costOf(each) < costOf(best) ? each : best,
    )

    placed.push({ number, x, y })
  }

  return placed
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
  minus: '<path d="M10 14h8"/>',
  plus: '<path d="M10 14h8M14 10v8"/>',
  close: '<path d="M10 10l8 8M18 10l-8 8"/>',
  go: '<path d="M11.5 9.5 16 14l-4.5 4.5"/>',
  back: '<path d="M16 9.5 11.5 14l4.5 4.5"/>',
}

export type Icon = keyof typeof ICONS

/** Where the ink of what closes a line ends: as wide as it is drawn there. */
export const CLOSE_END = 19

export const icon = (name: Icon, isOff = false, width = 28) =>
  svg(
    width,
    28,
    `<g fill="none" stroke="${GREY}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"${isOff ? ' opacity="0.4"' : ''}>${ICONS[name]}</g>`,
  )

const SIGNS = {
  phone:
    '<rect x="4" y="2" width="8" height="12" rx="1.5"/><path d="M7.3 12h1.4"/>',
  laptop: '<path d="M3.5 10.5v-7h9v7M1.5 12.8h13"/>',
  arrow: '<path d="M2.5 8h11M9.5 4l4 4-4 4"/>',
  text: '<path d="M3.5 4.7V3.4h9v1.3M8 3.4v9.2M6 12.6h4"/>',
  button:
    '<rect x="1.8" y="4.6" width="12.4" height="6.8" rx="1.6"/><path d="M5.5 8h5"/>',
  link: '<path d="M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2-2a2.6 2.6 0 0 0-3.7-3.7l-.8.8M9.2 6.8a2.6 2.6 0 0 0-3.7 0l-2 2a2.6 2.6 0 0 0 3.7 3.7l.8-.8"/>',
  field:
    '<rect x="1.8" y="4.6" width="12.4" height="6.8" rx="1.6"/><path d="M4.6 6.6v2.8"/>',
  picture:
    '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="m2.6 11.6 3.2-3.4 2.4 2.4 1.8-1.8 3.4 3"/>',
  tick: '<path d="M.8 8.6l3.2 3.2L10.8 4.8"/>',
  group:
    '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5" stroke-dasharray="2.2 1.8"/>',
}

export type Sign = keyof typeof SIGNS

/** A sign beside words, as small as they are. */
export const sign = (name: Sign) =>
  svg(
    16,
    16,
    `<g fill="none" stroke="${GREY}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${SIGNS[name]}</g>`,
  )

/** One small drawing in grey lines, for what a setting can be. */
const drawing = (inner: string, thick = 1.4) =>
  svg(
    18,
    18,
    `<g fill="none" stroke="${GREY}" stroke-width="${thick}" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`,
  )

const block = (width: number, height: number, round = 0.8) =>
  `<rect x="${9 - width / 2}" y="${9 - height / 2}" width="${width}" height="${height}" rx="${round}" fill="${GREY}" stroke="none"/>`

const frame = (width: number, height: number, isDashed = false) =>
  `<rect x="${9 - width / 2}" y="${9 - height / 2}" width="${width}" height="${height}" rx="2"${isDashed ? ' stroke-dasharray="1.6 2"' : ''}/>`

/** Which way a space goes: at the sides, over and under, or all round. */
export type Way = 'across' | 'down'

/** As round as it gets: nothing of its two ends is straight. */
const PILL = '<rect x="1.5" y="4" width="15" height="10" rx="5"/>'

/** The roundest that is still seen as a corner in so small a drawing. */
const MOST_ROUND = 11

/** One corner of a box, which is filled for its form to be seen. */
const cornerOf = (round: number) => {
  const line = `M3 16V${round1(3 + round)}${round ? `A${round1(round)} ${round1(round)} 0 0 1 ${round1(3 + round)} 3` : ''}H16`

  return drawing(
    `<path d="${line}V16Z" fill="${FAINT}" stroke="none"/><path d="${line}"/>`,
    1.6,
  )
}

/**
 * A corner as round as it is beside the roundest of them, each of several to
 * be told from the next.
 */
export const cornerSign = (length: number, longest: number, isFull: boolean) =>
  isFull
    ? drawing(PILL)
    : cornerOf((Math.min(1, length / Math.max(longest, 16)) * MOST_ROUND))

/** How large the letters of the smallest and of the largest size are drawn. */
const LETTER_FROM = 9
const LETTER_TO = 23

/**
 * An A for each of some sizes, the smallest first: larger by how much larger
 * the size is, and always by a little, so that each is told from the next.
 */
export function letterSizes(lengths: number[]): number[] {
  const from = Math.log(Math.max(lengths[0] ?? 1, 1))
  const far = Math.log(Math.max(lengths.at(-1) ?? 1, 1)) - from
  const last = lengths.length - 1

  return lengths.map((length, at) => {
    const share =
      last < 1 || far <= 0
        ? 0.4
        : ((Math.log(Math.max(length, 1)) - from) / far + at / last) / 2

    return round1(LETTER_FROM + share * (LETTER_TO - LETTER_FROM))
  })
}

/** The steps of a kind of setting, the first the least of three. */
export const PICTURES = {
  inside: (step: number, way: Way) => {
    const left = 11 - step * 3.6

    return drawing(
      frame(16, 16) +
        (way === 'across' ? block(left, 11.5) : block(11.5, left)),
    )
  },
  around: (step: number, way?: Way) => {
    const far = 9 + step * 3.4

    return drawing(
      frame(way === 'down' ? 16 : far, way === 'across' ? 16 : far, true) +
        block(way === 'down' ? 11 : 5.4, way === 'across' ? 11 : 5.4),
    )
  },
  between: (step: number) => {
    const half = 1.8 + step * 2.1

    return drawing(`<path d="M${9 - half} 3v12M${9 + half} 3v12"/>`, 2)
  },
  corner: (step: number) =>
    step === 2 ? drawing(PILL) : cornerOf(step === 0 ? 0 : 5),
  lines: (step: number) => {
    const far = 3 + step * 1.8

    return drawing(`<path d="M3 ${9 - far}h12M3 9h12M3 ${9 + far}h8"/>`)
  },
  left: () => drawing('<path d="M3 4.5h12M3 9h7M3 13.5h10"/>'),
  center: () => drawing('<path d="M3 4.5h12M5.5 9h7M4 13.5h10"/>'),
  right: () => drawing('<path d="M3 4.5h12M8 9h7M5 13.5h10"/>'),
}

/** Letters as large or as heavy as a choice makes them. */
export const letters = (text: string, size: number, weight: number) =>
  svg(
    21,
    13,
    `<text x="10.5" y="12" text-anchor="middle" font-family="system-ui, sans-serif" font-size="${size}" font-weight="${weight}" fill="${GREY}">${escaped(text)}</text>`,
  )

/** How high a capital is, as a share of the text's size. */
const CAPITAL = 0.727

/**
 * The A of a text size: on the line that all of them stand on, side by side,
 * or level with the letters of its name, which are a little over the middle
 * of their line, where they stand under each other.
 */
export const letterSign = (size: number, isInLine = false) =>
  svg(
    28,
    18,
    `<text x="0" y="${isInLine ? round1(7.8 + (size * CAPITAL) / 2) : 17}" font-family="Inter, system-ui, sans-serif" font-size="${size}" font-weight="600" fill="${GREY}">A</text>`,
  )

/** Where the break is in the bar of a length that has no room. */
const BREAK = 5

/**
 * A length by itself, as long as it is beside the longest, clear of its name.
 * One that is longer than that has a break in it.
 */
export const lengthBar = (part: number, width: number) => {
  const wide = round1(Math.max(1, Math.min(part, 1) * (width - 6)))

  if (part > 1) {
    const to = wide - BREAK

    return svg(
      width,
      18,
      `<path d="M1 6H${to}l-2 6H1a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM${to + 3} 6H${wide - 1}a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H${to + 1}z" fill="${GREY}"/>`,
    )
  }

  return svg(
    width,
    18,
    `<rect x="0" y="6" width="${wide}" height="6" rx="${Math.min(1, wide / 2)}" fill="${GREY}"/>`,
  )
}

/** How wide a minus and a plus are, whose ink ends at the outer edge. */
export const STEP = 12

export const stepper = (is: 'minus' | 'plus', isOff: boolean) =>
  svg(
    STEP,
    28,
    `<path d="${is === 'minus' ? 'M1 14h8' : 'M3 14h8M7 10v8'}" fill="none" stroke="${GREY}" stroke-width="1.5" stroke-linecap="round"${isOff ? ' opacity="0.4"' : ''}/>`,
  )

/** An arrow at the end of a line, or at its start: its ink ends where it does. */
export const arrowOf = (way: 'go' | 'back' | 'down') =>
  svg(
    way === 'down' ? 12 : 8,
    16,
    `<path d="${{ go: 'M2 3.5 6.5 8 2 12.5', back: 'M6 3.5 1.5 8 6 12.5', down: 'M1.5 5.8 6 10.3 10.5 5.8' }[way]}" fill="none" stroke="${GREY}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`,
  )

/** Which sides a setting is of, after its name. */
export const wayOf = (way: Way) =>
  svg(
    9,
    16,
    `<path d="${way === 'across' ? 'M1 8h7M3 6 1 8l2 2M6 6l2 2-2 2' : 'M5 4v8M3 6l2-2 2 2M3 10l2 2 2-2'}" fill="none" stroke="${GREY}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  )

/** A colour as a card, with a word in another on it where that is told. */
export const colourCard = (
  colour: string,
  width: number,
  height: number,
  word?: { text: string; ink: string },
) =>
  svg(
    width,
    height,
    tag('rect', {
      x: 0.5,
      y: 0.5,
      width: width - 1,
      height: height - 1,
      rx: 6,
      fill: colour,
      stroke: '#808080',
      'stroke-opacity': 0.5,
    }) +
      (word
        ? tag(
            'text',
            {
              x: width / 2,
              y: height / 2 + 5,
              'text-anchor': 'middle',
              'font-size': 14,
              'font-weight': 600,
              'font-family': 'Inter, system-ui, sans-serif',
              fill: word.ink,
            },
            escaped(word.text),
          )
        : ''),
  )

/** Words in one of the app's fonts, as far as this computer has it. */
export const specimen = (text: string, family: string, width: number) =>
  svg(
    width,
    26,
    tag(
      'text',
      {
        x: 0,
        y: 19,
        'font-size': 18,
        'font-weight': 600,
        // As an attribute holds it, whatever else the value has in it.
        'font-family': family
          .replace(/[^\p{L}\p{N}\s,"'._-]/gu, '')
          .slice(0, 300),
        fill: GREY,
      },
      escaped(text),
    ),
  )

/** A drawing shown at another size, with all that is in it. */
export const sized = (source: string, width: number, height: number) =>
  source.replace(
    HEAD,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"`,
  )

/** A screen whose picture is still to come, as large as it will be. */
export const blank = (
  width: number,
  height: number,
  round: number,
  free = 0, // round it, on every side
) =>
  svg(
    width,
    height,
    `<rect x="${free + 0.5}" y="${free + 0.5}" width="${width - free * 2 - 1}" height="${height - free * 2 - 1}" rx="${round1(round)}" fill="#80808014" stroke="${FAINT}"/>`,
  )
