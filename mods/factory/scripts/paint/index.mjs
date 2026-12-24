// Turns a page Chrome has laid out into the `Paint` list of types/index.d.ts.
//
// It works on Chrome's own record of the layout (DOMSnapshot), which gives
// what a walk of the page can't: `::before` and `::after`, list markers, and
// each line of text as it was broken and cased. What the record lacks, the
// functions of scripts/page/ told before.

import { answered } from './asking.mjs'
import { boxesOf, outlineOf, piecesOf } from './boxes.mjs'
import { faded, read, written } from './colours.mjs'
import { fieldOf, isControl } from './fields.mjs'
import { inOrder } from './order.mjs'
import { placed } from './placing.mjs'
import { drawText } from './text.mjs'
import { STYLES, bordersOf, isGone, isInDrawing, isUnseen, readTree } from './tree.mjs'
import { px, round } from './values.mjs'

export { STYLES }

/** The words in a drawing that have a colour to be measured by. */
const labelsOf = labels =>
  labels
    .filter(({ fill }) => !/^(none|url|context)/.test(fill))
    .map(({ fill, alpha, ...label }) => ({
      ...label,
      color: written(faded(read(fill), alpha)),
    }))

/** The drawing of an inline SVG, inside its padding. */
function drawingOf(element) {
  const { x, y, w, h, style, told } = element
  const [top, right, low, left] = bordersOf(element)
  const [padTop, padRight, padLow, padLeft] = [
    'top',
    'right',
    'bottom',
    'left',
  ].map(side => px(style[`padding-${side}`]))
  const area = {
    x: x + left + padLeft,
    y: y + top + padTop,
    w: w - left - right - padLeft - padRight,
    h: h - top - low - padTop - padLow,
  }

  if (told.isTooMuch) {
    return { k: 'box', ...area, r: 0, border: [], isImage: true }
  }
  if (told.inner === '') return undefined

  return {
    k: 'svg',
    ...area,
    viewBox: told.viewBox || `0 0 ${round(area.w)} ${round(area.h)}`,
    attrs: told.attrs,
    inner: told.inner,
    ...(told.inked && { inked: told.inked }),
    ...(told.labels?.length > 0 && { labels: labelsOf(told.labels) }),
  }
}

/** The page's own colour, a see-through one lying on the browser's. */
function groundOf(ground, plain) {
  const canvas = read(plain)
  const base = ground ? read(ground.style['background-color']) : [0, 0, 0, 0]

  return written(
    [0, 1, 2].map(i => base[i] * base[3] + canvas[i] * (1 - base[3])).concat(1),
  )
}

const isBroken = ({ style, name }) =>
  style.display === 'inline' && !/^(IMG|svg)$/.test(name)

function drawUp({ elements }, { plain, ground: groundName }, page) {
  const paint = []
  const clamps = new Map()
  const put = (item, element) => {
    const at = item && placed(item, element, page)
    if (at) paint.push(at)

    return at
  }
  const isShown = element =>
    !isGone(element) &&
    !isInDrawing(element) &&
    !isUnseen(element) &&
    element.style.visibility === 'visible'
  const ground = elements.find(({ name }) => name === groundName)

  if (ground && ground.style['background-image'] !== 'none') {
    const { style, told } = ground
    const sheet = {
      name: '',
      style: {
        'background-image': style['background-image'],
        'background-size': style['background-size'],
        'background-position': style['background-position'],
        'background-repeat': style['background-repeat'],
        'background-color': 'rgba(0, 0, 0, 0)',
      },
      told: { pictures: told.pictures },
      ...{ x: 0, y: 0, w: page.w, h: page.h },
    }
    boxesOf(sheet, { x: 0, y: 0, w: page.w, h: page.h }).forEach(each =>
      put(each, sheet),
    )
  }

  const see = {
    box(element) {
      const { w, h, told } = element

      if (!isShown(element) || w <= 0 || h <= 0) return
      if (!isControl(element)) {
        const areas = isBroken(element) ? piecesOf(element) : [element]

        for (const { x, y, w: wide, h: tall } of areas) {
          boxesOf(
            element,
            { x, y, w: wide, h: tall },
            element.name === groundName,
          ).forEach(each => put(each, element))
        }
      }
      if (told.inner !== undefined) put(drawingOf(element), element)
      if (told.field) fieldOf(element).forEach(each => put(each, element))
    },
    text(element, text) {
      if (isShown(element) && element.name !== 'svg') {
        drawText(element, text, clamps, put)
      }
    },
    edge(element) {
      if (isShown(element)) put(outlineOf(element), element)
    },
  }
  const root = elements.find(({ parent }) => !parent)

  if (root) inOrder(root, see)

  return { bg: groundOf(ground, plain), paint }
}

/**
 * The paint list of a page of this size. What needs the page to be told (a
 * colour as rgb, a font's height) is asked of `ask`, a function to the page's
 * `measure`; the list is drawn up anew until nothing is left to ask.
 */
export function paintOf(snapshot, settled, size, ask) {
  const tree = readTree(snapshot, settled.told)

  return answered(() => drawUp(tree, settled, size), ask)
}
