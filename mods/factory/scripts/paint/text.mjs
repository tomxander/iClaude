// Lines of text, as Chrome broke and cased them.

import { look } from './asking.mjs'
import { faded, read, written } from './colours.mjs'
import { gradientOf } from './gradients.mjs'
import { isCutAcross } from './placing.mjs'
import { bordersOf, fontOf } from './tree.mjs'
import { isNear, px, round, split } from './values.mjs'

/** How much of a whole text is told beside a line of it. */
const MOST_START = 60

const startOf = text =>
  Array.from(text.slice(0, 2 * MOST_START))
    .slice(0, MOST_START)
    .join('')

/** What words cut out of a background are filled with. */
function cutOut(element) {
  const { style, parent } = element

  if (style['background-clip'] !== 'text') {
    return parent && style.display === 'inline' ? cutOut(parent) : undefined
  }

  const { x, y, w, h } = element
  const gradient = gradientOf(split(style['background-image'])[0] ?? '', element)

  if (!gradient) return { color: style['background-color'] }

  const colours = gradient.stops.map(read)
  const middle = [0, 1, 2, 3].map(
    at => colours.reduce((sum, each) => sum + each[at], 0) / colours.length,
  )

  return {
    color: written(middle),
    gradient: { ...gradient, over: { x: round(x), y: round(y), w: round(w), h: round(h) } },
  }
}

const AUTO = /^(auto|from-font|)$/

/**
 * The lines drawn along a text, its own and those of what it stands in: the
 * plain ones by name, and the others as boxes beside it.
 */
function decorationsOf(element, item) {
  const plain = new Set()
  const drawn = []

  for (let each = element; each; each = each.parent) {
    const { style } = each
    const colour = style['text-decoration-color'] ?? ''
    const thickness = style['text-decoration-thickness'] ?? ''
    const offset = style['text-underline-offset'] ?? ''
    const kind = style['text-decoration-style'] ?? 'solid'
    const isPlain =
      AUTO.test(thickness) &&
      AUTO.test(offset) &&
      kind === 'solid' &&
      written(read(colour || item.color)) === item.color

    for (const line of (style['text-decoration-line'] ?? '').split(' ')) {
      if (line === '' || line === 'none') continue
      if (isPlain) {
        plain.add(line)
        continue
      }

      const wide = AUTO.test(thickness)
        ? Math.max(item.size / 16, 1)
        : Math.max(px(thickness), 1)
      const down = {
        underline: AUTO.test(offset) ? item.size * 0.1 : px(offset),
        overline: -item.size,
        'line-through': -item.size * 0.3 - wide / 2,
      }[line]
      const fill = written(read(colour))
      const stroke = /^(dashed|dotted|double)$/.exec(kind)?.[0]
      const tall = stroke === 'double' ? Math.max(wide * 3, 3) : wide

      if (down === undefined) continue
      drawn.push({
        k: 'box',
        isLine: true,
        x: item.x,
        y: item.y + down,
        w: item.w,
        h: tall,
        r: 0,
        ...(stroke
          ? {
              border: [
                [round(tall), fill],
                [0, fill],
                [0, fill],
                [0, fill],
              ],
              strokes: [stroke, 'solid', 'solid', 'solid'],
            }
          : { fill, border: [] }),
        isOver: line === 'line-through',
      })
    }
    // Neither goes into what stands in a line as one, or out of it.
    if (/^inline-|absolute|fixed/.test(`${style.display} ${style.position}`)) break
  }

  return { plain: [...plain].join(' '), drawn }
}

const variantOf = style =>
  [style['font-variant-caps'], style['font-variant-numeric']]
    .filter(value => value && value !== 'normal')
    .join(' ')

/** How far the words of a justified line are set apart. */
function wordSpacing(element, words, w, spacing) {
  const own = px(element.style['word-spacing'])
  const gaps = words.split(' ').length - 1

  if (gaps === 0) return 0
  if (blockOf(element)?.style['text-align'] !== 'justify') return own

  const key = JSON.stringify({ font: fontOf(element), spacing, s: words })
  const natural = look('widths', key, w)

  // Below that it is only that the page and the trial measure otherwise.
  return Math.max((w - natural) / gaps, 0) > 0.2 ? (w - natural) / gaps : own
}

/**
 * One line of an element's text, its box as Chrome placed it, and the lines
 * drawn along it, `isOver` on those over the letters. `start` begins the whole
 * text it is a line of.
 */
