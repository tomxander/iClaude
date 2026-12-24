/**
 * In the page: where its drawings paint, for those with words over or in them,
 * and the words in them. Stands alone, for it is sent there as text.
 */
export function inks() {
  const MARK = 'data-factory-mark'
  /** Cells to a drawing, and places tried in all: a big one stays untold. */
  const MOST_CELLS = 2500
  const MOST_TRIED = 400_000
  const told = {}
  let marks = document.querySelectorAll(`[${MARK}]`).length
  let tried = 0
  const mark = element => {
    if (!element.hasAttribute(MARK)) element.setAttribute(MARK, ++marks)
    return (told[element.getAttribute(MARK)] ??= {})
  }
  const isMeeting = (a, b) =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  const isPainting = (css, kind) =>
    css[kind] !== 'none' &&
    css[`${kind}Opacity`] !== '0' &&
    !/, 0\)$|\/ 0\)$/.test(css[kind])

  /* Where there are words outside of drawings. */
  const words = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const range = document.createRange()

  while (walker.nextNode()) {
    const node = walker.currentNode
    if (!node.data.trim() || node.parentElement instanceof SVGElement) continue
    range.selectNodeContents(node)
    words.push(...range.getClientRects())
  }
  for (const field of document.querySelectorAll('input, select, textarea')) {
    words.push(field.getBoundingClientRect())
  }

  /** The words of a drawing, each run where it is and as large as it shows. */
  function labelsOf(svg) {
    const labels = []

    for (const element of svg.querySelectorAll('text, tspan')) {
      const css = getComputedStyle(element)
      const matrix = element.getScreenCTM()
      const scale = matrix ? Math.sqrt(Math.abs(matrix.a * matrix.d - matrix.b * matrix.c)) : 1

      for (const node of element.childNodes) {
        const s = node.nodeType === 3 ? node.data.replace(/\s+/g, ' ').trim() : ''
        if (!s || css.visibility !== 'visible' || element.closest('defs')) continue

        range.selectNodeContents(node)
        const { left, top, width, height } = range.getBoundingClientRect()
        if (width === 0) continue

        labels.push({
          s: s.slice(0, 60),
          x: Math.round((left + scrollX) * 10) / 10,
          y: Math.round((top + scrollY) * 10) / 10,
          w: Math.round(width * 10) / 10,
          h: Math.round(height * 10) / 10,
          size: Math.round(parseFloat(css.fontSize) * scale * 10) / 10,
          weight: Number(css.fontWeight) || 400,
          fill: css.fill,
          alpha: Number(css.fillOpacity),
        })
      }
    }

    return labels
  }

  /** What paints in a drawing: how to try a place, and what it is within. */
  function shapesOf(svg) {
    const shapes = []

    for (const element of svg.querySelectorAll('*')) {
      if (element.closest('defs, symbol, clipPath, mask, pattern, marker')) continue

      const css = getComputedStyle(element)
      if (css.display === 'none' || css.visibility !== 'visible') continue

      const within = element.getBoundingClientRect()
      if (/^(use|image|foreignObject)$/.test(element.localName)) {
        shapes.push({ within })
        continue
      }
      if (!(element instanceof SVGGeometryElement)) continue

      const isFilled = isPainting(css, 'fill')
      const isStroked = isPainting(css, 'stroke') && parseFloat(css.strokeWidth) > 0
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
    const marks = new Uint8Array(across * down)

    for (const { within, has } of shapes) {
      const [fromX, toX] = [within.left, within.right].map(x => Math.floor((x - home.left) / cell))
      const [fromY, toY] = [within.top, within.bottom].map(y => Math.floor((y - home.top) / cell))

      for (let row = Math.max(fromY, 0); row <= Math.min(toY, down - 1); row++) {
        for (let column = Math.max(fromX, 0); column <= Math.min(toX, across - 1); column++) {
          const at = row * across + column
          if (marks[at]) continue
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
          if (isIn) marks[at] = 1
        }
      }
    }

    return { cell, across, marks: marks.join('') }
  }

  for (const svg of document.body.querySelectorAll('svg')) {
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
