// What form controls show inside their own box, which no record tells.

import { read, written } from './colours.mjs'
import { lineOf } from './text.mjs'
import { bordersOf } from './tree.mjs'
import { px } from './values.mjs'

const CONTROL = /^(checkbox|radio|range|progress|meter)$/

/** Drawn by the browser alone: its own box is not. */
export const isControl = ({ told, style }) =>
  CONTROL.test(told.field?.type) && style.appearance !== 'none'

const grey = value => written([value, value, value, 1])
const boxAt = (area, more) => ({ k: 'box', r: 0, border: [], ...area, ...more })

/** A mark such as a tick, as a drawing over an area. */
const sign = (area, d, colour) => ({
  k: 'svg',
  ...area,
  viewBox: '0 0 16 16',
  attrs: { fill: 'none', stroke: colour, 'stroke-width': '2' },
  inner: `<path d="${d}"/>`,
})

function tickOf({ x, y, w, h, told: { field } }, accent) {
  const area = { x, y, w, h }
  const isRound = field.type === 'radio'
  const box = boxAt(area, {
    r: isRound ? w / 2 : 2,
    fill: field.isOn && !isRound ? accent : grey(255),
    border: Array(4).fill([1, field.isOn ? accent : grey(118)]),
  })

  if (!field.isOn) return [box]
  if (!isRound) {
    return [box, sign(area, 'M3.5 8.5L6.5 11.5L12.5 4.5', grey(255))]
  }

  const dot = { x: x + w * 0.2, y: y + h * 0.2, w: w * 0.6, h: h * 0.6 }

  return [box, boxAt(dot, { r: w * 0.3, fill: accent })]
}

function barOf({ x, y, w, h, told: { field } }, accent) {
  const isRange = field.type === 'range'
  const tall = isRange ? 6 : Math.min(h, 8)
  const knob = isRange ? 16 : 0
  const part = Math.min(Math.max(field.part || 0, 0), 1)
  const bar = { x, y: y + (h - tall) / 2, h: tall }
  const fill = field.type === 'meter' ? written([16, 124, 16, 1]) : accent
  const filled = { ...bar, w: part * (w - knob) + knob / 2 }
  const grip = { x: x + part * (w - knob), y: y + h / 2 - 8, w: knob, h: knob }

  return [
    boxAt({ ...bar, w }, { r: tall / 2, fill: grey(228) }),
    ...(part > 0 ? [boxAt(filled, { r: tall / 2, fill })] : []),
    ...(isRange ? [boxAt(grip, { r: 8, fill: accent })] : []),
  ]
}

/** The words in a field, at the place its padding leaves. */
function wordsOf(element) {
  const { style, x, y, w, h, told } = element
  const { type, lines, height, color, opacity } = told.field
  const [top, right, low, left] = bordersOf(element)
  const [padTop, padLow, padLeft] = ['top', 'bottom', 'left'].map(side =>
    px(style[`padding-${side}`]),
  )
  // Chrome keeps a list's own text a little off its padding.
  const off = type === 'select' && style.appearance !== 'none' ? 4 : 0
  const room = h - top - low - padTop - padLow
  const down = type === 'textarea' ? 0 : (room - height) / 2
  const start = lines
    .map(({ s }) => s)
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
  const within = {
    x: x + left,
    y: y + top,
    w: w - left - right,
    h: h - top - low,
    corners: [0, 0, 0, 0],
  }

  return lines.flatMap(line => {
    const at = {
      ...line,
      x: x + left + padLeft + line.x + off,
      y: y + top + padTop + line.y + down,
    }
    if (at.y >= y + h - low) return []

    const isOver =
      at.x + at.w > within.x + within.w + 0.5 ||
      at.y + at.h > within.y + within.h + 0.5
    const made = lineOf(element, at, { start, color, opacity })

    return made ? [{ ...made.item, ...(isOver && { within }) }] : []
  })
}

/** All a form control shows over its box, the lowest first. */
export function fieldOf(element) {
  const { style, x, y, w, h, told } = element
  const { field } = told
  const isPlain = style.appearance === 'none'
  const accent =
    style['accent-color'] === 'auto'
      ? written([0, 117, 255, 1])
      : written(read(style['accent-color']))

  if (CONTROL.test(field.type)) {
    if (isPlain) return []

    return /^(checkbox|radio)$/.test(field.type)
      ? tickOf(element, accent)
      : barOf(element, accent)
  }

  if (field.type === 'color') {
    const area = {
      x: x + 5,
      y: y + 5,
      w: Math.max(w - 10, 1),
      h: Math.max(h - 10, 1),
    }

    return [boxAt(area, { fill: field.colour })]
  }

  const [, right] = bordersOf(element)
  const arrow = { x: x + w - right - 16, y: y + h / 2 - 7, w: 14, h: 14 }

  return [
    ...(field.lines ? wordsOf(element) : []),
    ...(field.type === 'select' && !isPlain
      ? [sign(arrow, 'M3.5 6L8 10.5L12.5 6', written(read(style.color)))]
      : []),
  ]
}
