// The boxes of elements: backgrounds, borders, hard shadows and outlines.

import { read, written } from './colours.mjs'
import { gradientOf } from './gradients.mjs'
import { tilesOf } from './tiles.mjs'
import { SIDES, bordersOf, cornersOf, isBevelled } from './tree.mjs'
import { isNear, nth, px, round, split } from './values.mjs'

const PICTURE = /^(IMG|VIDEO|CANVAS|IFRAME|OBJECT|EMBED)$/
const STROKES = /^(dashed|dotted|double)$/

/** An area grown on every side, or shrunk by less than nothing. */
const grown = ({ x, y, w, h }, by) => ({
  x: x - by,
  y: y - by,
  w: Math.max(w + 2 * by, 0),
  h: Math.max(h + 2 * by, 0),
})

/** Rounded corners as a box holds them. */
const cornered = corners => ({
  r: Math.max(...corners),
  ...(corners.some(r => r !== corners[0]) && { corners }),
})

/** Corners `by` further out; one that is square stays so. */
const outer = (corners, by) => corners.map(r => (r > 0 ? Math.max(r + by, 0) : 0))

const whole = ({ x, y, w, h }, corners) => ({
  x: round(x),
  y: round(y),
  w: round(w),
  h: round(h),
  corners,
})

/** The sides of a border with a width and a colour that shows. */
function sidesOf(element) {
  const { style } = element

  if (isBevelled(element)) {
    return SIDES.map(() => ({ width: 1, colour: [118, 118, 118, 1] }))
  }

  return SIDES.map((side, at) => ({
    width: bordersOf(element)[at],
    colour: read(style[`border-${side}-color`]),
    stroke: STROKES.exec(style[`border-${side}-style`])?.[0],
  }))
}

const isShown = ({ width, colour }) => width > 0 && colour[3] > 0

/** Four sides as a box holds them. */
function borderOf(sides) {
  if (!sides.some(isShown)) return {}

  return {
    border: sides.map(({ width, colour }) => [round(width), written(colour)]),
    ...(sides.some(({ stroke }) => stroke) && {
      strokes: sides.map(({ stroke }) => stroke ?? 'solid'),
    }),
  }
}

/** A box of nothing but borders, which is how CSS draws a triangle. */
function triangleOf(area, sides) {
  const [top, right, low, left] = sides.map(({ width }) => width)
  const isBare =
    isNear(area.w, left + right) &&
    isNear(area.h, top + low) &&
    sides.some(isShown)

  if (!isBare) return undefined

  const [wide, tall] = [area.w, area.h].map(round)
  const meets = `${round(left)} ${round(top)}`
  const edges = [
    `0 0L${wide} 0`,
    `${wide} 0L${wide} ${tall}`,
    `0 ${tall}L${wide} ${tall}`,
    `0 0L0 ${tall}`,
  ]

  return {
    k: 'svg',
    ...area,
    viewBox: `0 0 ${wide} ${tall}`,
    attrs: {},
    inner: edges
      .map((edge, at) =>
        isShown(sides[at])
          ? `<path d="M${edge}L${meets}z" fill="${written(sides[at].colour)}"/>`
          : '',
      )
      .join(''),
  }
}

/** The shadows of a box that have an edge; a blurred one is left out. */
function shadowsOf({ style }) {
  if (!style['box-shadow'] || style['box-shadow'] === 'none') return []

  return split(style['box-shadow'])
    .map(layer => {
      const words = split(layer, ' ')
      const isInset = words.includes('inset')
      const [dx = 0, dy = 0, blur = 0, spread = 0] = words
        .filter(word => /^-?[\d.]+px$/.test(word))
        .map(px)
      const css = words.filter(word => !/^(inset|-?[\d.]+px)$/.test(word)).join(' ')

      return { dx, dy, blur, spread, isInset, colour: read(css) }
    })
    .filter(
      ({ dx, dy, blur, spread, colour }) =>
        blur === 0 && colour[3] > 0 && (dx !== 0 || dy !== 0 || spread !== 0),
    )
    .reverse()
}

