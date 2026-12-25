// In the page, by the `factory` of reading.mjs.

/** Shows the asked state alone, as it looks at rest. */
export function prepare(state) {
  const { all, boxOf, inPage, of, set } = factory
  const sections = all('section[data-state]')
  const asked = sections.find(each => each.dataset.state === state)

  if (!asked) return { isMissing: true }

  for (const each of sections) {
    if (each !== asked && !each.contains(asked)) set(each, 'display', 'none')
  }
  if (getComputedStyle(asked).display === 'none') set(asked, 'display', 'block')

  for (const animation of inPage('getAnimations')()) {
    try {
      animation.finish()
    } catch {
      // One without an end is shown as if it had never begun.
      animation.cancel()
    }
  }

  /** Takes away what is in an element but not shown, save for `kept`. */
  const empty = (element, kept) => {
    for (const child of [...of(element, 'childNodes')]) {
      if (child === kept) continue
      if (child.nodeType === 1) set(child, 'display', 'none')
      else child.remove()
    }
  }

  for (const element of all('details:not([open])')) {
    empty(element, element.querySelector(':scope > summary'))
  }

  /**
   * Has a rail go on to the end of its place, and nothing give way to it.
   * Its box is left as the page sized it, or it would change in width too: a
   * height it is given is less its own padding and borders where those are
   * not part of it.
   */
  const lengthen = (rail, around, tall) => {
    const edge = getComputedStyle(around)
    const own = getComputedStyle(rail)
    const outside =
      own.boxSizing === 'border-box'
        ? 0
        : parseFloat(own.paddingTop) +
          parseFloat(own.paddingBottom) +
          parseFloat(own.borderTopWidth) +
          parseFloat(own.borderBottomWidth)
    const inner = height => `${Math.max(height - outside, 0)}px`

    set(rail, 'max-height', 'none')
    set(rail, 'min-height', inner(tall))

    if (/grid/.test(edge.display) || /flex row/.test(`${edge.display} ${edge.flexDirection}`)) {
      // Its row is its place: headers and footers have rows of their own.
      set(rail, 'height', 'auto')
      set(rail, 'align-self', 'stretch')

      return
    }

    const before = of(around, 'offsetHeight')
    const room =
      boxOf(around).bottom -
      parseFloat(edge.borderBottomWidth) -
      parseFloat(edge.paddingBottom) -
      boxOf(rail).top

    set(rail, 'height', inner(room))
    set(rail, 'height', inner(room - Math.max(of(around, 'offsetHeight') - before, 0)))
  }

  const feet = (factory.feet = [])

  // The picture is the whole page and not what a window shows of it, so a bar
  // stuck to the window's edge goes where it belongs in the page.
  for (const element of all('body, body *')) {
    const css = getComputedStyle(element)

    if (css.contentVisibility === 'hidden') empty(element)
    if (css.contentVisibility === 'auto') {
      set(element, 'content-visibility', 'visible')
    }
    if (css.position !== 'sticky') continue

    // A rail as tall as the window goes along with the page to its end.
    const around = of(element, 'parentElement')
    const tall = of(element, 'offsetHeight')
    const isRail =
      css.top !== 'auto' &&
      tall + parseFloat(css.top) * 2 >= innerHeight - 2 &&
      tall < of(around, 'clientHeight')

    // Only one that is held at the window's foot is there wherever one looks.
    if (css.bottom !== 'auto' && css.top === 'auto') feet.push(element)
    set(element, 'position', 'relative')
    set(element, 'inset', 'auto')
    set(element, 'isolation', 'isolate')
    if (isRail) lengthen(element, around, tall)
  }

  return { isMissing: false }
}

/** The page's full height. */
export const heightOf = () =>
  Math.max(factory.inPage('documentElement').scrollHeight, innerHeight)

/** Waits for the fonts of the page. */
export const loadFonts = () => factory.inPage('fonts').ready.then(() => true)

/** Takes what is fixed to the window's foot to the foot of the page. */
export function stretch() {
  const { all, boxOf, inPage, of } = factory
  const height = Math.max(inPage('documentElement').scrollHeight, innerHeight)
  const more = height - innerHeight

  if (more <= 0) return

  for (const element of all('body *')) {
    const css = getComputedStyle(element)
    const set = (property, value) => factory.set(element, property, value)

    if (css.position !== 'fixed' || css.display === 'none') continue

    const { top, bottom, width } = boxOf(element)
    const isTall = top <= 2 && bottom >= innerHeight - 2

    if (isTall) {
      const isDialog =
        width > innerWidth * 0.9 && of(element, 'childElementCount') > 0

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
      factory.feet.push(element)
      set('height', css.height)
      set('top', `${parseFloat(css.top) + more}px`)
      set('bottom', 'auto')
    }
  }
}

/**
 * How much at the page's end stands at the window's foot wherever one looks,
 * as a bar with the main button does; 0 without, or where all is seen at once.
 */
export function footOf() {
  const { boxOf, inPage } = factory
  // How far under its foot a page goes on by padding alone.
  const UNDER = 120
  const height = Math.max(inPage('documentElement').scrollHeight, innerHeight)

  if (height <= innerHeight) return 0

  const tops = factory.feet
    .map(boxOf)
    .filter(
      ({ top, bottom, width }) =>
        width > innerWidth / 2 &&
        bottom + scrollY >= height - UNDER &&
        height - top - scrollY <= innerHeight / 3,
    )
    .map(({ top }) => height - top - scrollY)

  return Math.round(Math.max(0, ...tops))
}
