// In the page, each sent there as text: each must stand alone.

/**
 * A form gives its fields' names, and a document those of its forms and
 * pictures, precedence over its own properties: with a field named `style` its
 * style is that field. Ends that for the names that would get in the way.
 */
export function unname() {
  const every = selector =>
    Document.prototype.querySelectorAll.call(document, selector)
  const { getAttribute, removeAttribute, setAttribute } = Element.prototype

  for (const field of every(
    'button, fieldset, input, object, output, select, textarea',
  )) {
    // Out of its form a radio would leave its group for another; out of any
    // group it stays as it is.
    if (getAttribute.call(field, 'type')?.toLowerCase() === 'radio') {
      removeAttribute.call(field, 'name')
    }
    setAttribute.call(field, 'form', 'factory-none')
  }
  for (const named of every('img, form, iframe, object, embed')) {
    for (const attribute of ['name', 'id']) {
      const name = getAttribute.call(named, attribute) ?? ''

      if (name in Document.prototype || name in HTMLFormElement.prototype) {
        removeAttribute.call(named, attribute)
      }
    }
  }
}

/** Shows the asked state alone, as it looks at rest. */
export function prepare(state) {
  const sections = [...document.querySelectorAll('section[data-state]')]
  const asked = sections.find(each => each.dataset.state === state)

  if (!asked) return { isMissing: true }

  const set = (element, property, value) =>
    element.style.setProperty(property, value, 'important')

  for (const each of sections) {
    if (each !== asked && !each.contains(asked)) set(each, 'display', 'none')
  }
  if (getComputedStyle(asked).display === 'none') set(asked, 'display', 'block')

  for (const animation of document.getAnimations()) {
    try {
      animation.finish()
    } catch {
      // One without an end is shown as if it had never begun.
      animation.cancel()
    }
  }

  /** Takes away what is in an element but not shown, save for `kept`. */
  const empty = (element, kept) => {
    for (const child of [...element.childNodes]) {
      if (child === kept) continue
      if (child.nodeType === 1) set(child, 'display', 'none')
      else child.remove()
    }
  }

  for (const element of document.querySelectorAll('details:not([open])')) {
    empty(element, element.querySelector(':scope > summary'))
  }

  // The picture is the whole page and not what a window shows of it, so a bar
  // stuck to the window's edge goes where it belongs in the page.
  for (const element of document.querySelectorAll('body, body *')) {
    const css = getComputedStyle(element)

    if (css.contentVisibility === 'hidden') empty(element)
    if (css.contentVisibility === 'auto') {
      set(element, 'content-visibility', 'visible')
    }
    if (css.position !== 'sticky') continue

    // A rail as tall as the window goes along with the page to its end.
    const around = element.parentElement
    const isRail =
      css.top !== 'auto' &&
      element.offsetHeight + parseFloat(css.top) * 2 >= innerHeight - 2 &&
      element.offsetHeight < around.clientHeight

    set(element, 'position', 'relative')
    set(element, 'inset', 'auto')
    set(element, 'isolation', 'isolate')
    if (isRail) {
      const edge = getComputedStyle(around)
      const room =
        around.clientHeight -
        parseFloat(edge.paddingTop) -
        parseFloat(edge.paddingBottom)

      set(element, 'box-sizing', 'border-box')
      set(element, 'height', `${room}px`)
      set(element, 'max-height', 'none')
    }
  }

  return { isMissing: false }
}

/** The page's full height. */
export const heightOf = () =>
  Math.max(document.documentElement.scrollHeight, innerHeight)

/** Takes what is fixed to the window's foot to the foot of the page. */
export function stretch() {
  const height = Math.max(document.documentElement.scrollHeight, innerHeight)
  const more = height - innerHeight

  if (more <= 0) return

  for (const element of document.querySelectorAll('body *')) {
    const css = getComputedStyle(element)
    const set = (property, value) =>
      element.style.setProperty(property, value, 'important')

    if (css.position !== 'fixed' || css.display === 'none') continue

    const { top, bottom, width } = element.getBoundingClientRect()
    const isTall = top <= 2 && bottom >= innerHeight - 2

    if (isTall) {
      const isDialog =
        width > innerWidth * 0.9 && element.childElementCount > 0

      set('box-sizing', 'border-box')
      set('height', `${bottom - top + more}px`)
      set('max-height', 'none')
      set('bottom', 'auto')
      // What is laid out in it stays in the window, and its colour goes on.
      if (isDialog) set('border-bottom', `${more}px solid transparent`)
    } else if (
      (top + bottom) / 2 > innerHeight / 2 &&
      bottom >= innerHeight - 120
    ) {
      set('height', css.height)
      set('top', `${parseFloat(css.top) + more}px`)
      set('bottom', 'auto')
    }
  }
}
