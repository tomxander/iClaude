// Where things are on the page: how they are turned, what cuts them off.

import { bordersOf, cornersOf, fadeOf, isRough, isVeiled } from './tree.mjs'
import { isNear, once, round } from './values.mjs'

const LEVEL = [1, 0, 0, 1, 0, 0]

export const times = ([a, b, c, d, e, f], [g, h, i, j, k, l]) => [
  a * g + c * h,
  b * g + d * h,
  a * i + c * j,
  b * i + d * j,
  a * k + c * l + e,
  b * k + d * l + f,
]

const isShift = ([a, b, c, d]) =>
  isNear(a, 1, 1e-4) &&
  isNear(b, 0, 1e-4) &&
  isNear(c, 0, 1e-4) &&
  isNear(d, 1, 1e-4)

const turnOf = once(({ told, parent }) => {
  const above = parent ? turnOf(parent) : LEVEL

  return told.turn ? times(above, told.turn) : above
})

/** Its turn with all it has around it scrolled as `scroll` says. */
function scrolledTurn(element, isText) {
  const panes = cuttersOf(element, isText).filter(({ scroll }) => scroll)
  const line = []

  if (panes.length === 0) return turnOf(element)
  for (let each = element; each; each = each.parent) line.unshift(each)

  return line.reduce((turn, each) => {
    const own = each.told.turn ? times(turn, each.told.turn) : turn

    return panes.includes(each)
      ? times(own, [1, 0, 0, 1, -each.scroll.x, -each.scroll.y])
      : own
  }, LEVEL)
}

const boxTurn = once(element => scrolledTurn(element, false))
const textTurn = once(element => scrolledTurn(element, true))

const isScroller = value => value === 'auto' || value === 'scroll'

/** Further off than that things are put to be away, not to be scrolled to. */
const AWAY = 5000

/**
 * How far each scroller around something has to go for words in it to be in
 * its middle, where they are not in view yet: undefined where they are, and
 * `isBefore` where they lie before the start, which not every one can go to.
 */
export function scrollsTo({ x, y, w, h }, element, isText) {
  const needs = new Map()
  let isOut = false
  let isBefore = false
  let area = { x, y }

  for (const pane of cuttersOf(element, isText)) {
    const its = insideOf(pane, [0, 0])
    const go = { x: 0, y: 0 }

    for (const [way, size, start, end] of [
      ['x', w, its.x, its.right],
      ['y', h, its.y, its.low],
    ]) {
      if (!isScroller(pane.style[`overflow-${way}`])) continue

      const now = area[way] - (pane.scroll?.[way] ?? 0)
      const shown = Math.min(now + size, end) - Math.max(now, start)
      const room = end - start

      if (shown >= Math.min(size, room) * 0.9) {
        go[way] = area[way] - now
        continue
      }
      go[way] =
        size < room ? area[way] + size / 2 - (start + end) / 2 : area[way] - start
      if (go[way] < -AWAY) return undefined
      isBefore ||= go[way] < 0 && now < start
      go[way] = Math.max(go[way], 0)
      isOut = true
    }

    needs.set(pane.node, go)
    area = { x: area.x - go.x, y: area.y - go.y }
  }

  return isOut ? { needs, isBefore } : undefined
}

/** A page with its scrollers gone as far as `needs` says. */
export function scrolled(elements, needs) {
  const copies = new Map(
    elements.map(each => [each, { ...each, scroll: needs.get(each.node) }]),
  )

  for (const copy of copies.values()) {
    copy.parent = copies.get(copy.parent)
    copy.inside = copy.inside.map(each => copies.get(each) ?? each)
  }

  return [...copies.values()]
}

const isCutting = value =>
  value !== undefined && value !== '' && value !== 'visible'

export const isCutAcross = ({ style }) => isCutting(style['overflow-x'])

