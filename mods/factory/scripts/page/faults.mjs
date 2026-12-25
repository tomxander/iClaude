/**
 * In the page, right after pieces.mjs: what is out of place in the shown state,
 * as `Fault` of types/index.d.ts. Each is measured and not guessed: what may be
 * meant so is passed over. Goes by the `factory` of reading.mjs.
 */
export function faults() {
  const { alphaOf, attribute, inPage, laid, of } = factory
  const { found, boxes, isShut, cut, wordsOf } = laid
  const MOST = 40
  /** Edges this far apart are the same to the eye, or else meant apart. */
  const [LEAST_OFF, MOST_OFF] = [1, 3.5]
  /** Each of a line is held against all others, which takes too long for more. */
  const MOST_IN_LINE = 500
  const told = []

  const quoted = ({ piece, element, isPlain }) => {
    if (!isPlain) return `"${piece.name}"`

    // A name that is but a word for its kind says which one by its words.
    const words = cut(wordsOf(element))
    const kind = piece.name.toLowerCase()

    return words ? `The ${kind} with "${words}"` : `A ${kind}`
  }
  const tell = (is, its, text) => {
    if (told.length < MOST) told.push({ is, at: its?.piece.at, text })
  }
  const isWithin = (a, b) => of(a, 'contains')(b)

  const meet = (a, b) => ({
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  })

  /* The page scrolls sideways. */
  const root = inPage('documentElement')

  if (!isShut && root.scrollWidth > innerWidth + 1) {
    const widest = boxes.find(
      ({ found: its, box, view }) =>
        its && Math.min(box.right, view.right) > innerWidth + 1,
    )?.found
    const named =
      widest && quoted(widest).replace(/^(?:The|A) /, first => first.toLowerCase())

    tell(
      'wide',
      widest,
      widest
        ? `The page scrolls sideways, as ${named} goes past its edge.`
        : 'The page scrolls sideways.',
    )
  }

  /* Where the letters of each piece are, line by line. */
  const canvas = inPage('createElement')('canvas').getContext('2d')
  const range = inPage('createRange')()
  const fonts = new Map()
  const fontOf = css => {
    const font = [css.fontStyle, css.fontWeight, css.fontSize, css.fontFamily].join(' ')

    if (!fonts.has(font)) {
      canvas.font = font

      const capital = canvas.measureText('H')

      fonts.set(font, {
        up: capital.fontBoundingBoxAscent,
        high: capital.actualBoundingBoxAscent,
      })
    }

    return { font, ...fonts.get(font) }
  }
  /** How far the letters of a text go below their line. */
  const depthOf = (font, text) => {
    canvas.font = font

    return Math.max(canvas.measureText(text).actualBoundingBoxDescent, 0)
  }
  const isForShow = element => {
    for (let each = element; each; each = of(each, 'parentElement')) {
      if (attribute(each, 'aria-hidden') === 'true') return true
    }

    return false
  }
  const linesOf = ({ node, css, view, isTurned, parent }) => {
    const isUpright = /^horizontal/.test(css.writingMode)

    if (isTurned || !isUpright || alphaOf(css.color) === 0) return []

    range.selectNodeContents(node)

    const { font, up, high } = fontOf(css)
    const rects = [...range.getClientRects()].filter(({ width }) => width > 0)

    return rects.map(({ left, top, right }) => {
      const base = top + scrollY + up

      return {
        // From the head of a capital to the line it stands on.
        left: left + scrollX,
        top: base - high,
        right: right + scrollX - Math.max(parseFloat(css.letterSpacing) || 0, 0),
        bottom: base,
        // Which line has a "g" is known where there is only one.
        low: rects.length === 1 ? depthOf(font, node.data) : 0,
        view,
        parent,
      }
    })
  }
  const worded = found
    .filter(({ element, texts }) => texts.length > 0 && !isForShow(element))
    .map(its => ({ its, lines: its.texts.flatMap(linesOf) }))
  const seenOf = line => ({ ...meet(line, line.view), parent: line.parent })
  const isMuch = ({ left, top, right, bottom }, much) =>
    right - left > much && bottom - top > much

  /* Words cut off. All of them out of view is hidden, and no accident. */
  const isCut = ({ left, top, right, bottom, low, view }) => {
    const { why } = view
    // Words for those who listen alone: in a pixel, or put off the page.
    const isUnseen =
      view.right - view.left <= 1 ||
      view.bottom - view.top <= 1 ||
      right <= 0 ||
      bottom <= 0

    if (isUnseen) return false

    return (
      (why.left === 'cut' && view.left - left > 2) ||
      (why.right === 'cut' && right - view.right > 2) ||
      (why.top === 'cut' && view.top - top > 1.5) ||
      (why.bottom === 'cut' && bottom + low - view.bottom > 1.5)
    )
  }

  for (const { its, lines } of worded) {
    if (lines.some(isCut) && lines.some(line => isMuch(seenOf(line), 2))) {
      tell('cut', its, `${quoted(its)} is cut off.`)
    }
  }

  /* Words over words. */
  const SIDES = ['Top', 'Right', 'Bottom', 'Left']
  /** Whether it was put where it is, and does not just lie there. */
  const isPlaced = ({ css }) =>
    /absolute|fixed|sticky/.test(css.position) ||
    (css.position === 'relative' &&
      SIDES.some(side => Math.abs(parseFloat(css[side.toLowerCase()])) > 0)) ||
    css.transform !== 'none' ||
    css.translate !== 'none' ||
    SIDES.some(side => parseFloat(css[`margin${side}`]) < 0)
  const pathOf = its => {
    const path = []

    for (let each = its; each; each = each.parent) path.push(each)

    return path
  }
  /** Whether what holds either line lies over the other's on purpose. */
  const isMeant = (a, b) => {
    const [ones, others] = [pathOf(a), pathOf(b)]
    const above = new Set(others)
    const mine = ones.slice(0, ones.findIndex(each => above.has(each)))
    const common = ones[mine.length]
    const theirs = others.slice(0, others.indexOf(common))

    if ([...mine, ...theirs].some(isPlaced)) return true

    // Two things in one cell of a grid, one put there by its place.
    const [one, other] = [mine.at(-1), theirs.at(-1)]

    return (
      /grid/.test(common.css.display) &&
      Boolean(one && other) &&
      isMuch(meet(one.box, other.box), 2)
    )
  }
  const lying = worded
    .map(({ its, lines }) => {
      const seen = lines.map(seenOf).filter(line => isMuch(line, 2))

      return {
        its,
        seen,
        top: Math.min(...seen.map(({ top }) => top)),
        bottom: Math.max(...seen.map(({ bottom }) => bottom)),
      }
    })
    .filter(({ seen }) => seen.length > 0)
    .sort((a, b) => a.top - b.top)

  lying.forEach((one, at) => {
    for (const other of lying.slice(at + 1)) {
      if (other.top >= one.bottom - 2) break
      if (
        isWithin(one.its.element, other.its.element) ||
        isWithin(other.its.element, one.its.element)
      ) {
        continue
      }

      const isOver = one.seen.some(a =>
        other.seen.some(
          b => isMuch(meet(a, b), 2) && !isMeant(a.parent, b.parent),
        ),
      )
      const [first, second] = [one.its, other.its].sort((a, b) => a.index - b.index)

      if (isOver) {
        tell('overlap', second, `${quoted(first)} and ${quoted(second)} overlap.`)
      }
    }
  })

  /* One of several that stand in a line, a little off it. */
  const inside = new Map()

  for (const each of boxes) {
    if (!each.parent) continue
    if (!inside.has(each.parent)) inside.set(each.parent, [])
    inside.get(each.parent).push(each)
  }

  const isAtStart = value =>
    /^(?:normal|auto|legacy|stretch|start|flex-start|self-start)$/.test(value)
  const isBare = element =>
    [...of(element, 'childNodes')].some(
      node => of(node, 'nodeType') === 3 && node.data.trim(),
    )
  /** The piece that a box is, or the one that begins where it does. */
  const pieceAt = ({ found: its, element, box }, side) =>
    its ??
    found.find(
      each =>
        isWithin(element, each.element) &&
        Math.abs(each.box[side] - box[side]) <= 0.5,
    )

  function lookAlong(group, side, isWhole) {
    if (group.length > MOST_IN_LINE) return

    const isX = side === 'left'
    const [ends, before] = isX ? ['right', 'marginLeft'] : ['bottom', 'marginTop']

    for (const odd of group) {
      const others = group.filter(
        each =>
          each !== odd &&
          (isWhole || Math.abs(each.box[side] - odd.box[side]) <= 4),
      )
      const [first] = others

      if (others.length < 2) continue

      const off = odd.box[side] - first.box[side]
      const isOff = Math.abs(off) >= LEAST_OFF && Math.abs(off) <= MOST_OFF
      const isShared = others.every(
        each => Math.abs(each.box[side] - first.box[side]) <= 0.5,
      )

      if (!isOff || !isShared) continue
      // In from both ends alike it is centred; a step back is for the eye.
      const { box: around } = odd.parent
      const isCentred =
        Math.abs(
          odd.box[side] + odd.box[ends] - around[side] - around[ends],
        ) <= 1

      if (isCentred || parseFloat(odd.css[before]) < 0) continue
      // Small print and icons are often set down a little beside others.
      const isAlike =
        isX ||
        others.every(
          each =>
            of(each.element, 'localName') === of(odd.element, 'localName') &&
            each.css.fontSize === odd.css.fontSize,
        )
      const its = pieceAt(odd, side)

      if (!its || !isAlike || wordsOf(odd.element) === '') continue

      const far = Math.round(Math.abs(off) * 10) / 10
      const named = `${quoted(its)} is ${far} px`

      tell(
        'uneven',
        its,
        isX
          ? `${named} to the ${off > 0 ? 'right' : 'left'} of the others in its column.`
          : `${named} ${off > 0 ? 'lower' : 'higher'} than the others in its row.`,
      )
    }
  }

  /** Out of the flow, or moved from its place in it. */
  const isAway = css =>
    /absolute|fixed/.test(css.position) ||
    css.float !== 'none' ||
    ['transform', 'translate', 'rotate', 'scale'].some(
      name => css[name] !== 'none',
    )

  for (const [around, all] of inside) {
    const { css, element, isTurned } = around
    const { display, flexDirection } = css

    if (isTurned || css.direction === 'rtl' || isBare(element)) continue

    const lying = all.filter(
      each =>
        !isAway(each.css) &&
        each.box.right - each.box.left > 0 &&
        each.box.bottom - each.box.top > 0,
    )
    const inLine = (own, whole) =>
      lying.filter(each =>
        isAtStart(/^auto$/.test(each.css[own]) ? css[whole] : each.css[own]),
      )

    if (/^(?:block|flow-root|list-item|table-cell|inline-block)$/.test(display)) {
      // One line of words among them would be no part of a column.
      if (lying.every(each => !/^inline/.test(each.css.display))) {
        lookAlong(lying, 'left', true)
      }
    } else if (/flex/.test(display) && /^column$/.test(flexDirection)) {
      lookAlong(inLine('alignSelf', 'alignItems'), 'left', css.flexWrap === 'nowrap')
    } else if (/flex/.test(display) && /^row/.test(flexDirection)) {
      lookAlong(inLine('alignSelf', 'alignItems'), 'top', css.flexWrap === 'nowrap')
    } else if (/grid/.test(display)) {
      lookAlong(inLine('justifySelf', 'justifyItems'), 'left', false)
      lookAlong(inLine('alignSelf', 'alignItems'), 'top', false)
    }
  }

  return told
}
