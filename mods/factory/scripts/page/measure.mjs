// In the page, each sent there as text: each must stand alone.

/** What colour the browser and the page have where nothing is painted. */
export function ground() {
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

  return { plain, ground: isRootBare ? 'BODY' : 'HTML' }
}

/** In the page: what the asked colours, fonts and cut texts come to. */
export function measure({ colours, fonts, cuts, widths }) {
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
