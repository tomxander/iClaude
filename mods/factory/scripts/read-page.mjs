// Turns a page Chrome has laid out into the `Paint` list of types/index.d.ts.
//
// `prepare`, `settle` and `measure` run in the page, sent there as text: each
// must stand alone. `paintOf` runs in Node, over Chrome's own record of the
// layout (DOMSnapshot), which gives what a walk of the page can't: the order
// things are painted in, `::before` and `::after`, list markers, and each line
// of text as it was broken and cased.

/** In the page: shows the asked state alone, as it looks at rest. */
export function prepare(state) {
  const sections = [...document.querySelectorAll('section[data-state]')]
  const asked = sections.find(each => each.dataset.state === state)

  if (!asked) {
    return { missing: true, has: sections.map(each => each.dataset.state) }
  }

  const set = (element, property, value) =>
    element.style.setProperty(property, value, 'important')

  for (const each of sections) {
    if (each !== asked && !each.contains(asked)) set(each, 'display', 'none')
  }
  if (getComputedStyle(asked).display === 'none') set(asked, 'display', 'block')

  for (const animation of document.getAnimations()) {
    try {
      animation.finish()
    } catch {
      // One without an end is shown as if it had never begun.
      animation.cancel()
    }
  }

  // The picture is the whole page and not what a window shows of it, so a bar
  // stuck to the window's edge goes where it belongs in the page.
  for (const element of document.querySelectorAll('body, body *')) {
    if (getComputedStyle(element).position === 'sticky') {
      set(element, 'position', 'relative')
      set(element, 'inset', 'auto')
    }
  }

  return { missing: false }
}

/** In the page: its full height. */
export const heightOf = () =>
  Math.max(document.documentElement.scrollHeight, innerHeight)

/**
 * In the page, after the picture was taken: undoes what the record can't
 * express and answers what it doesn't hold. Elements it tells of get a number.
 */