/** What the inside of an element's border is, and its rounded corners. */
function insideOf(element, [dx, dy]) {
  const [top, right, low, left] = bordersOf(element)
  const edges = [
    [top, left],
    [top, right],
    [low, right],
    [low, left],
  ]

  return {
    x: element.x + dx + left,
    y: element.y + dy + top,
    right: element.x + dx + element.w - right,
    low: element.y + dy + element.h - low,
    inner: cornersOf(element).map((r, at) =>
      Math.max(r - Math.max(...edges[at]), 0),
    ),
  }
}

/** The elements whose edges cut off an element, or the text in it. */
function cuttersOf(element, isText) {
  const cutters = []
  let isLoose = !isText && /absolute|fixed/.test(element.style.position)

  for (
    let each = isText ? element : element.parent;
    each && each.name !== 'HTML' && each.name !== 'BODY';
    each = each.parent
  ) {
    const { style, told, name } = each

    if (isLoose && style.position === 'static' && !told.turn) continue
    isLoose = /absolute|fixed/.test(style.position)

    const isCut = isCutting(style['overflow-x']) || isCutting(style['overflow-y'])
    if (isCut && style.display !== 'inline' && name !== 'svg') cutters.push(each)
  }

  return cutters
}

const isAlike = (a, b) => a.every((value, at) => isNear(value, b[at], 1e-3))

/** Whether what cuts something off is turned as it is itself. */
const isTurnedAlike = (its, turn) =>
  isAlike(its, turn) || (isShift(its) && isShift(turn))

/**
 * The area left of the page by all of `cutters`, or undefined without any.
 * They are all turned alike.
 */
function clipFor(cutters) {
  const edge = { x: -1e5, y: -1e5, right: 1e5, low: 1e5 }
  const rounds = []
  let isAny = false

  for (const each of cutters) {
    const its = boxTurn(each)
    const area = insideOf(each, isShift(its) ? [its[4], its[5]] : [0, 0])
    const [isAcross, isDown] = ['x', 'y'].map(way =>
      isCutting(each.style[`overflow-${way}`]),
    )

    isAny = true
    if (isAcross) {
      edge.x = Math.max(edge.x, area.x)
      edge.right = Math.min(edge.right, area.right)
    }
    if (isDown) {
      edge.y = Math.max(edge.y, area.y)
      edge.low = Math.min(edge.low, area.low)
    }
    if (isAcross && isDown && area.inner.some(Boolean)) rounds.push(area)
  }

  if (!isAny) return undefined

  const corners = [0, 0, 0, 0]

  for (const area of rounds) {
    ;[
      ['x', 'y'],
      ['right', 'y'],
      ['right', 'low'],
      ['x', 'low'],
    ].forEach(([side, end], at) => {
      if (isNear(edge[side], area[side]) && isNear(edge[end], area[end])) {
        corners[at] = Math.max(corners[at], area.inner[at])
      }
    })
  }

  return {
    x: edge.x,
    y: edge.y,
    w: edge.right - edge.x,
    h: edge.low - edge.y,
    corners,
  }
}

/**
 * What cuts something off: `clip` what is turned as it is, `edge` what is not
 * turned at all while it is, and `isAskew` where there is more than these.
 */
function cutsOf(element, isText) {
  const turn = isText ? textTurn(element) : boxTurn(element)
  const around = cuttersOf(element, isText)
  const same = around.filter(each => isTurnedAlike(boxTurn(each), turn))
  const others = around.filter(each => !same.includes(each))
  const level = others.filter(each => isShift(boxTurn(each)))

  return {
    clip: clipFor(same),
    edge: clipFor(level),
    isAskew: level.length < others.length,
  }
}

const boxCuts = once(element => cutsOf(element, false))
const textCuts = once(element => cutsOf(element, true))

const asClip = ({ x, y, w, h, corners }) => ({
  x: round(x),
  y: round(y),
  w: round(w),
  h: round(h),
  corners: corners.map(round),
})