export function lineOf(element, line, { start = '', color, opacity = 1 } = {}) {
  const { style } = element
  const font = look('fonts', fontOf(element), {
    up: line.h * 0.78,
    down: line.h * 0.22,
    space: 4,
  })
  const spacing = px(style['letter-spacing'])
  const step = font.space + spacing
  const s = line.s.replace(/[\t\n\r]/g, ' ')
  const lead = s.length - s.trimStart().length
  const trail = s.trim() === '' ? 0 : s.length - s.trimEnd().length
  const words = s.trim().replace(/ {2,}/g, ' ').replaceAll('\u00ad', '')

  if (words === '') return undefined

  const own = read(color ?? (style['-webkit-text-fill-color'] || style.color))
  const filled = own[3] === 0 ? cutOut(element) : undefined
  const colour = faded(filled ? read(filled.color) : own, opacity)

  if (colour[3] === 0) return undefined

  const height = font.up + font.down
  // As in the trial, where the font does not say how tall it is.
  const up =
    height > 0 && isNear(height, line.h, 1.6)
      ? font.up
      : line.h * (height > 0 ? font.up / height : 0.78)
  const w = Math.max(line.w - (lead + trail) * step, 1)
  const apart = wordSpacing(element, words, w, spacing)
  const variant = variantOf(style)
  const item = {
    k: 'text',
    x: line.x + lead * step,
    y: line.y + up,
    w,
    s: words,
    color: written(colour),
    size: round(px(style['font-size'])),
    weight: Number(style['font-weight']) || 400,
    family: style['font-family'],
    ...(filled?.gradient && { gradient: filled.gradient }),
    ...(spacing !== 0 && { spacing: Math.round(spacing * 100) / 100 }),
    ...(apart !== 0 && { wordSpacing: Math.round(apart * 100) / 100 }),
    ...(variant && { variant }),
    ...(/italic|oblique/.test(style['font-style']) && { isItalic: true }),
    ...(start !== '' && start !== words && { whole: start }),
  }
  const { plain, drawn } = decorationsOf(element, item)

  return { item: { ...item, ...(plain && { decoration: plain }) }, drawn }
}

/** The nearest element that lays out lines, and is told to end them in dots. */
function blockOf(element) {
  let each = element
  while (each && /^(inline|contents)$/.test(each.style.display)) each = each.parent

  return each
}

/** A line that does not fit in `room`, ended in dots as Chrome does it. */
const dotted = (element, line, room) =>
  look(
    'cuts',
    JSON.stringify({
      font: fontOf(element),
      spacing: px(element.style['letter-spacing']),
      s: line.s,
      room,
    }),
    line,
  )

/** Ends the last line a clamped block shows in dots, once. */
function endInDots(clamped) {
  const { last } = clamped

  if (!last || clamped.isEnded) return
  clamped.isEnded = true

  const { s, w } = dotted(last.element, last.item, last.room)
  last.item.s = s
  last.item.w = round(w)
}

/**
 * The lines of a text in the page, each given to `put`, which answers the
 * thing it became. `clamps` holds what is known of the clamped blocks.
 */
export function drawText(element, { all, lines }, clamps, put) {
  const start = startOf(all.slice(0, 1000).replace(/\s+/g, ' ').trim())
  const block = blockOf(element)
  const most = Number(block?.style['-webkit-line-clamp']) || 0
  const clamped = clamps.get(block) ?? { tops: [] }
  const right = block
    ? block.x + block.w - px(block.style['padding-right']) - bordersOf(block)[1]
    : Infinity
  const isCut =
    block?.style['text-overflow'] === 'ellipsis' && isCutAcross(block)

  if (most > 0) clamps.set(block, clamped)

  for (const box of lines) {
    const { tops } = clamped

    if (most > 0) {
      if (!isNear(tops.at(-1) ?? -1e9, box.y, 3)) tops.push(box.y)
      if (tops.length > most) {
        endInDots(clamped)

        return
      }
    }

    const end = box.start + box.length
    const isHyphened = all[end - 1] === '\u00ad' && end < all.length
    const room = right - box.x
    let line = { ...box, s: all.slice(box.start, end) + (isHyphened ? '-' : '') }

    if (isHyphened) {
      const hyphen = { font: fontOf(element), spacing: px(element.style['letter-spacing']), s: '-' }
      line.w += look('widths', JSON.stringify(hyphen), line.h / 4)
    }
    if (isCut && line.w > room + 0.5) {
      if (room <= 0) continue
      line = { ...line, ...dotted(element, line, room) }
    }

    if (/^vertical|^sideways/.test(element.style['writing-mode'] ?? '')) {
      drawUpright(element, line, start, put)
      continue
    }

    const made = lineOf(element, line, { start })
    if (!made) continue

    const along = isAbove =>
      made.drawn.forEach(({ isOver, ...each }) => {
        if (isOver === isAbove) put(each, element)
      })

    along(false)
    const item = put(made.item, element)
    along(true)
    if (item && most > 0) clamped.last = { item, element, room }
  }
}

/** A line that runs down the page: one across it, on its side. */
function drawUpright(element, line, start, put) {
  const { x, y, w, h } = line
  const made = lineOf(element, { ...line, x: 0, y: 0, w: h, h: w }, { start })
  const isLeft = element.style['writing-mode'] === 'sideways-lr'

  if (made) {
    const own = isLeft ? [0, -1, 1, 0, x, y + h] : [0, 1, -1, 0, x + w, y]
    put({ ...made.item, own }, element)
  }
}