export function settle() {
  const MARK = 'data-factory-mark'
  // A form gives its fields' names precedence over its own properties.
  const attribute = (element, name) =>
    Element.prototype.getAttribute.call(element, name)
  const canvas = document.createElement('canvas').getContext('2d', {
    willReadFrequently: true,
  })
  const all = [...document.body.querySelectorAll('*')]
  const told = {}
  let marks = 0
  const mark = element => {
    if (!element.hasAttribute(MARK)) element.setAttribute(MARK, ++marks)
    return (told[attribute(element, MARK)] ??= {})
  }
  const isDrawing = element => element instanceof SVGElement

  /* Turns: every transform is taken off, so that all is upright to measure. */
  const turned = []

  for (const element of all) {
    if (isDrawing(element) && element.ownerSVGElement) continue

    const css = getComputedStyle(element)

    if (
      css.transform === 'none' &&
      css.rotate === 'none' &&
      css.scale === 'none' &&
      css.translate === 'none'
    ) {
      continue
    }

    const [ox, oy] = css.transformOrigin.split(' ').map(parseFloat)
    const matrix = new DOMMatrix()

    if (css.translate !== 'none') {
      const [x = '0', y = '0'] = css.translate.split(' ')
      const px = (value, whole) =>
        value.endsWith('%')
          ? (parseFloat(value) / 100) * whole
          : parseFloat(value)
      const { offsetWidth = 0, offsetHeight = 0 } = element
      matrix.translateSelf(px(x, offsetWidth) || 0, px(y, offsetHeight) || 0)
    }
    if (css.rotate !== 'none') matrix.rotateSelf(parseFloat(css.rotate) || 0)
    if (css.scale !== 'none') {
      const [x, y = x] = css.scale.split(' ').map(Number)
      matrix.scaleSelf(x, y)
    }
    if (css.transform !== 'none')
      matrix.multiplySelf(new DOMMatrix(css.transform))
    turned.push({ element, matrix, ox, oy })
  }

  for (const { element } of turned) {
    const set = (name, value) =>
      element.style.setProperty(name, value, 'important')
    set('transition', 'none')
    set('rotate', 'none')
    set('scale', 'none')
    set('translate', 'none')
    // Still a transform, for what is placed within it to stay there.
    set('transform', 'translate(0)')
  }

  for (const { element, matrix, ox, oy } of turned) {
    const { left, top } = element.getBoundingClientRect()
    const [x, y] = [left + scrollX + ox, top + scrollY + oy]
    const { a, b, c, d, e, f } = new DOMMatrix()
      .translateSelf(x, y)
      .multiplySelf(matrix)
      .translateSelf(-x, -y)
    mark(element).turn = [a, b, c, d, e, f]
  }

  /* Colours inside drawings, as rgb. */
  const rgb = css => {
    if (/^rgba?\(/.test(css) || css === 'none') return css

    const alpha = /\/\s*([\d.]+%?)\s*\)$/.exec(css)?.[1]
    canvas.fillStyle = '#000'
    canvas.fillStyle = css.replace(/\s*\/\s*[^()/]*\)$/, ')')
    canvas.fillRect(0, 0, 1, 1)
    const [r, g, b] = canvas.getImageData(0, 0, 1, 1).data

    return alpha ? `rgba(${r}, ${g}, ${b}, ${alpha})` : `rgb(${r}, ${g}, ${b})`
  }
  const paintOf = css => {
    const local = /^url\("?#([^")]+)"?\)/.exec(css)

    return local ? `url(#${local[1]})` : rgb(css)
  }

  /* Drawings, written out with the styles they ended up with. */
  const SHAPES =
    /^(g|svg|path|rect|circle|ellipse|line|polyline|polygon|text|tspan|defs|linearGradient|radialGradient|stop|clipPath|mask|pattern|use|a|symbol)$/
  const GEOMETRY =
    'd points x y x1 y1 x2 y2 dx dy cx cy r rx ry fx fy width height offset viewBox pathLength textLength gradientUnits spreadMethod gradientTransform clipPathUnits maskUnits maskContentUnits patternUnits patternContentUnits patternTransform preserveAspectRatio lengthAdjust id'.split(
      ' ',
    )
  // Each with what it is where nothing says otherwise.
  const INHERITED = {
    fill: 'rgb(0, 0, 0)',
    stroke: 'none',
    'stroke-width': '1px',
    'stroke-linecap': 'butt',
    'stroke-linejoin': 'miter',
    'stroke-dasharray': 'none',
    'stroke-dashoffset': '0px',
    'stroke-miterlimit': '4',
    'fill-opacity': '1',
    'stroke-opacity': '1',
    'fill-rule': 'nonzero',
    'clip-rule': 'nonzero',
    visibility: 'visible',
  }
  const LETTERS = {
    'font-size': '',
    'font-weight': '400',
    'font-family': '',
    'font-style': 'normal',
    'letter-spacing': 'normal',
    'text-anchor': 'start',
    'dominant-baseline': 'auto',
  }
  const OWN = { opacity: '1', 'clip-path': 'none', mask: 'none' }
  const STOP = { 'stop-color': '', 'stop-opacity': '1' }
  const PAINTS = /^(fill|stroke|stop-color|clip-path|mask)$/
  const PLACED = ['x', 'y', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height']
  const MOST_DRAWN = 60_000
  const escape = text =>
    String(text)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
  const written = attributes =>
    Object.entries(attributes)
      .map(([name, value]) => ` ${name}="${escape(value)}"`)
      .join('')

  let size = 0

  /**
   * One element of a drawing. `above` is what it inherits, as already written.
   * With `colour` it is a copy made by `<use>`, which has no styles of its own
   * to read: what is written on it stands, `currentColor` being that colour.
   */
  function drawing(element, above, colour, depth) {
    const name = element.localName

    if (!SHAPES.test(name) || depth > 40 || size > MOST_DRAWN) return ''

    const css = getComputedStyle(element)

    if (
      colour === undefined &&
      css.display === 'none' &&
      !/^(defs|linearGradient|radialGradient|stop|clipPath|mask|pattern)$/.test(
        name,
      ) &&
      !element.closest('defs')
    ) {
      return ''
    }

    const kept = {}
    let inherited = above

    for (const each of GEOMETRY) {
      const value = attribute(element, each)
      if (value !== null) kept[each] = value
    }

    if (colour === undefined) {
      const isText = name === 'text' || name === 'tspan'
      inherited = { ...above }

      for (const each of PLACED) {
        const value = kept[each] === undefined ? css.getPropertyValue(each) : ''
        // Set by a stylesheet, which these may be too.
        if (
          /^[\d.]+px$/.test(value) &&
          value !== '0px' &&
          !/^(g|svg|a|use|text|tspan)$/.test(name)
        )
          kept[each] = value
      }
      for (const each of Object.keys({
        ...INHERITED,
        ...(isText && LETTERS),
      })) {
        const raw = css.getPropertyValue(each)
        const value = PAINTS.test(each) ? paintOf(raw) : raw

        if (value !== (above[each] ?? INHERITED[each] ?? LETTERS[each]))
          kept[each] = value
        inherited[each] = value
      }
      for (const [each, usual] of Object.entries({
        ...OWN,
        ...(name === 'stop' && STOP),
      })) {
        const raw = css.getPropertyValue(each)
        const value = PAINTS.test(each) ? paintOf(raw) : raw
        if (value !== usual && value !== '') kept[each] = value
      }
      if (css.transform !== 'none' && element.ownerSVGElement) {
        const [ox, oy] = css.transformOrigin.split(' ').map(parseFloat)
        const box =
          css.transformBox === 'fill-box' ? element.getBBox() : { x: 0, y: 0 }
        const [x, y] = [ox + box.x, oy + box.y]
        const { a, b, c, d, e, f } = new DOMMatrix()
          .translateSelf(x, y)
          .multiplySelf(new DOMMatrix(css.transform))
          .translateSelf(-x, -y)
        kept.transform = `matrix(${[a, b, c, d, e, f].map(n => Math.round(n * 1e5) / 1e5).join(' ')})`
      }
    } else {
      for (const each of [
        ...Object.keys({ ...INHERITED, ...LETTERS, ...OWN, ...STOP }),
        'transform',
      ]) {
        const value =
          element.style.getPropertyValue(each) || attribute(element, each)
        if (!value) continue
        kept[each] = /^currentcolor$/i.test(value)
          ? colour
          : PAINTS.test(each)
            ? paintOf(value)
            : value
      }
    }

    let inner = ''

    if (name === 'use') {
      const link =
        attribute(element, 'href') ?? attribute(element, 'xlink:href') ?? ''
      const target = link.startsWith('#')
        ? document.getElementById(link.slice(1))
        : null
      const { x = 0, y = 0, width = '100%', height = '100%', ...rest } = kept

      if (!target || target.contains(element)) return ''

      const own = colour ?? rgb(css.color)
      const copied =
        target.localName === 'symbol'
          ? `<svg${written({ width, height, ...(target.hasAttribute('viewBox') && { viewBox: attribute(target, 'viewBox') }) })}>${[...target.children].map(child => drawing(child, inherited, own, depth + 1)).join('')}</svg>`
          : drawing(target, inherited, own, depth + 1)
      const shift = `translate(${parseFloat(x) || 0} ${parseFloat(y) || 0})`

      return `<g${written({ ...rest, transform: rest.transform ? `${rest.transform} ${shift}` : shift })}>${copied}</g>`
    }

    for (const child of element.childNodes) {
      if (child.nodeType === 1)
        inner += drawing(child, inherited, colour, depth + 1)
      else if (child.nodeType === 3 && /^(text|tspan)$/.test(name))
        inner += escape(child.data)
    }

    const tag = name === 'a' || name === 'symbol' ? 'g' : name
    const out = `<${tag}${written(kept)}>${inner}</${tag}>`
    size += out.length - inner.length

    return out
  }

  for (const element of all) {
    if (element.localName !== 'svg' || element.ownerSVGElement) continue

    const css = getComputedStyle(element)
    const attrs = {}
    const inherited = {}
    size = 0

    for (const [name, usual] of Object.entries(INHERITED)) {
      const raw = css.getPropertyValue(name)
      const value = PAINTS.test(name) ? paintOf(raw) : raw
      inherited[name] = value
      if (value !== usual) attrs[name] = value
    }
    const fit = attribute(element, 'preserveAspectRatio')
    if (fit) attrs.preserveAspectRatio = fit

    const inner = [...element.children]
      .map(child => drawing(child, inherited, undefined, 0))
      .join('')
    Object.assign(mark(element), {
      viewBox: attribute(element, 'viewBox') ?? '',
      attrs,
      inner,
      isTooMuch: size > MOST_DRAWN,
    })
  }

  /* Fields: what they show is not part of the page's own text. */
  const linesIn = (element, css, text, isWrapped) => {
    const copy = document.createElement('div')
    // Not `clientWidth`, which leaves a field's padding out in Chrome.
    const width = [
      'paddingLeft',
      'paddingRight',
      'borderLeftWidth',
      'borderRightWidth',
    ].reduce((rest, edge) => rest - parseFloat(css[edge]), element.offsetWidth)
    const set = (name, value) =>
      copy.style.setProperty(name, value, 'important')

    set('all', 'initial')
    set('display', 'block')
    set('position', 'absolute')
    set('left', '0')
    set('top', '0')
    set('width', `${Math.max(width, 1)}px`)
    set('white-space', isWrapped ? 'pre-wrap' : 'pre')
    set('overflow-wrap', isWrapped ? 'break-word' : 'normal')
    for (const name of [
      'font',
      'line-height',
      'letter-spacing',
      'text-transform',
      'text-align',
      'direction',
    ]) {
      set(name, css.getPropertyValue(name))
    }
    copy.textContent = text.slice(0, 2000)
    document.documentElement.append(copy)

    const home = copy.getBoundingClientRect()
    const node = copy.firstChild
    const lines = []
    const range = document.createRange()

    for (let at = 0; node && at < node.length; at++) {
      range.setStart(node, at)
      range.setEnd(node, at + 1)
      const box = range.getClientRects()[0]
      if (!box) continue
      const last = lines.at(-1)
      const x = box.left - home.left

      if (last && Math.abs(last.y - (box.top - home.top)) < 2) {
        last.s += node.data[at]
        last.w = Math.max(last.w, x + box.width - last.x)
      } else {
        lines.push({
          s: node.data[at],
          x,
          y: box.top - home.top,
          w: box.width,
          h: box.height,
        })
      }
    }
    const { height } = home
    copy.remove()

    const cased =
      css.textTransform === 'uppercase'
        ? s => s.toUpperCase()
        : css.textTransform === 'lowercase'
          ? s => s.toLowerCase()
          : s => s

    return {
      height,
      lines: lines.map(line => ({
        ...line,
        s: cased(line.s.replace(/\n/g, '')),
      })),
    }
  }

  for (const element of all) {
    const name = element.localName

    if (name === 'input' || name === 'textarea' || name === 'select') {
      const css = getComputedStyle(element)
      const type = name === 'input' ? element.type : name
      const field = { type }

      if (type === 'checkbox' || type === 'radio') field.isOn = element.checked
      else if (type === 'range') {
        const [low, high] = [
          Number(element.min || 0),
          Number(element.max || 100),
        ]
        field.part =
          high > low ? (Number(element.value) - low) / (high - low) : 0
      } else if (type === 'color') field.colour = element.value
      else {
        const isEmpty = element.value === '' && name !== 'select'
        const lone = {
          submit: 'Submit',
          reset: 'Reset',
          file: 'Choose File  No file chosen',
        }[type]
        const text =
          name === 'select'
            ? (element.selectedOptions[0]?.label ?? '')
            : type === 'password'
              ? '\u2022'.repeat(element.value.length)
              : (type === 'file' ? lone : element.value) ||
                element.placeholder ||
                lone ||
                ''
        const pale =
          isEmpty && element.placeholder
            ? getComputedStyle(element, '::placeholder')
            : css
        if (text !== '') {
          Object.assign(
            field,
            linesIn(element, css, text, name === 'textarea'),
            {
              color: pale.color,
              opacity: pale === css ? 1 : Number(pale.opacity),
            },
          )
        }
      }
      mark(element).field = field
    } else if (name === 'progress' || name === 'meter') {
      const low = element.min ?? 0
      mark(element).field = {
        type: name,
        part:
          element.position === -1
            ? 0
            : (element.value - low) / (element.max - low || 1),
      }
    }
  }

  /* The page itself. */
  const root = getComputedStyle(document.documentElement)
  const isBare = css =>
    css.backgroundImage === 'none' &&
    /^(rgba\(0, 0, 0, 0\)|transparent)$/.test(css.backgroundColor)
  const isRootBare = isBare(root)
  const probe = document.createElement('i')
  probe.style.setProperty('background-color', 'Canvas', 'important')
  document.documentElement.append(probe)
  const plain = getComputedStyle(probe).backgroundColor
  probe.remove()

  return { told, plain, ground: isRootBare ? 'BODY' : 'HTML' }
}

