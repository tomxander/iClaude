// The page as Chrome recorded it: its elements, their styles and their lines.

import { lengthOf, once, px, round, split } from './values.mjs'

/** What the record is asked to hold of each thing's style. */
export const STYLES = [
  'display',
  'visibility',
  'opacity',
  'position',
  'float',
  'z-index',
  'isolation',
  'transform',
  'filter',
  'backdrop-filter',
  'mix-blend-mode',
  'mask-image',
  'will-change',
  'contain',
  'perspective',
  'clip-path',
  'color',
  'background-color',
  'background-image',
  'background-size',
  'background-position',
  'background-repeat',
  'background-clip',
  'border-collapse',
  ...['top', 'right', 'bottom', 'left'].flatMap(side => [
    `border-${side}-width`,
    `border-${side}-color`,
    `border-${side}-style`,
    `padding-${side}`,
  ]),
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  'box-shadow',
  'outline-width',
  'outline-color',
  'outline-style',
  'outline-offset',
  'overflow-x',
  'overflow-y',
  'font-size',
  'font-weight',
  'font-family',
  'font-style',
  'font-variant-caps',
  'font-variant-numeric',
  'letter-spacing',
  'word-spacing',
  'text-align',
  'text-decoration-line',
  'text-decoration-color',
  'text-decoration-style',
  'text-decoration-thickness',
  'text-underline-offset',
  'text-overflow',
  'writing-mode',
  'text-orientation',
  '-webkit-line-clamp',
  '-webkit-text-fill-color',
  'appearance',
  'accent-color',
]

const TEXT = 3
const DOCUMENT = 9

/**
 * The page's elements by node, and the rows of its text with their lines.
 * `told` is what the page said of the elements it numbered.
 */
export function readTree({ documents: [page], strings }, told) {
  const { nodes, layout, textBoxes } = page
  const elements = new Map()
  const lines = new Map()

  textBoxes.layoutIndex.forEach((row, at) => {
    const [x, y, w, h] = textBoxes.bounds[at]
    const start = textBoxes.start[at]

    if (!lines.has(row)) lines.set(row, [])
    lines.get(row).push({ x, y, w, h, start, length: textBoxes.length[at] })
  })

  const markOf = node => {
    const flat = nodes.attributes[node] ?? []

    for (let at = 0; at < flat.length; at += 2) {
      if (strings[flat[at]] === 'data-factory-mark') return strings[flat[at + 1]]
    }

    return undefined
  }

  /** What the page told of an element, or by its parent of a pseudo-element. */
  const toldOf = (node, name, [x, y]) => {
    if (!name.startsWith('::')) return told[markOf(node)] ?? {}

    const { matrix, from, ...its } =
      told[markOf(nodes.parentIndex[node])]?.[name] ?? {}
    if (!matrix) return its

    // About a place of the page, as the turns of elements are told.
    const [a, b, c, d, e, f] = matrix
    const [ox, oy] = [x + from[0], y + from[1]]

    return {
      ...its,
      turn: [a, b, c, d, e + ox - a * ox - c * oy, f + oy - b * ox - d * oy],
    }
  }

  layout.nodeIndex.forEach((node, row) => {
    const kind = nodes.nodeType[node]
    if (elements.has(node) || kind === TEXT || kind === DOCUMENT) return

    const style = {}
    layout.styles[row].forEach((value, at) => {
      style[STYLES[at]] = strings[value] ?? ''
    })
    const [x, y, w, h] = layout.bounds[row]
    const name = strings[nodes.nodeName[node]] ?? ''

    elements.set(node, {
      node,
      name,
      style,
      ...{ x, y, w, h },
      told: toldOf(node, name, [x, y]),
      // What is in it, in the order of the page: elements, and rows of text.
      inside: [],
    })
  })

  const nearest = from => {
    let node = from
    while (node >= 0 && !elements.has(node)) node = nodes.parentIndex[node]

    return node >= 0 ? elements.get(node) : undefined
  }

  const texts = new Map()
  const seen = new Set()

  layout.nodeIndex.forEach((node, row) => {
    const own = elements.get(node)

    if (own && !seen.has(node)) {
      seen.add(node)
      own.parent = nearest(nodes.parentIndex[node])
      own.parent?.inside.push(own)
    }
    // The words of a pseudo-element come as a second row of its node.
    if (!lines.has(row)) return

    const holder = own ?? nearest(nodes.parentIndex[node])
    const parent = nodes.parentIndex[node]
    // Which of its parent's texts it is, for what the page told of them.
    const nth = texts.get(parent) ?? 0
    if (!own) texts.set(parent, nth + 1)

    const real = !own && holder?.node === parent ? holder.told.texts?.[nth] : undefined
    const its = lines.get(row)
    const isTold = real?.length === its.length

    holder?.inside.push({
      isText: true,
      all: strings[layout.text[row]] ?? '',
      lines: isTold ? its.map((line, at) => ({ ...line, ...real[at] })) : its,
    })
  })

  return { elements: [...elements.values()] }
}

