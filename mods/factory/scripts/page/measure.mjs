// In the page, by the `factory` of reading.mjs.

/** What colour the browser and the page have where nothing is painted. */
export function ground() {
  const { alphaOf, inPage, of } = factory
  const root = inPage('documentElement')
  const { backgroundColor, backgroundImage } = getComputedStyle(root)
  const isRootBare = backgroundImage === 'none' && alphaOf(backgroundColor) === 0
  const probe = inPage('createElement')('i')
  probe.style.setProperty('background-color', 'Canvas', 'important')
  of(root, 'append')(probe)
  const plain = getComputedStyle(probe).backgroundColor
  probe.remove()

  return { plain, ground: isRootBare ? 'BODY' : 'HTML' }
}

/** In the page: whether any of the properties takes the value. */
export function takes({ value, properties }) {
  return properties.some(property => CSS.supports(property, value))
}

/** In the page: the same of each of a list. */
export function takesEach(asked) {
  return asked.map(({ value, properties }) =>
    properties.some(property => CSS.supports(property, value)),
  )
}

/** In the page: what the asked colours, fonts and cut texts come to. */
export function measure({ colours, fonts, cuts, widths }) {
  const canvas = factory.inPage('createElement')('canvas').getContext('2d', {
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
      // The most of it that fits, by halves: a text may be very long.
      let [fits, over] = [0, chars.length + 1]
      while (over - fits > 1) {
        const middle = Math.floor((fits + over) / 2)
        const part = `${chars.slice(0, middle).join('')}\u2026`
        if (width(font, spacing, part) > room) over = middle
        else fits = middle
      }
      const text = `${chars.slice(0, fits).join('').trimEnd()}\u2026`
      return { s: text, w: width(font, spacing, text) }
    }),
    widths: widths.map(key => {
      const { font, spacing, s } = JSON.parse(key)
      return width(font, spacing, s)
    }),
  }
}
