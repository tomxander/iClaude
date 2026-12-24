/**
 * In the page: takes every transform off, for all to be upright and measured
 * so, and tells what each was. Goes by the `factory` of reading.mjs.
 */
export function turns() {
  const { all, boxOf, of, set } = factory
  const { told, mark } = factory.notes()

  const turned = []

  for (const element of all('body *')) {
    if (of(element, 'ownerSVGElement')) continue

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
      const [wide = 0, tall = 0] = ['offsetWidth', 'offsetHeight'].map(name =>
        of(element, name),
      )
      matrix.translateSelf(px(x, wide) || 0, px(y, tall) || 0)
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
    for (const name of ['transition', 'rotate', 'scale', 'translate']) {
      set(element, name, 'none')
    }
    // Still a transform, for what is placed within it to stay there.
    set(element, 'transform', 'translate(0)')
  }

  for (const { element, matrix, ox, oy } of turned) {
    const { left, top } = boxOf(element)
    const [x, y] = [left + scrollX + ox, top + scrollY + oy]
    const { a, b, c, d, e, f } = new DOMMatrix()
      .translateSelf(x, y)
      .multiplySelf(matrix)
      .translateSelf(-x, -y)
    mark(element).turn = [a, b, c, d, e, f]
  }

  return told
}
