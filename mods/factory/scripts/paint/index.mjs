// Turns a page Chrome has laid out into the `Paint` list of types/index.d.ts.
//
// It works on Chrome's own record of the layout (DOMSnapshot), which gives
// what a walk of the page can't: `::before` and `::after`, list markers, and
// each line of text as it was broken and cased. What the record lacks, the
// functions of scripts/page/ told before.

import { answered, isAsking } from './asking.mjs'
import { boxesOf, outlineOf, piecesOf } from './boxes.mjs'
import { faded, read, written } from './colours.mjs'
import { fieldOf, isControl } from './fields.mjs'
import { inOrder } from './order.mjs'
import { placed, scrolled, scrollsTo } from './placing.mjs'
import { drawText } from './text.mjs'
import { STYLES, bordersOf, isGone, isInDrawing, isUnseen, readTree } from './tree.mjs'
import { px, round } from './values.mjs'

export { STYLES }

/** Times a page is drawn up anew for what its scrollers hide, and in all. */
const MOST_VIEWS = 24
const MOST_ELEMENTS = 60_000

/** The words in a drawing, with the colour to measure them by if they have one. */
const labelsOf = labels =>
  labels.map(({ fill, alpha, ...label }) => ({
    ...label,
    color: label.isUnknown ? 'rgb(0, 0, 0)' : written(faded(read(fill), alpha)),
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

const lettersOf = ({ x, y, w, size }) => ({ x, y: y - size, w, h: size })

/**
 * The things of a page in the order they are painted, `words` numbering each
 * text and each word of a drawing: `out` has those a scroller hides.
 */
function drawUp(elements, { plain, ground: groundName }, page) {
  const paint = []
  const words = new Map()
  const out = new Map()
  const clamps = new Map()
  let count = 0
  /** Numbers words at a place, and notes them where they are out of view. */
  const note = (item, area, element, isText) => {
    const to = scrollsTo(area, element, isText)

    if (to) out.set(count, { ...to, item })

    return count++
  }
  const put = (item, element) => {
    if (!item) return undefined

    const isText = item.k === 'text'
    const its =
      isText && !item.own
        ? [note(item, lettersOf(item), element, true)]
        : (item.labels ?? []).map(label => note(label, label, element, false))
    const at = placed(item, element, page)

    if (at) {
      paint.push(at)
      words.set(at, its)
    }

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

  return { bg: groundOf(ground, plain), paint, words, out }
}

const isMeeting = (a, b) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/**
 * Where an area is on the page once what it is of is drawn through `turn`:
 * the upright area its four corners span. A scroller's shift is part of the
 * turn of what is turned in it, so only this is where it shows.
 */
function onPage({ x, y, w, h }, turn) {
  if (!turn) return { x, y, w, h }

  const [a, b, c, d, e, f] = turn
  const corners = [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ].map(([px, py]) => [a * px + c * py + e, b * px + d * py + f])
  const across = corners.map(([px]) => px)
  const down = corners.map(([, py]) => py)

  return {
    x: Math.min(...across),
    y: Math.min(...down),
    w: Math.max(...across) - Math.min(...across),
    h: Math.max(...down) - Math.min(...down),
  }
}

/** A thing with only those of its words that are `wanted`. */
function onlyWith({ words, out }, wanted, at) {
  const isShown = i => {
    const id = words.get(at)[i]

    return wanted.has(id) && !out.has(id)
  }

  if (at.k === 'box') return at
  if (at.k === 'text') return isShown(0) ? at : undefined

  const labels = at.labels?.filter((_, i) => isShown(i))

  // To be measured by and not to be drawn.
  return { ...at, attrs: {}, inner: '', ...(labels && { labels }) }
}

/**
 * What the scrollers of a page keep out of view, as lists of their own: the
 * page drawn up again as if scrolled there, with only those words and what is
 * by them. Those it does not get to are told as words nobody can measure.
 */
function viewsOf(elements, settled, page, out) {
  const wanted = new Map(out)
  const views = []
  const lost = []
  const most = Math.min(MOST_VIEWS, Math.floor(MOST_ELEMENTS / elements.length))

  for (const [id, { needs, isBefore, item }] of out) {
    if (!wanted.has(id)) continue
    if (isBefore || views.length >= most) {
      wanted.delete(id)
      lost.push(item)
      continue
    }

    const drawn = drawUp(scrolled(elements, needs), settled, page)
    const kept = drawn.paint.flatMap(at => {
      const its = onlyWith(drawn, wanted, at)

      return its ? [{ its, ids: drawn.words.get(at) }] : []
    })
    // On the page, for what lies behind them there to be kept with them.
    const areas = kept.flatMap(({ its }) =>
      (its.k === 'text' ? [lettersOf(its)] : (its.labels ?? [])).map(area =>
        onPage(area, its.turn),
      ),
    )

    if (areas.length > 0) {
      views.push(
        kept.flatMap(({ its }) =>
          its.k === 'text' || its.turn || areas.some(area => isMeeting(area, its))
            ? [its]
            : [],
        ),
      )
    }
    for (const { its, ids } of kept) {
      if (its.k !== 'box') ids.forEach(each => drawn.out.has(each) || wanted.delete(each))
    }
    // Gone there it is still not to be seen: something else cuts it off.
    wanted.delete(id)
  }

  if (lost.length > 0) {
    views.push(
      lost.map(({ s, whole, w, size, weight }) => ({
        ...{ k: 'text', x: 0, y: size, w, s: whole ?? s, size, weight },
        ...{ color: 'rgb(0, 0, 0)', family: '', isUnknown: true },
      })),
    )
  }

  return views
}

/**
 * The paint list of a page of this size. What needs the page to be told (a
 * colour as rgb, a font's height) is asked of `ask`, a function to the page's
 * `measure`; the list is drawn up anew until nothing is left to ask.
 */
export function paintOf(snapshot, settled, size, ask) {
  const { elements } = readTree(snapshot, settled.told)

  return answered(() => {
    const { bg, paint, out } = drawUp(elements, settled, size)
    // Not before all it looks up is known, for they take as long again.
    const views = isAsking() ? [] : viewsOf(elements, settled, size, out)

    return { bg, paint, ...(views.length > 0 && { views }) }
  }, ask)
}
