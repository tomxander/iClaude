/**
 * In the page: where its drawings paint, for those with words over or in them,
 * and the words in them. Goes by the `factory` of reading.mjs.
 */
export function inks() {
  const { all, alphaOf, boxOf, inPage, of } = factory
  const { told, mark } = factory.notes()
  /** Cells to a drawing, and places tried in all: a big one stays untold. */
  const MOST_CELLS = 2500
  const MOST_TRIED = 400_000
  let tried = 0
  const isMeeting = (a, b) =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  const isPainting = (css, kind) =>
    css[kind] !== 'none' &&
    Number(css[`${kind}Opacity`]) !== 0 &&
    alphaOf(css[kind]) !== 0
  const isStroking = css =>
    isPainting(css, 'stroke') && parseFloat(css.strokeWidth) > 0
  /** What is only there for others to use. */
  const LENT = 'defs, symbol, clipPath, mask, pattern, marker'

  /* Where there are words outside of drawings. */
  const words = []
  const walker = inPage('createTreeWalker')(
    inPage('body'),
    NodeFilter.SHOW_TEXT,
  )
  const range = inPage('createRange')()

  while (walker.nextNode()) {
    const node = walker.currentNode
    if (!node.data.trim() || node.parentElement instanceof SVGElement) continue
    range.selectNodeContents(node)
    words.push(...range.getClientRects())
  }
  for (const field of all('input, select, textarea')) {
    words.push(boxOf(field))
  }

  /** How faded something in a drawing is by all it stands in there. */
  function veilOf(element, svg) {
    let opacity = 1
    let isUnknown = false

    for (let each = element; each && each !== svg; each = of(each, 'parentElement')) {
      const css = getComputedStyle(each)

      opacity *= Number(css.opacity)
      isUnknown ||=
        css.filter !== 'none' ||
        css.maskImage !== 'none' ||
        css.mixBlendMode !== 'normal'
    }

    return { opacity, isUnknown }
  }

  /** Where a run of words is: one place, or along a path one to a letter. */
  function placesOf(node, isOnPath) {
    if (!isOnPath) {
      range.selectNodeContents(node)

      return [range.getBoundingClientRect()]
    }

    return Array.from({ length: Math.min(node.length, 200) }, (_, at) => {
      range.setStart(node, at)
      range.setEnd(node, at + 1)

      return node.data[at].trim() && range.getBoundingClientRect()
    }).filter(Boolean)
  }

  /**
   * The words of a drawing, each run where it is and as large as it shows;
   * `isUnknown` where they are painted with something else than a colour.
   */
  function labelsOf(svg) {
    const labels = []
    const its = inPage('createTreeWalker')(svg, NodeFilter.SHOW_TEXT)

    while (its.nextNode()) {
      const node = its.currentNode
      const element = node.parentElement
      const closest = of(element, 'closest')
      const holder = closest('text, foreignObject')
      const s = node.data.replace(/\s+/g, ' ').trim()
      if (!s || !holder || closest(LENT)) continue

      const css = getComputedStyle(element)
      const isForeign = holder.localName === 'foreignObject'
      const isFilled = isForeign || isPainting(css, 'fill')
      const veil = veilOf(element, svg)
      const alpha = Number(css.fillOpacity) * veil.opacity
      if (css.visibility !== 'visible' || veil.opacity === 0) continue
      if (!isFilled && !isStroking(css)) continue

      const matrix = holder.getScreenCTM()
      const scale = matrix ? Math.sqrt(Math.abs(matrix.a * matrix.d - matrix.b * matrix.c)) : 1
      const isUnknown =
        isForeign || !isFilled || veil.isUnknown || /^(url|context)/.test(css.fill)

      for (const { left, top, width, height } of placesOf(node, closest('textPath'))) {
        if (width === 0) continue

        labels.push({
          s: s.slice(0, 60),
          x: Math.round((left + scrollX) * 10) / 10,
          y: Math.round((top + scrollY) * 10) / 10,
          w: Math.round(width * 10) / 10,
          h: Math.round(height * 10) / 10,
          size: Math.round(parseFloat(css.fontSize) * scale * 10) / 10,
          weight: Number(css.fontWeight) || 400,
          ...(isUnknown ? { isUnknown } : { fill: css.fill, alpha }),
        })
      }
    }

    return labels
  }

  /** What paints in a drawing: how to try a place, and what it is within. */
  function shapesOf(svg) {
    const shapes = []

    for (const element of all('*', svg)) {
      if (of(element, 'closest')(LENT)) continue

      const css = getComputedStyle(element)
      if (css.display === 'none' || css.visibility !== 'visible') continue
      if (veilOf(element, svg).opacity === 0) continue

      const within = boxOf(element)
      if (/^(use|image|foreignObject)$/.test(of(element, 'localName'))) {
        shapes.push({ within })
        continue
      }
      if (!(element instanceof SVGGeometryElement)) continue

      const isFilled = isPainting(css, 'fill')
      const isStroked = isStroking(css)
      const back = element.getScreenCTM()?.inverse()
      if ((!isFilled && !isStroked) || !back) continue

      // A stroke is not within the box of its shape.
      const by = isStroked ? parseFloat(css.strokeWidth) / Math.min(Math.abs(back.a) || 1, 1) : 0
      shapes.push({
        within: {
          left: within.left - by,
          top: within.top - by,
          right: within.right + by,
          bottom: within.bottom + by,
        },
        has: (x, y) => {
          const point = new DOMPoint(x, y).matrixTransform(back)
          return (
            (isFilled && element.isPointInFill(point)) ||
            (isStroked && element.isPointInStroke(point))
          )
        },
      })
    }

    return shapes
  }

  function inkOf(svg, home) {
    const cell = Math.max(3, Math.ceil(Math.sqrt((home.width * home.height) / MOST_CELLS)))
    const across = Math.ceil(home.width / cell)
    const down = Math.ceil(home.height / cell)
    const shapes = shapesOf(svg)
    const cells = new Uint8Array(across * down)

    for (const { within, has } of shapes) {
      const [fromX, toX] = [within.left, within.right].map(x => Math.floor((x - home.left) / cell))
      const [fromY, toY] = [within.top, within.bottom].map(y => Math.floor((y - home.top) / cell))

      for (let row = Math.max(fromY, 0); row <= Math.min(toY, down - 1); row++) {
        for (let column = Math.max(fromX, 0); column <= Math.min(toX, across - 1); column++) {
          const at = row * across + column
          if (cells[at]) continue
          if ((tried += 5) > MOST_TRIED) return undefined

          const [x, y] = [home.left + column * cell, home.top + row * cell]
          const isIn =
            !has ||
            [
              [0.5, 0.5],
              [0.1, 0.1],
              [0.9, 0.1],
              [0.1, 0.9],
              [0.9, 0.9],
            ].some(([dx, dy]) => has(x + dx * cell, y + dy * cell))
          if (isIn) cells[at] = 1
        }
      }
    }

    return { cell, across, marks: cells.join('') }
  }

  for (const svg of all('body svg')) {
    if (svg.ownerSVGElement) continue

    const outer = svg.getBoundingClientRect()
    const css = getComputedStyle(svg)
    const edge = side =>
      parseFloat(css[`padding${side}`]) + parseFloat(css[`border${side}Width`])
    const home = {
      left: outer.left + edge('Left'),
      top: outer.top + edge('Top'),
      width: outer.width - edge('Left') - edge('Right'),
      height: outer.height - edge('Top') - edge('Bottom'),
    }
    if (home.width <= 0 || home.height <= 0) continue

    const labels = labelsOf(svg)
    if (labels.length === 0 && !words.some(each => isMeeting(each, outer))) continue

    const inked = inkOf(svg, home)
    Object.assign(mark(svg), { ...(inked && { inked }), labels })
  }

  return told
}
