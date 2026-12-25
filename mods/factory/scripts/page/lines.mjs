/**
 * In the page: what its record tells wrongly or not at all of its text and
 * pictures. The lines of a text set in columns, which the record gives as if
 * there were one, and the size of the pictures in backgrounds. Goes by the
 * `factory` of reading.mjs.
 */
export async function lines() {
  const { all, inPage, of } = factory
  const { told, mark } = factory.notes()
  const isInColumns = element => {
    for (let each = element; each; each = of(each, 'parentElement')) {
      const css = getComputedStyle(each)
      if (css.columnCount !== 'auto' || css.columnWidth !== 'auto') return true
    }
    return false
  }
  const range = inPage('createRange')()

  if (
    all('body *').some(element => {
      const css = getComputedStyle(element)
      return css.columnCount !== 'auto' || css.columnWidth !== 'auto'
    })
  ) {
    for (const element of all('body, body *')) {
      const texts = [...of(element, 'childNodes')].filter(node => node.nodeType === 3)

      if (!texts.some(node => node.data.trim()) || !isInColumns(element)) continue

      const places = texts.map(node => {
        range.selectNodeContents(node)
        return [...range.getClientRects()].map(
          ({ left, top, width, height }) => ({
            x: left + scrollX,
            y: top + scrollY,
            w: width,
            h: height,
          }),
        )
      })
      // A text that is laid out nowhere has no row in the record.
      mark(element).texts = places.filter(rects => rects.length > 0)
    }
  }

  const sizes = new Map()
  const sizeOf = address => {
    if (!sizes.has(address)) {
      const image = new Image()
      image.src = address
      sizes.set(
        address,
        image.decode().then(
          () => image.naturalWidth && [image.naturalWidth, image.naturalHeight],
          () => undefined,
        ),
      )
    }
    return sizes.get(address)
  }

  for (const element of all('html, body, body *')) {
    const layers = getComputedStyle(element).backgroundImage
    if (!layers.includes('url(')) continue

    const each = layers.match(/(?:[^,("]|"[^"]*"|\((?:[^()"]|"[^"]*"|\([^()]*\))*\))+/g) ?? []
    mark(element).pictures = await Promise.all(
      each.map(layer => {
        const address = /^\s*url\("(.*)"\)\s*$/s.exec(layer)?.[1]
        return address?.replace(/\\(["\\])/g, '$1')
      }).map(address => (address ? sizeOf(address) : null)),
    )
  }

  return told
}