/** A filter that is a fade and nothing else. */
const FADE = /^opacity\(([\d.]+)\)$/

const opacityOf = ({ opacity, filter }) =>
  Number(opacity || 1) * Number(FADE.exec(filter ?? '')?.[1] ?? 1)

/** Whether it or what it stands in is wholly see-through. */
export const isUnseen = once(
  ({ style, parent }) =>
    opacityOf(style) === 0 || (parent ? isUnseen(parent) : false),
)

/** Whether a filter does anything to what is inside the shape. */
function isFiltered(filter = 'none') {
  if (filter === '' || filter === 'none' || FADE.test(filter)) return false

  // The names alone; the colour of a shadow has brackets of its own.
  const names = filter.replace(/\([^()]*\)/g, '').replace(/\([^()]*\)/g, '')

  return !/^(drop-shadow\s*)+$/.test(names)
}

const isSet = (value, usual) =>
  value !== undefined && value !== '' && value !== usual

/** Whether something that is not drawn alters its colours on the page. */
export const isVeiled = once(
  ({ style, parent }) =>
    isFiltered(style.filter) ||
    isSet(style['mask-image'], 'none') ||
    isSet(style['mix-blend-mode'], 'normal') ||
    (parent ? isVeiled(parent) : false),
)

/** Whether it, or what it stands in, is turned as no flat drawing can be. */
export const isRough = once(
  ({ told, parent }) =>
    told.isRough === true || (parent ? isRough(parent) : false),
)

/** The faded elements it is in, outermost first, each with its opacity. */
export const fadeOf = once(({ style, parent, node }) => {
  const above = parent ? fadeOf(parent) : []
  const opacity = opacityOf(style)

  return opacity < 1
    ? [...above, [node, Math.round(opacity * 1000) / 1000]]
    : above
})

/** Cut away whole, as text for screen readers is. */
export const isGone = once(({ style, parent }) => {
  const inset = /^inset\(([\d.]+)%/.exec(style['clip-path'])?.[1]

  return Number(inset) >= 50 || (parent ? isGone(parent) : false)
})

export const isInDrawing = once(({ parent }) =>
  parent ? parent.name === 'svg' || isInDrawing(parent) : false,
)

export const SIDES = ['top', 'right', 'bottom', 'left']

export const bordersOf = once(({ style }) =>
  SIDES.map(side => px(style[`border-${side}-width`])),
)

/** The bevelled border Chrome gives fields and buttons nobody styled. */
export const isBevelled = ({ style }) =>
  /^(outset|inset)$/.test(style['border-top-style']) &&
  !/^(none|)$/.test(style.appearance)

export const cornersOf = once(element => {
  const { style, w, h } = element

  if (isBevelled(element)) return [2, 2, 2, 2]

  const radii = ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map(
    corner =>
      lengthOf(
        split(style[`border-${corner}-radius`], ' ')[0] ?? '',
        Math.min(w, h),
      ),
  )
  const [tl, tr, br, bl] = radii
  // Too large for the box, all shrink alike.
  const fit = Math.min(
    1,
    w / (tl + tr || 1),
    w / (bl + br || 1),
    h / (tl + bl || 1),
    h / (tr + br || 1),
  )

  return radii.map(radius => round(radius * fit))
})

export const fontOf = ({ style }) =>
  `${style['font-style']} ${style['font-weight']} ${style['font-size']} ${style['font-family']}`
