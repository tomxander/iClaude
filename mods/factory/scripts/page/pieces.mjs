/**
 * In the page, before the asked state is shown: remembers what the file itself
 * hides on the spot, for that is all the person can show again. Showing a
 * state hides more in the same way.
 */
export function hiddenByHand() {
  const { all, of } = factory

  factory.byHand = new Map()
  for (const element of all('body [style]')) {
    const style = of(element, 'style')

    if (style.getPropertyValue('display') !== 'none') continue

    const weight = style.getPropertyPriority('display')

    // With what it would be laid out as, which tells a row from a text.
    style.removeProperty('display')
    factory.byHand.set(element, getComputedStyle(element).display)
    style.setProperty('display', 'none', weight)
  }
}

/**
 * In the page: the parts of the shown state that a person can pick, as `Piece`
 * of types/index.d.ts, in the order of the file. Goes by the `factory` of
 * reading.mjs, and leaves there what faults.mjs measures. To be called before
 * what alters the page to read it. `mark` is the attribute that says where an
 * element is in the file.
 */
export function pieces(state, mark) {
  const { all, alphaOf, attribute, boxOf, byHand, byId, inPage, of, set } = factory
  const MOST = 400
  const LONGEST = 40
  const NOTHING = /^(?:script|style|link|meta|title|template|br|wbr|source|track|param|area|col|colgroup|option|optgroup|datalist)$/
  const DRAWN = /^(?:svg|img|video|canvas|iframe|object|embed|audio)$/
  const FIELD = /^(?:input|select|textarea|progress|meter)$/
  const LONE_BUTTON = /^(?:submit|button|reset|image)$/
  const HEADINGS = 'h1, h2, h3, h4, h5, h6, [role=heading]'
  // What a heading in one of these is the heading of.
  const APART = /^(?:li|article|section|aside|form|nav|figure|dialog|td)$/
  const THING =
    /^(?:header|footer|nav|main|aside|section|form|article|ul|ol|li|dl|table|tr|figure|fieldset|dialog|details)$/
  const THING_ROLE =
    /^(?:banner|contentinfo|navigation|main|complementary|region|form|search|article|list|listitem|table|row|group|toolbar|tablist|dialog|alertdialog|alert|status)$/

  const styles = new Map()
  const cssOf = element => {
    if (!styles.has(element)) styles.set(element, getComputedStyle(element))

    return styles.get(element)
  }
  const nameOf = element => of(element, 'localName')
  const roleOf = element => attribute(element, 'role')?.trim().toLowerCase() ?? ''
  const nodesIn = element => [...of(element, 'childNodes')]
  const kindOfNode = node => of(node, 'nodeType')
  const isShown = element => cssOf(element).display !== 'none'
  const shownIn = element =>
    nodesIn(element).filter(
      node =>
        kindOfNode(node) === 1 && !NOTHING.test(nameOf(node)) && isShown(node),
    )
  const hasBareWords = element =>
    nodesIn(element).some(node => kindOfNode(node) === 3 && node.data.trim())
  const tidy = text => text.replace(/\s+/g, ' ').trim()

  const read = new Map()
  /** The words in an element as a person reads them, blocks set apart. */
  const readIn = element => {
    if (read.has(element)) return read.get(element)

    let text = ''

    for (const node of nodesIn(element)) {
      const kind = kindOfNode(node)

      if (kind === 3) text += node.data
      if (kind !== 1) continue

      const name = nameOf(node)

      if (name === 'br') text += ' '
      if (NOTHING.test(name) || DRAWN.test(name) || FIELD.test(name)) continue
      if (!isShown(node)) continue
      text +=
        cssOf(node).display === 'inline' ? readIn(node) : ` ${readIn(node)} `
    }
    read.set(element, text)

    return text
  }
  const wordsOf = element => tidy(readIn(element))
  /** Some forty characters of it, cut between two words. */
  const cut = text => {
    const chars = Array.from(text)

    if (chars.length <= LONGEST) return text

    const start = chars.slice(0, LONGEST).join('')
    const space = start.lastIndexOf(' ')

    return `${(space > LONGEST / 2 ? start.slice(0, space) : start).replace(/[\s,;:.–—-]+$/, '')}…`
  }

  const canvas = inPage('createElement')('canvas').getContext('2d', {
    willReadFrequently: true,
  })
  /** A computed colour as `Paint` has it, or undefined for one not seen. */
  const colourOf = css => {
    const alpha = Math.round(alphaOf(css) * 1000) / 1000

    if (alpha === 0) return undefined
    if (/^rgb\(\d+, \d+, \d+\)$/.test(css)) return css

    let rgb = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)/.exec(css)?.slice(1).map(Number)

    if (!rgb) {
      canvas.fillStyle = '#000'
      canvas.fillStyle = css.replace(/\s*\/\s*[^()/]*\)$/, ')')
      canvas.fillRect(0, 0, 1, 1)
      rgb = [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3)
    }

    const [r, g, b] = rgb.map(Math.round)

    return alpha === 1
      ? `rgb(${r}, ${g}, ${b})`
      : `rgba(${r}, ${g}, ${b}, ${alpha})`
  }

  const hasBorder = css =>
    ['Top', 'Right', 'Bottom', 'Left'].some(
      side =>
        parseFloat(css[`border${side}Width`]) > 0 &&
        css[`border${side}Style`] !== 'none' &&
        alphaOf(css[`border${side}Color`]) > 0,
    )
  /** Whether it is seen by itself: a ground, a border or a shadow. */
  const isBox = css =>
    alphaOf(css.backgroundColor) > 0 ||
    css.backgroundImage !== 'none' ||
    hasBorder(css) ||
    css.boxShadow.replace(/rgba\([^)]*, 0\)/g, '').includes('(')

  /** Whether a label is all that shows of a box to tick or a file to choose. */
  const isStandIn = label =>
    all('input', label).some(
      input =>
        /^(?:checkbox|radio|file)$/.test(input.type) &&
        (!isShown(input) || cssOf(input).opacity === '0'),
    )

  /** What it is by its tag or role; undefined for texts and mere boxes. */
  const plainKind = element => {
    const name = nameOf(element)
    const role = roleOf(element)

    if (DRAWN.test(name) || role === 'img') return 'Picture'
    if (name === 'input' && LONE_BUTTON.test(element.type)) return 'Button'
    if (
      FIELD.test(name) ||
      /^(?:textbox|searchbox|combobox|checkbox|radio|switch|slider|spinbutton)$/.test(role)
    ) {
      return 'Field'
    }
    if (
      name === 'button' ||
      name === 'summary' ||
      (name === 'label' && isStandIn(element)) ||
      /^(?:button|tab|menuitem)$/.test(role)
    ) {
      return 'Button'
    }
    if (name === 'a' || role === 'link') return 'Link'
    if (/^h[1-6]$/.test(name) || role === 'heading') return 'Heading'

    return undefined
  }
  /** How it is laid out, or would be were it not hidden by hand. */
  const displayOf = element => byHand.get(element) ?? cssOf(element).display
  const isLaidOut = element => /flex|grid/.test(displayOf(element))
  /** Whether it is but a part of the text it stands in. */
  const isFragment = element => {
    if (plainKind(element)) return false

    const css = cssOf(element)

    return /^(?:inline|contents)/.test(css.display) && !isBox(css)
  }
  const isText = element =>
    hasBareWords(element) ||
    (!isLaidOut(element) &&
      shownIn(element).every(isFragment) &&
      wordsOf(element) !== '')
  /** How many things are laid out in it, one beside another. */
  const countIn = element =>
    shownIn(element).filter(
      each => !/absolute|fixed/.test(cssOf(each).position),
    ).length + (hasBareWords(element) ? 1 : 0)
  const isSameBox = (a, b) =>
    ['left', 'top', 'right', 'bottom'].every(
      side => Math.abs(a[side] - b[side]) <= 0.5,
    )
  const isGroup = (element, box) => {
    const css = cssOf(element)

    if (isBox(css)) return true

    const inside = shownIn(element)

    return (
      (THING.test(nameOf(element)) ||
        THING_ROLE.test(roleOf(element)) ||
        (isLaidOut(element) && countIn(element) > 1)) &&
      !(inside.length === 1 && isSameBox(placeOf(boxOf(inside[0])), box))
    )
  }

  const labelOf = element => {
    const by = attribute(element, 'aria-labelledby')?.trim().split(/\s+/) ?? []
    const its = by.map(byId).filter(Boolean).map(wordsOf).join(' ')

    return tidy(its || (attribute(element, 'aria-label') ?? ''))
  }
  const headingIn = element => {
    const own = all(HEADINGS, element).find(heading => {
      if (!isShown(heading) || wordsOf(heading) === '') return false

      let each = of(heading, 'parentElement')

      while (each && each !== element) {
        const { display } = cssOf(each)
        const isApart = APART.test(nameOf(each)) && display !== 'contents'

        if (display === 'none' || isApart) return false
        each = of(each, 'parentElement')
      }

      return true
    })

    return own ? wordsOf(own) : ''
  }
  const plainWord = element => {
    const css = cssOf(element)
    const is = `${roleOf(element) || nameOf(element)}`

    if (/^(?:header|banner)$/.test(is)) return 'Header'
    if (/^(?:footer|contentinfo)$/.test(is)) return 'Footer'
    if (/^(?:nav|navigation)$/.test(is)) return 'Navigation'
    if (/^(?:ul|ol|dl|list|table)$/.test(is)) return 'List'
    if (/^(?:li|tr|listitem|row)$/.test(is)) return 'Row'
    if (/^(?:form|search)$/.test(is)) return 'Form'
    if (is === 'article') return 'Card'
    if (isBox(css) && countIn(element) > 0 && !/^t[dh]$/.test(is)) return 'Card'

    return /flex/.test(displayOf(element)) && /^row/.test(css.flexDirection)
      ? 'Row'
      : 'Group'
  }
  /** Its name, and whether that says no more than what kind of thing it is. */
  const calledOf = (element, kind) => {
    const label = labelOf(element)
    let name = ''

    if (kind === 'Group') name = headingIn(element) || label
    else if (kind === 'Field') {
      name =
        label ||
        [...(of(element, 'labels') ?? [])].map(wordsOf).find(Boolean) ||
        attribute(element, 'placeholder') ||
        attribute(element, 'title')
    } else if (kind === 'Picture') {
      const title = nodesIn(element).find(
        node => kindOfNode(node) === 1 && nameOf(node) === 'title',
      )

      name =
        label ||
        attribute(element, 'alt') ||
        (title && of(title, 'textContent')) ||
        attribute(element, 'title')
    } else {
      const isInput = nameOf(element) === 'input'

      name =
        label ||
        (isInput
          ? element.value || attribute(element, 'alt')
          : wordsOf(element) ||
            // A button with but a picture in it is called as that is.
            all('img[alt], [aria-label]', element)
              .map(each => labelOf(each) || attribute(each, 'alt'))
              .find(Boolean)) ||
        attribute(element, 'title')
    }
    name = cut(tidy(name ?? ''))

    // One of signs nobody sees, or of an icon font's, is none.
    return /[^\s\p{C}]/u.test(name)
      ? { name }
      : { name: kind === 'Group' ? plainWord(element) : kind, isPlain: true }
  }

  const px = value => Math.round((parseFloat(value) || 0) * 100) / 100
  const toOf = element =>
    /^\s*(?:\.\/)?([a-z][a-z0-9-]*)\.html(?:#.*)?\s*$/.exec(
      attribute(element, 'href') ?? '',
    )?.[1]

  const leadings = new Map()
  /** How high a line is; `normal` is measured, for no style says it. */
  const leadingOf = css => {
    if (css.lineHeight !== 'normal') return px(css.lineHeight)
    if (!leadings.has(css.font)) {
      const line = inPage('createElement')('div')

      set(line, 'all', 'initial')
      set(line, 'position', 'absolute')
      set(line, 'visibility', 'hidden')
      set(line, 'font', css.font)
      of(line, 'append')('x')
      of(inPage('body'), 'append')(line)
      leadings.set(css.font, px(boxOf(line).height))
      of(line, 'remove')()
    }

    return leadings.get(css.font)
  }
  /** Of a corner that is a share of its box, that of the width. */
  const cornersOf = (css, box) =>
    ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map(corner => {
      const radius = css[`border${corner}Radius`]

      return px(
        (parseFloat(radius) / (radius.includes('%') ? 100 : 1)) *
          (radius.includes('%') ? box.right - box.left : 1),
      )
    })

  function styleOf(element, kind, box, wording) {
    const css = cssOf(element)
    const isInline = css.display === 'inline'
    const sidesOf = property =>
      ['Top', 'Right', 'Bottom', 'Left'].map(side => px(css[property + side]))
    const padding = sidesOf('padding')
    const margin = sidesOf('margin')
    const corners = cornersOf(css, box)
    const isRow = /flex/.test(displayOf(element))
      ? /^row/.test(css.flexDirection)
      : css.gridTemplateColumns.split(' ').length > 1

    return {
      fill: colourOf(css.backgroundColor),
      ...(wording && {
        ink: colourOf(wording.color),
        size: px(wording.fontSize),
        weight: Number(wording.fontWeight),
        leading: leadingOf(wording),
      }),
      // Where its words lie in it, as far as `text-align` has a say in that.
      ...(wording &&
        !isInline &&
        !isLaidOut(element) && {
          align: /center/.test(css.textAlign)
            ? 'center'
            : /right/.test(css.textAlign) ||
                css.textAlign === (css.direction === 'rtl' ? 'start' : 'end')
              ? 'right'
              : 'left',
        }),
      ...(kind !== 'Picture' &&
        (!isInline || padding.some(Boolean)) && { padding }),
      ...((!isInline || kind === 'Picture' || margin.some(Boolean)) && { margin }),
      ...(isLaidOut(element) &&
        countIn(element) > 1 && { gap: px(isRow ? css.columnGap : css.rowGap) }),
      ...((corners.some(Boolean) ||
        isBox(css) ||
        /^(?:img|video|canvas|iframe)$/.test(nameOf(element))) && {
        radius: corners[0],
        corners,
      }),
    }
  }

  /* What of the page a thing shows in, side by side with why it ends there. */
  const OPEN = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity }
  const tighter = (view, box, whyX, whyY) => {
    const its = { ...view, why: { ...view.why } }
    const side = (name, isTighter, why) => {
      if (!why) return
      // What a scroller keeps out of view it can bring there.
      if (isTighter || why === 'scrolled') its.why[name] = why
      if (isTighter) its[name] = box[name]
    }

    side('left', box.left >= view.left, whyX)
    side('right', box.right <= view.right, whyX)
    side('top', box.top >= view.top, whyY)
    side('bottom', box.bottom <= view.bottom, whyY)

    return its
  }
  const whyOf = (overflow, isAsked) =>
    overflow === 'visible'
      ? undefined
      : /auto|scroll/.test(overflow)
        ? 'scrolled'
        : isAsked
          ? 'asked'
          : 'cut'
  /** The view of what is in an element whose own is `view`. */
  const viewIn = (element, css, box, view) => {
    if (css.overflowX === 'visible' && css.overflowY === 'visible') return view
    // These cut nothing off, whatever is asked of them.
    if (/^(?:inline|contents|table-row(?:-group)?)$/.test(css.display)) return view

    // A shade over the edge says that there is more, whoever lays it there.
    const isFaded = [
      css,
      ...['::before', '::after'].map(each => getComputedStyle(element, each)),
      ...shownIn(element)
        .map(cssOf)
        .filter(({ position }) => position === 'absolute'),
    ].some(
      each => each.maskImage !== 'none' || /gradient/.test(each.backgroundImage),
    )

    return tighter(
      view,
      {
        left: box.left + parseFloat(css.borderLeftWidth),
        top: box.top + parseFloat(css.borderTopWidth),
        right: box.right - parseFloat(css.borderRightWidth),
        bottom: box.bottom - parseFloat(css.borderBottomWidth),
      },
      whyOf(css.overflowX, isFaded || css.textOverflow !== 'clip'),
      whyOf(css.overflowY, isFaded || css.webkitLineClamp !== 'none'),
    )
  }
  const placeOf = box => ({
    left: box.left + scrollX,
    top: box.top + scrollY,
    right: box.right + scrollX,
    bottom: box.bottom + scrollY,
  })
  const page = {
    left: 0,
    top: 0,
    right: innerWidth,
    bottom: Math.max(inPage('documentElement').scrollHeight, innerHeight),
  }
  const meet = (a, b) => ({
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  })

  const root = inPage('documentElement')
  const isShut = [root, inPage('body')].some(each =>
    /hidden|clip/.test(cssOf(each).overflowX),
  )
  // Nobody can scroll to what is left of a page, or above it.
  const open = {
    ...OPEN,
    left: 0,
    top: 0,
    ...(isShut && { right: innerWidth }),
    why: { left: 'cut', top: 'cut', right: 'cut', bottom: 'cut' },
  }

  const found = []
  const taken = new Set()
  /** Every element with a place, by itself: what it lies among, for the faults. */
  const boxes = []

  /** How many runs of text there are in it, those of an icon too. */
  const runsIn = element =>
    nodesIn(element).reduce((sum, node) => {
      const kind = kindOfNode(node)

      return (
        sum +
        (kind === 1 ? runsIn(node) : kind === 3 && node.data.trim() ? 1 : 0)
      )
    }, 0)

  function add(element, kind, box, within, isHidden) {
    const at = Number(attribute(element, mark) ?? NaN)

    // Without it no file has it; and what the parser made two of is one.
    if (Number.isNaN(at) || taken.has(at) || found.length >= MOST) return undefined
    taken.add(at)

    const { name, isPlain } = calledOf(element, kind)
    const nodes = nodesIn(element)
    const isWordsAlone =
      kind !== 'Field' &&
      nodes.length > 0 &&
      nodes.every(node => kindOfNode(node) === 3)
    // Beside an icon there is still but one run of them to be changed.
    const isOneRun =
      (kind === 'Button' || kind === 'Link') && runsIn(element) === 1
    const words = isWordsAlone || isOneRun ? wordsOf(element) : ''
    const its = {
      element,
      isPlain,
      box,
      index: found.length,
      texts: [],
      piece: {
        at,
        tag: nameOf(element),
        kind,
        name,
        in: within?.index ?? -1,
        x: px(box.left),
        y: px(box.top),
        w: px(box.right - box.left),
        h: px(box.bottom - box.top),
        ...(isHidden && { isHidden }),
        ...(words && { words }),
        ...(kind === 'Link' && { to: toOf(element) }),
      },
    }

    found.push(its)

    return its
  }

  const shown = all('section[data-state]').find(
    each => each.dataset.state === state,
  )
  const isFrame = element => of(element, 'contains')(shown)

  /** What is hidden by hand is a piece without a place, to be shown again. */
  function addHidden(element, within) {
    const kind = plainKind(element) ?? (isText(element) ? 'Text' : 'Group')
    const box = { left: 0, top: 0, right: 0, bottom: 0 }
    const its = add(element, kind, box, within, true)

    if (!its) return within

    const isWorded =
      kind === 'Field' || (kind !== 'Group' && wordsOf(element) !== '')

    Object.assign(
      its.piece,
      styleOf(element, kind, box, isWorded && cssOf(element)),
    )

    return its
  }

  /**
   * `within` is the piece an element is in, `holder` the one whose words those
   * in it are, and `views` what is seen of things laid out in it, of those
   * placed in it, and of those fixed to the window.
   */
  function go(element, given) {
    const name = nameOf(element)

    if (NOTHING.test(name)) return

    const css = cssOf(element)

    if (css.display === 'none' || given.isHidden) {
      // Another state is no part of this one.
      if (attribute(element, 'data-state') !== null && name === 'section') return
      if (!isShown(element) && !byHand.has(element)) return

      const within = isShown(element)
        ? given.within
        : addHidden(element, given.within)

      if (plainKind(element) !== 'Picture') {
        goIn(element, { ...given, within, isHidden: true })
      }

      return
    }
    if (css.opacity === '0') return

    const box = placeOf(boxOf(element))
    const view =
      css.position === 'fixed'
        ? given.views.fixed
        : css.position === 'absolute'
          ? given.views.placed
          : given.views.flow
    const isBody = name === 'body'
    // What is moved along behind an edge, as slides are, is cut there on purpose.
    const isMoved = css.transform !== 'none' || css.translate !== 'none'
    const inner = isBody
      ? view
      : viewIn(element, css, box, isMoved ? { ...view, why: {} } : view)
    const isTurned =
      given.isTurned ||
      css.rotate !== 'none' ||
      css.scale !== 'none' ||
      !/^(?:none|matrix\(1, 0, 0, 1, [^,]*, [^,]*\))$/.test(css.transform)
    const isHome = css.transform !== 'none' || css.position !== 'static'
    const views = {
      flow: inner,
      placed: isHome ? inner : given.views.placed,
      fixed: css.transform !== 'none' ? inner : given.views.fixed,
    }
    const its = { element, css, box, view, isTurned, parent: given.parent }

    boxes.push(its)

    const more = { ...given, views, isTurned, parent: its }

    if (isFrame(element)) return goIn(element, more)

    const part = meet(meet(box, view), page)
    const [wide, high] = [part.right - part.left, part.bottom - part.top]
    // One pixel by one is how words are kept for those who listen alone.
    const isSeen =
      css.visibility === 'visible' &&
      wide > 0.5 &&
      high > 0.5 &&
      (wide > 1 || high > 1)
    const kind = isSeen ? kindFor(element, box, given.holder) : undefined
    const piece = kind && add(element, kind, part, given.within)

    its.found = piece
    if (piece) {
      more.within = piece
      more.holder = kind === 'Group' ? undefined : piece
    }
    if (plainKind(element) !== 'Picture' && !FIELD.test(name)) {
      goIn(element, more)
    }
    if (piece) {
      const [first] = piece.texts
      const wording =
        kind === 'Field' || name === 'input'
          ? css
          : first && (hasBareWords(element) ? css : first.css)

      Object.assign(piece.piece, styleOf(element, kind, box, wording))
    }
  }

  /** What kind of piece it is where it stands, or undefined for none. */
  function kindFor(element, box, holder) {
    const kind = plainKind(element)

    if (kind) return kind
    if (holder && isFragment(element)) return undefined
    if (isText(element)) {
      // The words of a button are the button's, whatever they are wrapped in.
      const isAllOfIt =
        holder &&
        !isBox(cssOf(element)) &&
        wordsOf(element) === wordsOf(holder.element)

      return isAllOfIt ? undefined : 'Text'
    }

    return isGroup(element, box) ? 'Group' : undefined
  }

  function goIn(element, given) {
    const css = cssOf(element)

    for (const node of nodesIn(element)) {
      const kind = kindOfNode(node)

      if (kind === 1) go(node, given)
      else if (
        kind === 3 &&
        !given.isHidden &&
        given.holder &&
        css.visibility === 'visible' &&
        node.data.trim()
      ) {
        given.holder.texts.push({
          node,
          css,
          view: given.views.flow,
          isTurned: given.isTurned,
          parent: given.parent,
        })
      }
    }
  }

  go(inPage('body'), {
    views: { flow: open, placed: open, fixed: open },
  })
  factory.laid = { found, boxes, isShut, cut, wordsOf }

  return found.map(({ piece }) => piece)
}
