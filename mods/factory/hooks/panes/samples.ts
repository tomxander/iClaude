import { hexOf } from '../checks/token-colour'
import type { ColourToken, Shade } from '../checks/token-colour'
import { tag } from '../browser/clean'

/** A drawing of a token, made of what was read of its value alone. */
export type Sample = {
  source: string
  alt: string
  width: number
  height: number
}

/** Seen on a light pane and on a dark one. */
const EDGE = { stroke: '#808080', 'stroke-opacity': 0.45, 'stroke-width': 1 }

const INK = '#808080'

/** A family as an attribute holds it, whatever else the value has in it. */
const familyOf = (value: string) =>
  value.replace(/[^\p{L}\p{N}\s,"'._-]/gu, '').slice(0, 300)

function sampleOf(
  width: number,
  height: number,
  alt: string,
  ...shapes: string[]
): Sample {
  const size = { width: Math.ceil(width), height: Math.ceil(height) }

  return {
    ...size,
    alt,
    source: tag(
      'svg',
      {
        xmlns: 'http://www.w3.org/2000/svg',
        ...size,
        viewBox: `0 0 ${size.width} ${size.height}`,
      },
      shapes.join(''),
    ),
  }
}

/** The colour; one for text as letters on what they are to be read on. */
export function swatch({ name, solid, ground, isText }: ColourToken): Sample {
  const asText = isText && ground !== undefined
  const box = { x: 0.5, y: 0.5, width: 43, height: 27, rx: 6 }

  return sampleOf(
    44,
    28,
    solid ? `The colour ${name}` : `${name} can’t be shown`,
    tag('rect', {
      ...box,
      fill: solid ? hexOf(asText ? ground : solid) : 'none',
      ...EDGE,
      ...(!solid && { 'stroke-dasharray': '3 3' }),
    }),
    asText && solid
      ? tag(
          'text',
          {
            x: 22,
            y: 19.5,
            'text-anchor': 'middle',
            'font-size': 15,
            'font-weight': 600,
            'font-family': 'sans-serif',
            fill: hexOf(solid),
          },
          'Aa',
        )
      : '',
  )
}

/** Larger than this a size is one of something else than text to be read. */
const MOST_TYPE = 200

/** Letters in a family at a size, as large as they are; none past reason. */
export function letters(
  name: string,
  family: string,
  size: number,
  paper: { ink: string; bg: string },
  width: number,
): Sample | undefined {
  if (!(size >= 4 && size <= MOST_TYPE)) return undefined

  // An em of room to a letter or two: what is cut off is none of them.
  const text = ['The quick brown fox', 'Quick fox', 'Aa'].find(
    each => each.length * size * 0.62 + 24 <= width,
  )
  const height = Math.max(size * 1.35, 20) + 12

  return sampleOf(
    width,
    height,
    `Text in ${name}`,
    tag('rect', {
      x: 0.5,
      y: 0.5,
      width: width - 1,
      height: Math.ceil(height) - 1,
      rx: 6,
      fill: paper.bg,
      ...EDGE,
    }),
    tag(
      'text',
      {
        x: 12,
        y: height / 2 + size * 0.34,
        'font-size': size,
        'font-family': familyOf(family),
        fill: paper.ink,
      },
      text ?? 'Aa',
    ),
  )
}

/** Longer than this a length is one of the page, and no step to compare. */
export const MOST_BAR = 160

/** A length at its size. */
export const bar = (name: string, length: number): Sample =>
  sampleOf(
    MOST_BAR,
    12,
    `${length} pixels, ${name}`,
    tag('rect', {
      x: 0,
      y: 0,
      width: Math.max(length, 1),
      height: 12,
      rx: Math.min(2, length / 2),
      fill: INK,
    }),
  )

const SIDE = 56

/** A corner that round: in pixels, or as a share of the side. */
export const corner = (name: string, radius: number): Sample =>
  sampleOf(
    SIDE,
    SIDE,
    `A corner of ${name}`,
    tag('rect', {
      x: 1,
      y: 1,
      width: SIDE - 2,
      height: SIDE - 2,
      rx: Math.min(Math.max(radius, 0), SIDE / 2),
      fill: INK,
      'fill-opacity': 0.18,
      stroke: INK,
      'stroke-width': 2,
    }),
  )

/** Steps in which a blur is drawn: a filter is none of what may be drawn. */
const STEPS = 12

/** A card with the shadow, on the app's own background. */
export function shadowed(
  name: string,
  layers: Shade[],
  { bg, card }: { bg: string; card: string },
): Sample {
  const [w, h] = [76, 44]
  const reach = Math.min(
    Math.max(
      12,
      ...layers.map(
        ({ x, y, blur, spread }) =>
          Math.max(Math.abs(x), Math.abs(y)) + blur + Math.max(spread, 0),
      ),
    ),
    48,
  )
  const [width, height] = [w + 2 * reach, h + 2 * reach]
  const casts = layers.toReversed().flatMap(({ x, y, blur, spread, colour }) => {
    const steps = blur > 0 ? STEPS : 1
    // Laid over each other they come to the colour's own strength.
    const alpha = 1 - (1 - Math.min(colour.alpha, 0.99)) ** (1 / steps)

    return Array.from({ length: steps }, (_, at) => {
      const grown = spread + blur * (0.75 - (1.5 * (at + 0.5)) / steps)

      return tag('rect', {
        x: reach + x - grown,
        y: reach + y - grown,
        width: Math.max(w + 2 * grown, 0),
        height: Math.max(h + 2 * grown, 0),
        rx: Math.max(6 + grown, 0),
        fill: hexOf(colour.rgb),
        'fill-opacity': Number(alpha.toFixed(4)),
      })
    })
  })

  return sampleOf(
    width,
    height,
    `A card with ${name}`,
    tag('rect', { x: 0, y: 0, width, height, rx: 6, fill: bg }),
    ...casts,
    tag('rect', { x: reach, y: reach, width: w, height: h, rx: 6, fill: card }),
  )
}
