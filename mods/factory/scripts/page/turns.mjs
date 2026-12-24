/**
 * In the page: takes every transform off, for all to be upright and measured
 * so, and tells what each was. Stands alone, for it is sent there as text.
 */
export function turns() {
  const MARK = 'data-factory-mark'
  const told = {}
  let marks = document.querySelectorAll(`[${MARK}]`).length
  const mark = element => {
    if (!element.hasAttribute(MARK)) element.setAttribute(MARK, ++marks)
    return (told[element.getAttribute(MARK)] ??= {})
  }

  const turned = []

  for (const element of document.body.querySelectorAll('*')) {
    if (element.ownerSVGElement) continue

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

  return told
}