/** In the page: what the asked colours, fonts and cut texts come to. */
export function measure({ colours, fonts, cuts }) {
  const canvas = document.createElement('canvas').getContext('2d', {
    willReadFrequently: true,
  })
  const width = (font, spacing, text) => {
    canvas.font = font
    return canvas.measureText(text).width + spacing * text.length
  }

  return {
    colours: colours.map(css => {
      canvas.fillStyle = '#000'
      canvas.fillStyle = css
      canvas.fillRect(0, 0, 1, 1)
      return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3)
    }),
    fonts: fonts.map(font => {
      canvas.font = font
      const read = canvas.measureText(' ')
      return {
        up: read.fontBoundingBoxAscent,
        down: read.fontBoundingBoxDescent,
        space: read.width,
      }
    }),
    cuts: cuts.map(key => {
      const { font, spacing, s, room } = JSON.parse(key)
      const chars = Array.from(s)
      while (
        chars.length > 0 &&
        width(font, spacing, `${chars.join('')}\u2026`) > room
      )
        chars.pop()
      const text = `${chars.join('').trimEnd()}\u2026`
      return { s: text, w: width(font, spacing, text) }
    }),
  }
}

/** What the layout's record is asked to hold of each thing's style. */
export const STYLES = [
  'display',
  'visibility',
  'opacity',
  'position',
  'color',
  'background-color',
  'background-image',
  'background-size',
  'background-position',
  'background-repeat',
  'background-clip',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'border-top-style',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'overflow-x',
  'overflow-y',
  'font-size',
  'font-weight',
  'font-family',
  'font-style',
  'letter-spacing',
  'text-decoration-line',
  'text-overflow',
  '-webkit-line-clamp',
  '-webkit-text-fill-color',
  'appearance',
  'accent-color',
  'clip-path',
  'float',
]

/** Parts of a CSS list at its outer commas (or spaces). */
function split(list, by = ',') {
  const parts = ['']
  let depth = 0

  for (const char of list) {
    if (char === '(') depth++
    if (char === ')') depth--
    if (char === by && depth === 0) parts.push('')
    else parts[parts.length - 1] += char
  }

  return parts.map(part => part.trim()).filter(part => part !== '')
}

/** A computed length or percentage in px, sums of both included. */
function lengthOf(css, whole) {
  let sum = 0

  for (const [, sign, value, unit] of css.matchAll(
    /([+-]\s*)?([\d.]+(?:e-?\d+)?)(px|%)/g,
  )) {
    const size = unit === '%' ? (Number(value) / 100) * whole : Number(value)
    sum += sign?.startsWith('-') ? -size : size
  }

  return sum
}