/** A shadow outside a box, of which only what the box does not cover shows. */
function castBy(area, corners, { dx, dy, spread, colour }, isOpaque) {
  const cast = grown({ ...area, x: area.x + dx, y: area.y + dy }, spread)
  const its = outer(corners, spread)
  const box = { k: 'box', border: [] }
  const fill = written(colour)

  if (cast.w === 0 || cast.h === 0) return []
  if (dx === 0 && dy === 0) {
    const border = Array(4).fill([round(spread), fill])

    return spread > 0 ? [{ ...box, ...cast, ...cornered(its), border }] : []
  }
  if (isOpaque) return [{ ...box, ...cast, ...cornered(its), fill }]

  // Beneath a box that is seen through CSS leaves its shadow out.
  const [right, low] = [area.x + area.w, area.y + area.h]
  const [castRight, castLow] = [cast.x + cast.w, cast.y + cast.h]
  const strip = (x, y, toX, toY) => ({ x, y, w: toX - x, h: toY - y })
  const [top, foot] = [Math.max(area.y, cast.y), Math.min(low, castLow)]

  return [
    strip(cast.x, cast.y, castRight, Math.min(area.y, castLow)),
    strip(cast.x, Math.max(low, cast.y), castRight, castLow),
    strip(cast.x, top, Math.min(area.x, castRight), foot),
    strip(Math.max(right, cast.x), top, castRight, foot),
  ]
    .filter(({ w, h }) => w > 0 && h > 0)
    .map(each => ({
      ...box,
      ...each,
      r: 0,
      fill,
      ...(its.some(Boolean) && { within: whole(cast, its) }),
    }))
}

/** A shadow inside a box, as the border it looks like. */
function insetIn(element, area, corners, { dx, dy, spread, colour }) {
  const [top, right, low, left] = bordersOf(element)
  const widths = [spread + dy, spread - dx, spread - dy, spread + dx]
  const inner = corners.map((r, at) =>
    Math.max(r - [left, right, right, left][at], 0),
  )

  return {
    k: 'box',
    x: area.x + left,
    y: area.y + top,
    w: Math.max(area.w - left - right, 0),
    h: Math.max(area.h - top - low, 0),
    ...cornered(inner),
    border: widths.map(width => [round(Math.max(width, 0)), written(colour)]),
  }
}

const URL_OF = /^url\("?(.*?)"?\)$/s

