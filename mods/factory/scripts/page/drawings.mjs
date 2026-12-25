/**
 * In the page: its inline drawings, each written out with the styles it ended
 * up with, and with what it borrows from others. Goes by the `factory` of
 * reading.mjs.
 */
export function drawings() {
  const { all, alphaOf, attribute, byId, inPage, of } = factory
  const { told, mark } = factory.notes()
  const canvas = inPage('createElement')('canvas').getContext('2d', {
    willReadFrequently: true,
  })

  /* Colours inside drawings, as rgb. */
  const rgb = css => {
    if (/^rgba?\(/.test(css) || css === 'none') return css

    const alpha = alphaOf(css)
    canvas.fillStyle = '#000'
    canvas.fillStyle = css.replace(/\s*\/\s*[^()/]*\)$/, ')')
    canvas.fillRect(0, 0, 1, 1)
    const [r, g, b] = canvas.getImageData(0, 0, 1, 1).data

    return alpha < 1
      ? `rgba(${r}, ${g}, ${b}, ${alpha})`
      : `rgb(${r}, ${g}, ${b})`
  }
  // The ids a drawing refers to, for those outside it to be copied into it.
  let needed = new Set()
  const paintOf = css => {
    const local = /^url\("?#([^")]+)"?\)/.exec(css)

    if (!local) return rgb(css)
    needed.add(local[1])

    return `url(#${local[1]})`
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
    const name = of(element, 'localName')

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

    // One within another cuts off what paints past it, unless it says so. The
    // outermost is left to do so: what is around it is not its own.
    if (
      name === 'svg' &&
      of(element, 'ownerSVGElement') &&
      css.overflow === 'visible'
    )
      kept.overflow = 'visible'

    let inner = ''

    if (name === 'use') {
      const link =
        attribute(element, 'href') ?? attribute(element, 'xlink:href') ?? ''
      const target = link.startsWith('#')
        ? byId(link.slice(1))
        : null
      const { x = 0, y = 0, width = '100%', height = '100%', ...rest } = kept

      if (!target || of(target, 'contains')(element)) return ''

      const own = colour ?? rgb(css.color)
      const copied =
        of(target, 'localName') === 'symbol'
          ? // It cuts off what paints past it as a drawing within one does,
            // unless it says otherwise.
            `<svg${written({ width, height, ...(target.hasAttribute('viewBox') && { viewBox: attribute(target, 'viewBox') }), ...(getComputedStyle(target).overflow === 'visible' && { overflow: 'visible' }) })}>${[...target.children].map(child => drawing(child, inherited, own, depth + 1)).join('')}</svg>`
          : drawing(target, inherited, own, depth + 1)
      const shift = `translate(${parseFloat(x) || 0} ${parseFloat(y) || 0})`

      return `<g${written({ ...rest, transform: rest.transform ? `${rest.transform} ${shift}` : shift })}>${copied}</g>`
    }

    // A gradient may leave its stops to another.
    const lender =
      /Gradient$/.test(name) && element.children.length === 0
        ? byId(
            (
              attribute(element, 'href') ??
              attribute(element, 'xlink:href') ??
              ''
            ).slice(1),
          )
        : null

    for (const child of (lender ?? element).childNodes) {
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

  /** What a drawing refers to in others, for it to have a copy of its own. */
  function lentTo(root) {
    const done = new Set()
    let copied = ''

    // A copy may refer to more: the set grows while it is gone through.
    for (const id of needed) {
      const target = byId(id)

      if (done.has(id) || !target || root.contains(target)) continue
      done.add(id)
      copied += drawing(target, {}, undefined, 1)
    }

    return copied && `<defs>${copied}</defs>`
  }

  for (const element of all('body svg')) {
    if (element.ownerSVGElement) continue

    const css = getComputedStyle(element)
    const attrs = {}
    const inherited = {}
    size = 0
    needed = new Set()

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
    const lent = lentTo(element)
    Object.assign(mark(element), {
      viewBox: attribute(element, 'viewBox') ?? '',
      attrs,
      inner: lent + inner,
      isTooMuch: size > MOST_DRAWN,
    })
  }

  return told
}
