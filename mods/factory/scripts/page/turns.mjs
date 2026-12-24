/**
 * In the page: takes every transform off, those of `::before` and `::after`
 * too, for all to be upright and measured so, and tells what each was. Goes by
 * the `factory` of reading.mjs.
 */
export function turns() {
  const { all, boxOf, inPage, of, set } = factory
  const { told, mark } = factory.notes()
  const NAMES = ['transform', 'rotate', 'scale', 'translate']
  const LEVEL = 'matrix(1, 0, 0, 1, 0, 0)'

  /** The transform of something as one matrix, or undefined without any. */
  const matrixOf = css => {
    if (NAMES.every(name => css[name] === 'none')) return undefined
    // What is in line with words is not turned, save for pictures and the like,
    // which have a width.
    if (css.display === 'inline' && css.width === 'auto') return undefined

    const matrix = new DOMMatrix()

    if (css.translate !== 'none') {
      const [x = '0', y = '0'] = css.translate.split(' ')
      const whole = (name, sides) => {
        const inner = parseFloat(css[name]) || 0
        if (css.boxSizing === 'border-box') return inner

        return sides.reduce(
          (sum, side) =>
            sum +
            (parseFloat(css[`padding${side}`]) || 0) +
            (parseFloat(css[`border${side}Width`]) || 0),
          inner,
        )
      }
      const px = (value, name, sides) =>
        value.endsWith('%')
          ? (parseFloat(value) / 100) * whole(name, sides)
          : parseFloat(value)

      matrix.translateSelf(
        px(x, 'width', ['Left', 'Right']) || 0,
        px(y, 'height', ['Top', 'Bottom']) || 0,
      )
    }
    if (css.rotate !== 'none') matrix.rotateSelf(parseFloat(css.rotate) || 0)
    if (css.scale !== 'none') {
      const [x, y = x] = css.scale.split(' ').map(Number)
      matrix.scaleSelf(x, y)
    }
    if (css.transform !== 'none')
      matrix.multiplySelf(new DOMMatrix(css.transform))

    return matrix
  }

  const turned = []

  for (const element of all('body, body *')) {
    if (of(element, 'ownerSVGElement')) continue

    for (const pseudo of [undefined, '::before', '::after']) {
      const css = getComputedStyle(element, pseudo)
      if (pseudo && (css.content === 'none' || css.content === 'normal')) continue
      const matrix = css.display === 'none' ? undefined : matrixOf(css)
      if (!matrix) continue

      const [ox, oy] = css.transformOrigin.split(' ').map(parseFloat)
      // Seen at an angle a box is no more what one flat matrix makes of it.
      const around = pseudo ? element : of(element, 'parentElement')
      const isDeep =
        !matrix.is2D &&
        (matrix.m14 !== 0 ||
          matrix.m24 !== 0 ||
          matrix.m44 !== 1 ||
          (around && getComputedStyle(around).perspective !== 'none'))

      turned.push({ element, pseudo, css, matrix, ox, oy, isDeep })
    }
  }

  const rules = []

  for (const { element, pseudo } of turned) {
    const styles = [
      ...['transition', 'animation', 'rotate', 'scale', 'translate'].map(name => [
        name,
        'none',
      ]),
      // Still a transform, for what is placed within it to stay there.
      ['transform', 'translate(0)'],
    ]

    if (pseudo) {
      mark(element)
      const its = of(element, 'getAttribute')(factory.MARK)
      const all = styles.map(([name, value]) => `${name}: ${value} !important`)
      // The ids are there for the weight that they give, over any of the page's.
      rules.push(
        `[${factory.MARK}="${its}"]:not(#a#a#a#a)${pseudo} { ${all.join('; ')} }`,
      )
    } else {
      for (const [name, value] of styles) set(element, name, value)
    }
  }
  if (rules.length > 0) {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(rules.join('\n'))
    inPage('adoptedStyleSheets').push(sheet)
  }

  for (const { element, pseudo, css, matrix, ox, oy, isDeep } of turned) {
    const note = pseudo ? (mark(element)[pseudo] = {}) : mark(element)

    // The page holds on to it, so what Chrome tells of it is of it turned.
    const isUpright =
      css.transform === LEVEL &&
      NAMES.slice(1).every(name => css[name] === 'none')
    if (isDeep || !isUpright) note.isRough = true
    if (!isUpright) continue

    const { a, b, c, d, e, f } = matrix

    if (pseudo) {
      // Where it is the page can't tell; Chrome's record of the layout does.
      Object.assign(note, { matrix: [a, b, c, d, e, f], from: [ox, oy] })
      continue
    }

    const { left, top } = boxOf(element)
    const [x, y] = [left + scrollX + ox, top + scrollY + oy]
    const its = new DOMMatrix()
      .translateSelf(x, y)
      .multiplySelf(new DOMMatrix([a, b, c, d, e, f]))
      .translateSelf(-x, -y)
    note.turn = [its.a, its.b, its.c, its.d, its.e, its.f]
  }

  return told
}