/** What one layer of a background paints in one of its tiles. */
function layerIn(layer, tile, box, area) {
  const isPicture = /^url\(/.test(layer)
  const gradient = isPicture ? undefined : gradientOf(layer, tile)

  if (!isPicture && !gradient) return []

  const isOne = !isPicture && new Set(gradient.stops).size === 1
  const paints = isPicture
    ? { isImage: true }
    : isOne
      ? { fill: gradient.stops[0] }
      : { gradient }

  if (tile === area) return [{ ...box, ...paints }]

  const x = Math.max(tile.x, area.x)
  const y = Math.max(tile.y, area.y)
  const w = Math.min(tile.x + tile.w, area.x + area.w) - x
  const h = Math.min(tile.y + tile.h, area.y + area.h) - y
  const isCut = w < tile.w - 0.01 || h < tile.h - 0.01
  const corners = box.corners ?? Array(4).fill(box.r)

  if (w <= 0 || h <= 0) return []

  return [
    {
      k: 'box',
      // One solid is cut to the box by hand; the rest keep their shape.
      ...(isOne ? { x, y, w, h } : tile),
      r: 0,
      border: [],
      ...paints,
      ...((box.r > 0 || (isCut && !isOne)) && { within: whole(area, corners) }),
    },
  ]
}

/** The layers of a background, the lowest first. */
function layersOf({ style, told }, area, box) {
  if (style['background-image'] === 'none') return []

  return split(style['background-image'])
    .map((layer, at) => ({ layer, at }))
    .reverse()
    .flatMap(({ layer, at }) => {
      if (/^(repeating-)?conic/.test(layer)) return [{ ...box, isImage: true }]

      const link = URL_OF.exec(layer)?.[1]
      const all = tilesOf(
        area,
        nth(style['background-size'], at),
        nth(style['background-position'], at),
        nth(style['background-repeat'], at),
        link && told.pictures?.[at],
      )
      // A picture repeated is one picture, of all it covers.
      const tiles = link && all.length !== 1 ? [area] : all

      return tiles.flatMap(tile => layerIn(layer, tile, box, area))
    })
}

/**
 * The boxes of an element over an area of it, the lowest first. The page's
 * ground has only its borders left: its background is the whole page's.
 */
export function boxesOf(element, area, isGround = false) {
  const { style, name } = element
  const corners = cornersOf(element)
  const box = { k: 'box', ...area, ...cornered(corners), border: [] }
  const sides = sidesOf(element)
  const triangle = !isGround && triangleOf(area, sides)

  if (triangle) return [triangle]
  if (PICTURE.test(name)) return [{ ...box, isImage: true }]

  const isBare = isGround || style['background-clip'] === 'text'
  const fill = isBare ? [0, 0, 0, 0] : read(style['background-color'])
  const own = { ...box, ...(fill[3] > 0 && { fill: written(fill) }) }
  const layers = isBare ? [] : layersOf(element, area, box)
  const shadows = shadowsOf(element)
  const edge = borderOf(sides)
  const out = [own]

  // One gradient over the whole box is the box's own.
  if (layers[0]?.gradient && layers[0].w === box.w && !layers[0].within) {
    own.gradient = layers.shift().gradient
  }
  out.push(
    ...layers,
    ...shadows
      .filter(({ isInset }) => isInset)
      .map(shadow => insetIn(element, area, corners, shadow)),
  )

  // Over all the backgrounds, as CSS paints it.
  if (style['border-collapse'] === 'collapse' && /^table/.test(style.display)) {
    // Two cells share a line, which lies half in each.
    if (edge.border && style.display === 'table-cell') {
      const width = Math.max(...sides.map(each => each.width))
      out.push({ ...box, ...grown(area, width / 2), r: 0, ...edge })
    }
  } else if (out.length === 1) Object.assign(own, edge)
  else if (edge.border) out.push({ ...box, ...edge })

  const cast = shadows
    .filter(({ isInset }) => !isInset)
    .flatMap(shadow => castBy(area, corners, shadow, fill[3] === 1))

  return [...cast, ...out].filter(
    each =>
      each.fill || each.gradient || each.isImage || each.border.length > 0,
  )
}

/** The outline of an element, or undefined without one that shows. */
export function outlineOf(element) {
  const { style, x, y, w, h } = element
  const kind = style['outline-style']
  const width = px(style['outline-width'])

  if (!kind || kind === 'none' || width === 0 || w <= 0 || h <= 0) return undefined

  const colour = read(style['outline-color'])
  if (colour[3] === 0) return undefined

  const by = px(style['outline-offset']) + width
  const side = { width, colour, stroke: STROKES.exec(kind)?.[0] }

  return {
    k: 'box',
    ...grown({ x, y, w, h }, by),
    ...cornered(outer(cornersOf(element), by)),
    ...borderOf([side, side, side, side]),
  }
}

/** The lines an inline element is broken into, each to get its own box. */
export function piecesOf(element) {
  const { style } = element
  const rows = []
  const collect = ({ inside }) => {
    for (const each of inside) {
      if (!each.isText) {
        collect(each)
        continue
      }
      for (const { x, y, w, h } of each.lines) {
        const last = rows.at(-1)

        if (last && isNear(last.y, y, 3) && x >= last.x - 1) {
          last.w = Math.max(last.x + last.w, x + w) - last.x
        } else rows.push({ x, y, w, h })
      }
    }
  }

  collect(element)
  if (rows.length < 2) return [element]

  const edge = side => px(style[`padding-${side}`]) + px(style[`border-${side}-width`])

  // The first and last line hold the padding and border of the ends.
  return rows.map(({ x, y, w, h }, at) => {
    const left = at === 0 ? edge('left') : 0
    const right = at === rows.length - 1 ? edge('right') : 0

    return {
      x: x - left,
      y: y - edge('top'),
      w: w + left + right,
      h: h + edge('top') + edge('bottom'),
    }
  })
}