/** Whether an area reaches past a clip's edges or into its round corners. */
function isTouched(area, clip) {
  const isWhole =
    area.x >= clip.x - 0.1 &&
    area.y >= clip.y - 0.1 &&
    area.x + area.w <= clip.x + clip.w + 0.1 &&
    area.y + area.h <= clip.y + clip.h + 0.1

  return (
    !isWhole ||
    clip.corners.some((r, at) => {
      if (r === 0) return false

      const [isRight, isLow] = [at === 1 || at === 2, at > 1]
      const gapX = isRight ? clip.x + clip.w - area.x - area.w : area.x - clip.x
      const gapY = isLow ? clip.y + clip.h - area.y - area.h : area.y - clip.y

      return gapX < r * 0.3 && gapY < r * 0.3
    })
  )
}

const moved = (rect, dx, dy) =>
  rect && { ...rect, x: round(rect.x + dx), y: round(rect.y + dy) }

const rounded = turn => turn.map(value => Math.round(value * 1e5) / 1e5)

/** All of a thing's own places, moved with it. */
function shifted(paint, dx, dy) {
  const item = { ...moved(paint, dx, dy), w: round(paint.w) }

  if (paint.h !== undefined) item.h = round(paint.h)
  if (paint.gradient) {
    const { radial, over } = paint.gradient

    item.gradient = {
      ...paint.gradient,
      ...(radial && { radial: moved(radial, dx, dy) }),
      ...(over && { over: moved(over, dx, dy) }),
    }
  }
  if (paint.labels) {
    item.labels = paint.labels.map(label => moved(label, dx, dy))
  }

  return item
}

/**
 * A thing where it belongs on the page, or undefined where none of it shows.
 * `within` cuts it off too; `own` is a turn it has beside its element's.
 */
export function placed({ within, own, ...paint }, element, page) {
  const isText = paint.k === 'text'
  const turn = isText ? textTurn(element) : boxTurn(element)
  const isMoved = isShift(turn)
  const [dx, dy] = isMoved ? [turn[4], turn[5]] : [0, 0]
  const fade = fadeOf(element)
  const { clip, edge, isAskew } = isText ? textCuts(element) : boxCuts(element)
  const item = {
    ...(own ? paint : shifted(paint, dx, dy)),
    ...(fade.length > 0 && { fade }),
    ...(isVeiled(element) && { isUnknown: true }),
    ...((isRough(element) || isAskew) && { isRough: true }),
    ...(edge && { edge: asClip(edge) }),
  }

  if (own) {
    // Its place is its own turn's; what cuts it off is not worked out.
    return { ...item, turn: rounded(times(turn, own)) }
  }

  const area = isText
    ? { x: item.x, y: item.y - paint.size, w: item.w, h: paint.size * 1.25 }
    : { x: item.x, y: item.y, w: paint.w, h: paint.h }

  if (!isMoved) item.turn = rounded(turn)
  else if (
    area.x >= page.w ||
    area.y >= page.h ||
    area.x + area.w <= 0 ||
    area.y + area.h <= 0
  ) {
    return undefined
  }

  if (clip) {
    const shown = {
      w: Math.min(area.x + area.w, clip.x + clip.w) - Math.max(area.x, clip.x),
      h: Math.min(area.y + area.h, clip.y + clip.h) - Math.max(area.y, clip.y),
    }
    // Text for screen readers alone is kept in a box of a px or none.
    const least = isText ? 1.5 : 0
    if (shown.w <= least || shown.h <= least) return undefined

    if (isTouched(area, clip)) {
      item.clip = asClip(clip)
    }
  }
  if (within) {
    const edge = { ...moved(within, dx, dy), w: round(within.w), h: round(within.h) }
    item.clip = item.clip ? both(item.clip, edge) : edge
  }

  return item
}

/** What two clips leave together, with the corners of the inner one. */
function both(a, b) {
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  const w = round(Math.max(Math.min(a.x + a.w, b.x + b.w) - x, 0))
  const h = round(Math.max(Math.min(a.y + a.h, b.y + b.h) - y, 0))
  const isB = x === b.x && y === b.y && w === b.w && h === b.h

  return { x, y, w, h, corners: isB ? b.corners : a.corners }
}
