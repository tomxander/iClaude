/**
 * In the page: what its form controls show, which is no part of its own text.
 * Stands alone, for it is sent there as text.
 */
export function fields() {
  const MARK = 'data-factory-mark'
  const told = {}
  let marks = document.querySelectorAll(`[${MARK}]`).length
  const mark = element => {
    if (!element.hasAttribute(MARK)) element.setAttribute(MARK, ++marks)
    return (told[element.getAttribute(MARK)] ??= {})
  }

  /** The lines a field shows of a text, found by laying a copy of it out. */
  const linesIn = (element, css, text, isWrapped) => {
    const copy = document.createElement('div')
    // Not `clientWidth`, which leaves a field's padding out in Chrome.
    const width = [
      'paddingLeft',
      'paddingRight',
      'borderLeftWidth',
      'borderRightWidth',
    ].reduce((rest, edge) => rest - parseFloat(css[edge]), element.offsetWidth)
    const set = (name, value) =>
      copy.style.setProperty(name, value, 'important')

    set('all', 'initial')
    set('display', 'block')
    set('position', 'absolute')
    set('left', '0')
    set('top', '0')
    set('width', `${Math.max(width, 1)}px`)
    set('white-space', isWrapped ? 'pre-wrap' : 'pre')
    set('overflow-wrap', isWrapped ? 'break-word' : 'normal')
    for (const name of [
      'font',
      'line-height',
      'letter-spacing',
      'text-transform',
      'text-align',
      'direction',
    ]) {
      set(name, css.getPropertyValue(name))
    }
    copy.textContent = text.slice(0, 2000)
    document.documentElement.append(copy)

    const home = copy.getBoundingClientRect()
    const node = copy.firstChild
    const lines = []
    const range = document.createRange()

    for (let at = 0; node && at < node.length; at++) {
      range.setStart(node, at)
      range.setEnd(node, at + 1)
      const box = range.getClientRects()[0]
      if (!box) continue
      const last = lines.at(-1)
      const x = box.left - home.left

      if (last && Math.abs(last.y - (box.top - home.top)) < 2) {
        last.s += node.data[at]
        last.w = Math.max(last.w, x + box.width - last.x)
      } else {
        lines.push({
          s: node.data[at],
          x,
          y: box.top - home.top,
          w: box.width,
          h: box.height,
        })
      }
    }
    const { height } = home
    copy.remove()

    const cased =
      css.textTransform === 'uppercase'
        ? s => s.toUpperCase()
        : css.textTransform === 'lowercase'
          ? s => s.toLowerCase()
          : s => s

    return {
      height,
      lines: lines.map(line => ({
        ...line,
        s: cased(line.s.replace(/\n/g, '')),
      })),
    }
  }

  for (const element of document.body.querySelectorAll('*')) {
    const name = element.localName

    if (name === 'input' || name === 'textarea' || name === 'select') {
      const css = getComputedStyle(element)
      const type = name === 'input' ? element.type : name
      const field = { type }

      if (type === 'checkbox' || type === 'radio') field.isOn = element.checked
      else if (type === 'range') {
        const [low, high] = [
          Number(element.min || 0),
          Number(element.max || 100),
        ]
        field.part =
          high > low ? (Number(element.value) - low) / (high - low) : 0
      } else if (type === 'color') field.colour = element.value
      else {
        const isEmpty = element.value === '' && name !== 'select'
        const lone = {
          submit: 'Submit',
          reset: 'Reset',
          file: 'Choose File  No file chosen',
        }[type]
        const text =
          name === 'select'
            ? (element.selectedOptions[0]?.label ?? '')
            : type === 'password'
              ? '\u2022'.repeat(element.value.length)
              : (type === 'file' ? lone : element.value) ||
                element.placeholder ||
                lone ||
                ''
        const pale =
          isEmpty && element.placeholder
            ? getComputedStyle(element, '::placeholder')
            : css
        if (text !== '') {
          Object.assign(
            field,
            linesIn(element, css, text, name === 'textarea'),
            {
              color: pale.color,
              opacity: pale === css ? 1 : Number(pale.opacity),
            },
          )
        }
      }
      mark(element).field = field
    } else if (name === 'progress' || name === 'meter') {
      const low = element.min ?? 0
      mark(element).field = {
        type: name,
        part:
          element.position === -1
            ? 0
            : (element.value - low) / (element.max - low || 1),
      }
    }
  }

  return told
}