const round = value => Math.round(value * 10) / 10
const isNear = (a, b, by = 0.6) => Math.abs(a - b) <= by
const LEVEL = [1, 0, 0, 1, 0, 0]
const times = ([a, b, c, d, e, f], [g, h, i, j, k, l]) => [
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

/** The most tiles of one background that are drawn, and stops of one gradient. */
const MOST_TILES = 400
const MOST_STOPS = 200

/**
 * The paint list of a page. What needs the page to be told (a colour as rgb, a
 * font's height) is asked of `ask`, a function to the page's `measure`; the
 * list is drawn up anew until nothing is left to ask.
 */
export async function paintOf(snapshot, settled, { w, h }, ask) {
  const answers = { colours: new Map(), fonts: new Map(), cuts: new Map() }

  for (let round = 0; ; round++) {
    const missing = { colours: new Set(), fonts: new Set(), cuts: new Set() }
    const look = (kind, key, meanwhile) => {
      const known = answers[kind].get(key)
      if (known === undefined) missing[kind].add(key)
      return known ?? meanwhile
    }
    const drawn = drawUp(snapshot, settled, { w, h }, look)
    const asked = {
      colours: [...missing.colours],
      fonts: [...missing.fonts],
      cuts: [...missing.cuts],
    }

    if (Object.values(asked).every(keys => keys.length === 0)) return drawn
    if (round > 5) throw new Error('the page could not be measured')

    const told = await ask(asked)
    for (const kind of Object.keys(asked)) {
      asked[kind].forEach((key, at) => answers[kind].set(key, told[kind][at]))
    }
  }
}

function drawUp(
  { documents: [page], strings },
  { told, plain, ground },
  { w: pageW, h: pageH },
  look,
) {
  const { nodes, layout, textBoxes } = page
  const nameOf = node => strings[nodes.nodeName[node]] ?? ''
  const attributesOf = node => {
    const flat = nodes.attributes[node] ?? []
    const found = {}
    for (let at = 0; at < flat.length; at += 2)
      found[strings[flat[at]]] = strings[flat[at + 1]]
    return found
  }

  /* Elements: their style and place, by node. */
  const elements = new Map()
  const linesOf = new Map()

  textBoxes.layoutIndex.forEach((row, at) => {
    const [x, y, w, h] = textBoxes.bounds[at]
    if (!linesOf.has(row)) linesOf.set(row, [])
    linesOf
      .get(row)
      .push({
        x,
        y,
        w,
        h,
        start: textBoxes.start[at],
        length: textBoxes.length[at],
      })
  })

  layout.nodeIndex.forEach((node, row) => {
    if (
      elements.has(node) ||
      nodes.nodeType[node] === 3 ||
      nodes.nodeType[node] === 9
    )
      return

    const style = {}
    layout.styles[row].forEach(
      (value, at) => (style[STYLES[at]] = strings[value] ?? ''),
    )
    const [x, y, w, h] = layout.bounds[row]
    elements.set(node, {
      node,
      name: nameOf(node),
      style,
      x,
      y,
      w,
      h,
      told: told[attributesOf(node)['data-factory-mark']] ?? {},
    })
  })

  const parentOf = element => {
    let node = nodes.parentIndex[element.node]
    while (node >= 0 && !elements.has(node)) node = nodes.parentIndex[node]
    return node >= 0 ? elements.get(node) : undefined
  }

  for (const element of elements.values()) element.parent = parentOf(element)

  const px = value => parseFloat(value) || 0
  const once = (key, make) => element => (element[key] ??= make(element))
  const opacityOf = once(
    'alpha',
    ({ style, parent }) =>
      Number(style.opacity || 1) * (parent ? opacityOf(parent) : 1),
  )
  const turnOf = once('turn', ({ told, parent }) => {
    const above = parent ? turnOf(parent) : LEVEL
    return told.turn ? times(above, told.turn) : above
  })
  const isGone = once('gone', ({ style, parent }) => {
    const inset = /^inset\(([\d.]+)%/.exec(style['clip-path'])?.[1]
    return Number(inset) >= 50 || (parent ? isGone(parent) : false)
  })
  const isInDrawing = once('drawing', ({ parent }) =>
    parent ? parent.name === 'svg' || isInDrawing(parent) : false,
  )
  const bordersOf = once('edges', ({ style }) =>
    ['top', 'right', 'bottom', 'left'].map(side =>
      px(style[`border-${side}-width`]),
    ),
  )
  /** The bevelled border Chrome gives fields and buttons nobody styled. */
  const isBevelled = ({ style }) =>
    /^(outset|inset)$/.test(style['border-top-style']) &&
    !/^(none|)$/.test(style.appearance)
  const cornersOf = once('corners', element => {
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

  /* Colours: as rgb, with the opacity of all around them in their alpha. */
  const read = css => {
    const text = css.trim()
    const [, r, g, b, a = '1'] =
      /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/.exec(text) ?? []
    if (r !== undefined) return [Number(r), Number(g), Number(b), Number(a)]
    if (text === 'transparent') return [0, 0, 0, 0]
    const alpha = /\/\s*([\d.]+)(%?)\s*\)$/.exec(text)
    const rgb = look(
      'colours',
      text.replace(/\s*\/\s*[^()/]*\)$/, ')'),
      [0, 0, 0],
    )
    const none = /\/\s*none\s*\)$/.test(text)
    return [
      ...rgb,
      none ? 0 : alpha ? Number(alpha[1]) / (alpha[2] ? 100 : 1) : 1,
    ]
  }
  const written = ([r, g, b, a]) => {
    const [red, green, blue] = [r, g, b].map(Math.round)
    const alpha = Math.round(Math.min(Math.max(a, 0), 1) * 1000) / 1000
    return alpha === 1
      ? `rgb(${red}, ${green}, ${blue})`
      : `rgba(${red}, ${green}, ${blue}, ${alpha})`
  }
  const faded = ([r, g, b, a], by) => [r, g, b, a * by]

  /* What ancestors cut off. */
  const isCutting = value =>
    value !== undefined && value !== '' && value !== 'visible'
  function clipFor(element, turn, isText) {
    let left = -Infinity
    let top = -Infinity
    let right = Infinity
    let low = Infinity
    const rounds = []
    let isLoose = false
    let each = element

    if (!isText) {
      isLoose = /absolute|fixed/.test(element.style.position)
      each = element.parent
    }

    for (
      ;
      each && each.name !== 'HTML' && each.name !== 'BODY';
      each = each.parent
    ) {
      const isHolding = each.style.position !== 'static' || each.told.turn
      if (isLoose && !isHolding) continue
      isLoose = /absolute|fixed/.test(each.style.position)

      const [cutsX, cutsY] = [
        isCutting(each.style['overflow-x']),
        isCutting(each.style['overflow-y']),
      ]
      if (
        (!cutsX && !cutsY) ||
        each.style.display === 'inline' ||
        each.name === 'svg'
      )
        continue

      const its = turnOf(each)
      const isSame = its.every((value, at) => isNear(value, turn[at], 1e-3))
      if (!isSame && !(isShift(its) && isShift(turn))) continue

      const [dx, dy] = isShift(its) ? [its[4], its[5]] : [0, 0]
      const [bt, br, bb, bl] = bordersOf(each)
      const area = {
        x: each.x + dx + bl,
        y: each.y + dy + bt,
        right: each.x + dx + each.w - br,
        low: each.y + dy + each.h - bb,
      }
      if (cutsX) {
        left = Math.max(left, area.x)
        right = Math.min(right, area.right)
      }
      if (cutsY) {
        top = Math.max(top, area.y)
        low = Math.min(low, area.low)
      }
      const inner = cornersOf(each).map((r, at) =>
        Math.max(
          r -
            Math.max(
              ...[
                [bt, bl],
                [bt, br],
                [bb, br],
                [bb, bl],
              ][at],
            ),
          0,
        ),
      )
      if (cutsX && cutsY && inner.some(Boolean)) rounds.push({ ...area, inner })
    }

    if (![left, top, right, low].some(Number.isFinite)) return undefined

    const edge = {
      left: Math.max(left, -1e5),
      top: Math.max(top, -1e5),
      right: Math.min(right, 1e5),
      low: Math.min(low, 1e5),
    }
    const corners = [0, 0, 0, 0]
    for (const { x, y, right: r, low: l, inner } of rounds) {
      const meets = [
        [edge.left, x, edge.top, y],
        [edge.right, r, edge.top, y],
        [edge.right, r, edge.low, l],
        [edge.left, x, edge.low, l],
      ]
      meets.forEach(([a, b, c, d], at) => {
        if (isNear(a, b) && isNear(c, d))
          corners[at] = Math.max(corners[at], inner[at])
      })
    }

    return {
      x: edge.left,
      y: edge.top,
      w: edge.right - edge.left,
      h: edge.low - edge.top,
      corners,
    }
  }

  /** A thing where it belongs on the page, or undefined where none of it shows. */
  function placed(paint, element, isText = false) {
    const turn = turnOf(element)
    const isMoved = isShift(turn)
    const [dx, dy] = isMoved ? [turn[4], turn[5]] : [0, 0]
    const item = {
      ...paint,
      x: round(paint.x + dx),
      y: round(paint.y + dy),
      w: round(paint.w),
    }
    const area = isText
      ? { x: item.x, y: item.y - paint.size, w: item.w, h: paint.size * 1.25 }
      : { x: item.x, y: item.y, w: paint.w, h: paint.h }
    if (!isText) item.h = round(paint.h)
    if (paint.gradient?.radial && isMoved) {
      const { x, y, rx, ry } = paint.gradient.radial
      item.gradient = {
        ...paint.gradient,
        radial: {
          x: round(x + dx),
          y: round(y + dy),
          rx: round(rx),
          ry: round(ry),
        },
      }
    }
    if (!isMoved) item.turn = turn.map(value => Math.round(value * 1e5) / 1e5)
    else if (
      area.x >= pageW ||
      area.y >= pageH ||
      area.x + area.w <= 0 ||
      area.y + area.h <= 0
    )
      return undefined

    const clip = clipFor(element, turn, isText)
    if (!clip) return item

    const shown = {
      w: Math.min(area.x + area.w, clip.x + clip.w) - Math.max(area.x, clip.x),
      h: Math.min(area.y + area.h, clip.y + clip.h) - Math.max(area.y, clip.y),
    }
    // Text for screen readers alone is kept in a box of a px or none.
    if (shown.w <= (isText ? 1.5 : 0) || shown.h <= (isText ? 1.5 : 0))
      return undefined

    const isWhole =
      area.x >= clip.x - 0.1 &&
      area.y >= clip.y - 0.1 &&
      area.x + area.w <= clip.x + clip.w + 0.1 &&
      area.y + area.h <= clip.y + clip.h + 0.1
    const isByCorner = clip.corners.some((r, at) => {
      if (r === 0) return false
      const [right, low] = [at === 1 || at === 2, at > 1]
      const gapX = right ? clip.x + clip.w - area.x - area.w : area.x - clip.x
      const gapY = low ? clip.y + clip.h - area.y - area.h : area.y - clip.y
      return gapX < r * 0.3 && gapY < r * 0.3
    })
    if (!isWhole || isByCorner) {
      item.clip = {
        x: round(clip.x),
        y: round(clip.y),
        w: round(clip.w),
        h: round(clip.h),
        corners: clip.corners.map(round),
      }
    }

    return item
  }

  /* Gradients. */
  function stopsOf(parts, length, isRepeating) {
    const stops = []
    for (const part of parts) {
      const words = split(part, ' ')
      const places = []
      while (words.length > 1 && /^(calc\(|-?[\d.]+(px|%)$)/.test(words.at(-1)))
        places.unshift(words.pop())
      // A place alone only moves the middle between two stops.
      if (/^(calc\(|-?[\d.]+(px|%)$)/.test(words[0])) continue
      const css = words.join(' ')
      const ats = places.map(place =>
        length > 0 ? lengthOf(place, length) / length : 0,
      )
      for (const at of ats.length > 0 ? ats : [undefined])
        stops.push({ css, colour: read(css), at })
    }
    if (stops.length === 0) return []

    stops[0].at ??= 0
    stops.at(-1).at ??= 1
    for (let at = 1; at < stops.length; at++) {
      const before = stops[at - 1].at
      if (stops[at].at === undefined) {
        let next = at
        while (stops[next].at === undefined) next++
        stops[at].at =
          before + (Math.max(stops[next].at, before) - before) / (next - at + 1)
      }
      stops[at].at = Math.max(stops[at].at, before)
    }

    // Between modern colours CSS mixes in oklab, and SVG only in sRGB.
    const isModern = stops.some(
      ({ css }) => !/^(rgba?\(|transparent)/.test(css),
    )
    let mixed = []
    stops.forEach((stop, at) => {
      const before = stops[at - 1]
      if (
        isModern &&
        before &&
        stop.at > before.at &&
        before.css !== stop.css &&
        before.colour[3] > 0 &&
        stop.colour[3] > 0
      ) {
        for (const share of [25, 50, 75]) {
          const part = share / 100
          const css = `color-mix(in oklab, ${before.css.replace(/\s*\/\s*[^()/]*\)$/, ')')}, ${stop.css.replace(/\s*\/\s*[^()/]*\)$/, ')')} ${share}%)`
          mixed.push({
            colour: [
              ...look('colours', css, [0, 0, 0]),
              before.colour[3] + (stop.colour[3] - before.colour[3]) * part,
            ],
            at: before.at + (stop.at - before.at) * part,
          })
        }
      }
      mixed.push(stop)
    })

    const span = mixed.at(-1).at - mixed[0].at
    if (isRepeating && span > 0) {
      const from = Math.floor(-mixed[0].at / span)
      const to = Math.ceil((1 - mixed[0].at) / span)
      if ((to - from) * mixed.length > MOST_STOPS) return []
      mixed = Array.from({ length: to - from }, (_, turn) =>
        mixed.map(stop => ({ ...stop, at: stop.at + (from + turn) * span })),
      ).flat()
    }

    // Fading to nothing keeps its colour in CSS; SVG would go by way of black.
    return mixed.flatMap((stop, at) => {
      if (stop.colour[3] > 0) return [stop]
      const near = [mixed[at - 1], mixed[at + 1]].filter(
        each => each && each.colour[3] > 0,
      )
      return near.length === 0
        ? [stop]
        : near.map(({ colour: [r, g, b] }) => ({
            ...stop,
            colour: [r, g, b, 0],
          }))
    })
  }

  const SIDES = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] }

  /** One layer of `background-image` over an area: a gradient, or nothing. */
  function gradientOf(layer, { x, y, w, h }, alpha) {
    const [, repeating, kind, body] =
      /^(repeating-)?(linear|radial)-gradient\((.*)\)$/s.exec(layer) ?? []
    if (!kind) return undefined

    const parts = split(body)
    const isColour = /^(#|rgb|hsl|hwb|lab|lch|ok|color|transparent)/.test(
      parts[0],
    )
    const lead = isColour
      ? ''
      : parts
          .shift()
          .replace(
            /\bin [a-z0-9-]+( (shorter|longer|increasing|decreasing) hue)?/,
            '',
          )
          .trim()
    const finish = (stops, more) =>
      stops.length === 0
        ? undefined
        : {
            angle: 0,
            ...more,
            stops: stops.map(({ colour }) => written(faded(colour, alpha))),
            at: stops.map(({ at }) => Math.round(at * 1e4) / 1e4),
          }

    if (kind === 'linear') {
      let angle = 180
      if (/^-?[\d.]+deg/.test(lead)) angle = parseFloat(lead)
      else if (lead.startsWith('to ')) {
        const [sx, sy] = lead
          .slice(3)
          .split(' ')
          .map(side => SIDES[side] ?? [0, 0])
          .reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0])
        // Into a corner, the line that has the other two at its middle.
        angle =
          (Math.atan2(sx * (sy ? h : 1), -sy * (sx ? w : 1)) * 180) / Math.PI
      }
      const turn = (angle * Math.PI) / 180
      const length = Math.abs(w * Math.sin(turn)) + Math.abs(h * Math.cos(turn))
      return finish(stopsOf(parts, length, Boolean(repeating)), {
        angle: round(angle),
      })
    }

    const [form = '', place = '50% 50%'] = lead.split(/\s*\bat\s+/)
    const [atX = '50%', atY = '50%'] = split(place, ' ')
    const [cx, cy] = [lengthOf(atX, w), lengthOf(atY, h)]
    const sizes = split(form, ' ').filter(word => /^[\d.]|^calc/.test(word))
    const [nearX, farX] = [Math.min(cx, w - cx), Math.max(cx, w - cx)]
    const [nearY, farY] = [Math.min(cy, h - cy), Math.max(cy, h - cy)]
    const isCircle = /circle/.test(form) || sizes.length === 1
    let [rx, ry] = /closest/.test(form) ? [nearX, nearY] : [farX, farY]
    if (sizes.length > 0)
      [rx, ry] = [lengthOf(sizes[0], w), lengthOf(sizes[1] ?? sizes[0], h)]
    else if (isCircle) {
      rx = ry = /closest-side/.test(form)
        ? Math.min(nearX, nearY)
        : /farthest-side/.test(form)
          ? Math.max(farX, farY)
          : Math.hypot(rx, ry)
    } else if (!/side/.test(form)) [rx, ry] = [rx * Math.SQRT2, ry * Math.SQRT2]

    return finish(stopsOf(parts, rx, Boolean(repeating)), {
      radial: {
        x: round(x + cx),
        y: round(y + cy),
        rx: round(rx),
        ry: round(ry),
      },
    })
  }

  /** The areas a layer is painted in: the whole, or the tiles of its size. */
  function tilesOf(area, size, position, repeat) {
    if (/^(auto|cover|contain)?$/.test(size) || size === 'auto auto')
      return [area]

    const [sizeX = 'auto', sizeY = 'auto'] = split(size, ' ')
    const w = sizeX === 'auto' ? area.w : lengthOf(sizeX, area.w)
    const h = sizeY === 'auto' ? area.h : lengthOf(sizeY, area.h)
    if (!(w > 0.2 && h > 0.2)) return []
    const [placeX = '0%', placeY = '0%'] = split(position, ' ')
    const [x, y] = [lengthOf(placeX, area.w - w), lengthOf(placeY, area.h - h)]
    const [repeatX, repeatY = repeat === 'repeat-x' ? 'no-repeat' : repeat] =
      repeat.split(' ')
    const along = (at, step, whole, how) => {
      if (/^(no-repeat)$/.test(how)) return [at]
      const first = at - Math.ceil(at / step - 1e-6) * step
      return Array.from(
        {
          length: Math.min(
            Math.ceil((whole - first) / step - 1e-6),
            MOST_TILES + 1,
          ),
        },
        (_, i) => first + i * step,
      )
    }
    const across = along(
      x,
      w,
      area.w,
      repeat === 'repeat-y' ? 'no-repeat' : repeatX,
    )
    const down = along(y, h, area.h, repeat === 'repeat-y' ? 'repeat' : repeatY)
    if (across.length * down.length > MOST_TILES) return []

    return down.flatMap(dy =>
      across.map(dx => ({ x: area.x + dx, y: area.y + dy, w, h })),
    )
  }

  const nth = (list, at) => {
    const parts = split(list)
    return parts[at % parts.length] ?? ''
  }

  const paint = []
  const put = (item, element, isText) => {
    const at = item && placed(item, element, isText)
    if (at) paint.push(at)
  }

  /** The background and borders of an element, over an area of it. */
  function boxes(element, area, isGround = false) {
    const { style, name } = element
    const alpha = opacityOf(element)
    const isText = style['background-clip'] === 'text'
    const corners = cornersOf(element)
    const isEven = corners.every(r => r === corners[0])
    const form = { r: Math.max(...corners), ...(!isEven && { corners }) }
    const box = { k: 'box', ...area, ...form, border: [] }
    const isImage =
      /^(IMG|VIDEO|CANVAS|IFRAME|OBJECT|EMBED|PICTURE)$/.test(name) &&
      name !== 'PICTURE'
    const fill =
      isGround || isText
        ? [0, 0, 0, 0]
        : faded(read(style['background-color']), alpha)
    const layers =
      isGround || isText || style['background-image'] === 'none'
        ? []
        : split(style['background-image'])
    const isBevel = isBevelled(element)
    const widths = isBevel ? [1, 1, 1, 1] : bordersOf(element)
    const colours = isBevel
      ? Array(4).fill([118, 118, 118, alpha])
      : ['top', 'right', 'bottom', 'left'].map(side =>
          faded(read(style[`border-${side}-color`]), alpha),
        )
    const out = [{ ...box, ...(fill[3] > 0 && { fill: written(fill) }) }]

    // A box of nothing but borders is how CSS draws a triangle.
    const [top, right, low, left] = widths
    if (
      !isGround &&
      isNear(area.w, left + right) &&
      isNear(area.h, top + low) &&
      widths.some(Boolean)
    ) {
      const [across, down] = [left, top].map(round)
      const [wide, tall] = [area.w, area.h].map(round)
      const meets = `${across} ${down}`
      const sides = [
        `0 0L${wide} 0`,
        `${wide} 0L${wide} ${tall}`,
        `0 ${tall}L${wide} ${tall}`,
        `0 0L0 ${tall}`,
      ]
      const inner = sides
        .map((side, at) =>
          widths[at] > 0 && colours[at][3] > 0
            ? `<path d="M${side}L${meets}z" fill="${written(colours[at])}"/>`
            : '',
        )
        .join('')
      if (inner)
        put(
          {
            k: 'svg',
            ...area,
            viewBox: `0 0 ${wide} ${tall}`,
            attrs: {},
            inner,
          },
          element,
        )
      return
    }

    if (isImage) {
      put({ ...box, isImage: true }, element)
      return
    }

    layers
      .map((layer, at) => ({ layer, at }))
      .reverse()
      .forEach(({ layer, at }) => {
        const size = nth(style['background-size'], at)
        const tiles = tilesOf(
          area,
          size,
          nth(style['background-position'], at),
          nth(style['background-repeat'], at),
        )

        if (/^conic|^repeating-conic/.test(layer)) {
          out.push({ ...box, isImage: true })
          return
        }
        for (const tile of tiles) {
          const gradient = gradientOf(layer, tile, alpha)
          if (!gradient) continue
          const isOne = new Set(gradient.stops).size === 1
          const paints = isOne ? { fill: gradient.stops[0] } : { gradient }
          if (tile !== area) {
            const [right, low] = [
              Math.min(tile.x + tile.w, area.x + area.w),
              Math.min(tile.y + tile.h, area.y + area.h),
            ]
            const [x, y] = [Math.max(tile.x, area.x), Math.max(tile.y, area.y)]
            // One solid is cut to the box by hand; the rest keep their shape.
            const isCut =
              x !== tile.x ||
              y !== tile.y ||
              right !== tile.x + tile.w ||
              low !== tile.y + tile.h
            if (right <= x || low <= y) continue
            out.push({
              k: 'box',
              ...(isOne ? { x, y, w: right - x, h: low - y } : tile),
              r: 0,
              border: [],
              ...paints,
              ...((form.r > 0 || (isCut && !isOne)) && {
                within: {
                  x: round(area.x),
                  y: round(area.y),
                  w: round(area.w),
                  h: round(area.h),
                  corners,
                },
              }),
            })
          } else if (!isOne && out.length === 1 && !out[0].gradient)
            out[0].gradient = gradient
          else out.push({ ...box, ...paints })
        }
      })

    // Over all the backgrounds, as CSS paints it.
    if (widths.some((width, at) => width > 0 && colours[at][3] > 0)) {
      const border = widths.map((width, at) => [
        round(width),
        written(colours[at]),
      ])
      const dash = /^(dashed|dotted)$/.exec(style['border-top-style'])?.[0]
      const edge = { border, ...(dash && { dash }) }
      if (out.length === 1) Object.assign(out[0], edge)
      else out.push({ ...box, ...edge })
    }

    for (const { within, ...each } of out) {
      if (
        !each.fill &&
        !each.gradient &&
        !each.isImage &&
        each.border.length === 0
      )
        continue
      const item = placed(each, element)
      if (item && within && !item.clip) {
        const turn = turnOf(element)
        const [dx, dy] = isShift(turn) ? [turn[4], turn[5]] : [0, 0]
        item.clip = {
          ...within,
          x: round(within.x + dx),
          y: round(within.y + dy),
        }
      }
      if (item) paint.push(item)
    }
  }

  const fontOf = ({ style }) =>
    `${style['font-style']} ${style['font-weight']} ${style['font-size']} ${style['font-family']}`

  /** The lines drawn along a text: its own and those of what it stands in. */
  function decorationOf(element) {
    const lines = new Set()
    for (let each = element; each; each = each.parent) {
      for (const line of (each.style['text-decoration-line'] ?? '').split(
        ' ',
      )) {
        if (line !== '' && line !== 'none') lines.add(line)
      }
      if (
        /^inline-|absolute|fixed/.test(
          `${each.style.display} ${each.style.position}`,
        )
      )
        break
    }
    return [...lines].join(' ')
  }

  /** The colour of words cut out of a background: the middle of its gradient. */
  const cutOut = once('cut', element => {
    const { style, parent } = element
    if (style['background-clip'] === 'text') {
      const gradient = gradientOf(
        split(style['background-image'])[0] ?? '',
        element,
        1,
      )
      const colours = (gradient?.stops ?? [style['background-color']]).map(read)
      return [0, 1, 2, 3].map(
        at =>
          colours.reduce((sum, colour) => sum + colour[at], 0) / colours.length,
      )
    }
    return parent && style.display === 'inline' ? cutOut(parent) : [0, 0, 0, 0]
  })

  /** One line of text of an element, its box as Chrome placed it. */
  function text(element, line, { whole, color, opacity = 1 } = {}) {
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
    const words = s.trim().replace(/ {2,}/g, ' ')
    const own = read(color ?? (style['-webkit-text-fill-color'] || style.color))
    const colour = faded(
      own[3] === 0 ? cutOut(element) : own,
      opacityOf(element) * opacity,
    )
    const height = font.up + font.down
    // As in the trial, where the font does not say how tall it is.
    const up =
      height > 0 && isNear(height, line.h, 1.6)
        ? font.up
        : line.h * (height > 0 ? font.up / height : 0.78)

    if (words === '' || colour[3] === 0) return undefined

    const start = Array.from(whole ?? '')
      .slice(0, 60)
      .join('')

    return {
      k: 'text',
      x: line.x + lead * step,
      y: line.y + up,
      w: Math.max(line.w - (lead + trail) * step, 1),
      s: words,
      color: written(colour),
      size: round(px(style['font-size'])),
      weight: Number(style['font-weight']) || 400,
      family: style['font-family'],
      ...(spacing !== 0 && { spacing: Math.round(spacing * 100) / 100 }),
      ...(/italic|oblique/.test(style['font-style']) && { isItalic: true }),
      ...(decorationOf(element) && { decoration: decorationOf(element) }),
      ...(start !== '' && start !== words && { whole: start }),
    }
  }

  /** The nearest element that lays out lines, and is told to end them in dots. */
  function blockOf(element) {
    let each = element
    while (each && /^(inline|contents)$/.test(each.style.display))
      each = each.parent
    return each
  }

  const clampLines = new Map()

  function textRow(element, row) {
    const all = strings[layout.text[row]] ?? ''
    const whole = all.replace(/\s+/g, ' ').trim()
    const block = blockOf(element)
    const clamp = Number(block?.style['-webkit-line-clamp']) || 0
    const spacing = px(element.style['letter-spacing'])

    for (const box of linesOf.get(row) ?? []) {
      let line = { ...box, s: all.substr(box.start, box.length) }
      const room = block
        ? block.x +
          block.w -
          px(block.style['padding-right']) -
          bordersOf(block)[1] -
          line.x
        : 0

      if (clamp > 0) {
        const tops = clampLines.get(block) ?? []
        if (!tops.some(top => isNear(top, box.y, 3))) tops.push(box.y)
        clampLines.set(block, tops)
        const at = tops.findIndex(top => isNear(top, box.y, 3))
        if (at >= clamp) {
          // Chrome ends the last line it shows in dots.
          const last = block.lastLine
          if (last && !last.isCut) {
            last.isCut = true
            const cut = look(
              'cuts',
              JSON.stringify({
                font: last.font,
                spacing: last.spacing,
                s: last.item.s,
                room: last.room,
              }),
              last.item,
            )
            last.item.s = cut.s
            last.item.w = round(cut.w)
          }
          continue
        }
      }

      const isDotted =
        block?.style['text-overflow'] === 'ellipsis' &&
        isCutting(block.style['overflow-x']) &&
        line.w > room + 0.5
      if (isDotted && room <= 0) continue
      if (isDotted) {
        const cut = look(
          'cuts',
          JSON.stringify({ font: fontOf(element), spacing, s: line.s, room }),
          line,
        )
        line = { ...line, s: cut.s, w: cut.w }
      }

      const item = text(element, line, { whole })
      const at = item && placed(item, element, true)
      if (!at) continue
      paint.push(at)
      if (clamp > 0)
        block.lastLine = { item: at, font: fontOf(element), spacing, room }
    }
  }

  /** A mark such as a tick, as a drawing over an area. */
  const sign = (area, d, colour) => ({
    k: 'svg',
    ...area,
    viewBox: '0 0 16 16',
    attrs: { fill: 'none', stroke: colour, 'stroke-width': '2' },
    inner: `<path d="${d}"/>`,
  })

  /** What a form control shows inside its own box. */
  function field(element) {
    const {
      style,
      x,
      y,
      w,
      h,
      told: { field },
    } = element
    const alpha = opacityOf(element)
    const isPlain = style.appearance === 'none'
    const accent = written(
      faded(
        style['accent-color'] === 'auto'
          ? [0, 117, 255, 1]
          : read(style['accent-color']),
        alpha,
      ),
    )
    const grey = value => written([value, value, value, alpha])
    const add = (more, area = {}) =>
      put({ k: 'box', x, y, w, h, r: 0, border: [], ...area, ...more }, element)

    if (field.type === 'checkbox' || field.type === 'radio') {
      if (isPlain) return
      const isRound = field.type === 'radio'
      const r = isRound ? w / 2 : 2
      const edge = [1, 1, 1, 1].map(width => [
        width,
        field.isOn ? accent : grey(118),
      ])
      add({
        r,
        fill: field.isOn && !isRound ? accent : grey(255),
        border: edge,
      })
      if (field.isOn && isRound) {
        add(
          { r: w * 0.3, fill: accent },
          { x: x + w * 0.2, y: y + h * 0.2, w: w * 0.6, h: h * 0.6 },
        )
      } else if (field.isOn)
        put(
          sign({ x, y, w, h }, 'M3.5 8.5L6.5 11.5L12.5 4.5', grey(255)),
          element,
        )
      return
    }

    if (
      field.type === 'range' ||
      field.type === 'progress' ||
      field.type === 'meter'
    ) {
      if (isPlain) return
      const isRange = field.type === 'range'
      const tall = isRange ? 6 : Math.min(h, 8)
      const knob = isRange ? 16 : 0
      const part = Math.min(Math.max(field.part || 0, 0), 1)
      const bar = { x, y: y + (h - tall) / 2, h: tall }
      const filled = part * (w - knob) + knob / 2
      add({ r: tall / 2, fill: grey(228) }, { ...bar, w })
      if (part > 0)
        add(
          {
            r: tall / 2,
            fill:
              field.type === 'meter' ? written([16, 124, 16, alpha]) : accent,
          },
          { ...bar, w: filled },
        )
      if (isRange)
        add(
          { r: 8, fill: accent },
          { x: x + part * (w - knob), y: y + h / 2 - 8, w: knob, h: knob },
        )
      return
    }

    if (field.type === 'color') {
      add(
        { fill: field.colour },
        { x: x + 5, y: y + 5, w: Math.max(w - 10, 1), h: Math.max(h - 10, 1) },
      )
      return
    }

    const [top, right, low, left] = bordersOf(element)
    const inside = {
      x: x + left + px(style['padding-left']),
      y: y + top + px(style['padding-top']),
      h: h - top - low - px(style['padding-top']) - px(style['padding-bottom']),
    }
    const isSelect = field.type === 'select'

    if (field.lines) {
      // Chrome keeps a list's own text a little off its padding.
      const off = isSelect && !isPlain ? 4 : 0
      const down = field.type === 'textarea' ? 0 : (inside.h - field.height) / 2
      const whole = field.lines
        .map(({ s }) => s)
        .join('')
        .replace(/\s+/g, ' ')
        .trim()

      for (const line of field.lines) {
        const at = {
          ...line,
          x: inside.x + line.x + off,
          y: inside.y + line.y + down,
        }
        const item = text(element, at, {
          whole,
          color: field.color,
          opacity: field.opacity,
        })
        if (item && at.y < y + h) {
          const isOver = at.x + at.w > x + w - right + 0.5
          const shown = placed(item, element, true)
          if (shown && isOver && !shown.clip) {
            shown.clip = {
              x: round(x + left),
              y: round(y + top),
              w: round(w - left - right),
              h: round(h - top - low),
              corners: [0, 0, 0, 0],
            }
          }
          if (shown) paint.push(shown)
        }
      }
    }
    if (isSelect && !isPlain) {
      const colour = written(faded(read(style.color), alpha))
      put(
        sign(
          { x: x + w - right - 16, y: y + h / 2 - 7, w: 14, h: 14 },
          'M3.5 6L8 10.5L12.5 6',
          colour,
        ),
        element,
      )
    }
  }

  /** The lines an inline element is broken into, each to get its own box. */
  function piecesOf(element) {
    const { style } = element
    const pieces = []
    layout.nodeIndex.forEach((node, row) => {
      if (!linesOf.has(row)) return
      let each = elements.get(node) ?? elements.get(nodes.parentIndex[node])
      while (each && each !== element) each = each.parent
      if (each) pieces.push(...linesOf.get(row))
    })
    const rows = []
    for (const piece of pieces) {
      const row = rows.find(each => isNear(each.y, piece.y, 3))
      if (row) {
        const right = Math.max(row.x + row.w, piece.x + piece.w)
        row.x = Math.min(row.x, piece.x)
        row.w = right - row.x
      } else rows.push({ ...piece })
    }
    if (rows.length < 2) return [element]
    const [up, low] = ['top', 'bottom'].map(
      side => px(style[`padding-${side}`]) + px(style[`border-${side}-width`]),
    )
    // The first and last line hold the padding and border of the ends.
    const [before, after] = ['left', 'right'].map(
      side => px(style[`padding-${side}`]) + px(style[`border-${side}-width`]),
    )
    return rows.map(({ x, y, w, h }, at) => {
      const [left, right] = [
        at === 0 ? before : 0,
        at === rows.length - 1 ? after : 0,
      ]
      return { x: x - left, y: y - up, w: w + left + right, h: h + up + low }
    })
  }

  /* The page's own colour, then everything in the order it is painted. */
  const canvas = read(plain)
  const groundOf = [...elements.values()].find(({ name }) => name === ground)
  const base = groundOf
    ? read(groundOf.style['background-color'])
    : [0, 0, 0, 0]
  const bg = written(
    [0, 1, 2].map(i => base[i] * base[3] + canvas[i] * (1 - base[3])).concat(1),
  )

  if (groundOf && groundOf.style['background-image'] !== 'none') {
    const { style } = groundOf
    boxes(
      {
        ...groundOf,
        parent: undefined,
        told: {},
        turn: LEVEL,
        corners: [0, 0, 0, 0],
        edges: [0, 0, 0, 0],
        style: { ...style, 'background-color': 'rgba(0, 0, 0, 0)' },
      },
      { x: 0, y: 0, w: pageW, h: pageH },
    )
  }

  const rows = layout.nodeIndex
    .map((node, row) => ({ node, row, order: layout.paintOrders?.[row] ?? 0 }))
    .sort((a, b) => a.order - b.order || a.row - b.row)
  const seen = new Set()

  for (const { node, row } of rows) {
    const isText = linesOf.has(row)
    let element = elements.get(node)
    if (!element && isText) element = elements.get(nodes.parentIndex[node])
    if (!element || isGone(element) || isInDrawing(element)) continue
    if (element.style.visibility !== 'visible' || opacityOf(element) === 0)
      continue

    if (isText) {
      if (element.name !== 'svg') textRow(element, row)
      continue
    }
    // A pseudo-element's words come as a second row of the same node.
    if (seen.has(node) || nodes.nodeType[node] === 3) continue
    seen.add(node)

    const { name, x, y, w, h, told: mine, style } = element
    if (w <= 0 || h <= 0) continue

    const isControl =
      /^(checkbox|radio|range|progress|meter)$/.test(mine.field?.type) &&
      style.appearance !== 'none'
    if (!isControl) {
      const areas =
        style.display === 'inline' &&
        !/^(IMG|svg)$/.test(name) &&
        (style['background-color'] !== 'rgba(0, 0, 0, 0)' ||
          bordersOf(element).some(Boolean))
          ? piecesOf(element)
          : [element]
      for (const area of areas) {
        boxes(
          element,
          { x: area.x, y: area.y, w: area.w, h: area.h },
          name === ground,
        )
      }
    }

    if (mine.inner !== undefined) {
      const [top, right, low, left] = bordersOf(element)
      const inset = side => px(style[`padding-${side}`])
      const area = {
        x: x + left + inset('left'),
        y: y + top + inset('top'),
        w: w - left - right - inset('left') - inset('right'),
        h: h - top - low - inset('top') - inset('bottom'),
      }
      if (mine.isTooMuch)
        put({ k: 'box', ...area, r: 0, border: [], isImage: true }, element)
      else if (mine.inner !== '') {
        const alpha = opacityOf(element)
        put(
          {
            k: 'svg',
            ...area,
            viewBox: mine.viewBox || `0 0 ${round(area.w)} ${round(area.h)}`,
            attrs: {
              ...mine.attrs,
              ...(alpha < 1 && {
                opacity: String(Math.round(alpha * 1000) / 1000),
              }),
            },
            inner: mine.inner,
          },
          element,
        )
      }
    }
    if (mine.field) field(element)
  }

  return { bg, paint }
}
