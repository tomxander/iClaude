// The screens on the canvas, and the field under them.

/** From edge to edge, evenly apart, at one height, and large enough to read. */
export function screens(tools) {
  const { say, all, at, near, middle, list, spread } = tools
  const { name, columns, cell, app, perRow, screenOf, rows, left, right } = tools
  const { isAll, isVariants, ask } = tools

  function firstRow(boards, its) {
    const from = its[0].left
    const to = its.at(-1).right
    const field = at(ask)

    if (from < left - 1.5) say('group over the edge', from - left)
    if (!near(from, left, 0.6)) say('first screen off the toolbar line', from - left)
    if (isVariants && boards.length > 1 && !near(to, right, 0.6)) {
      say('variants short of the right line', to - right)
    }

    if (isAll) {
      const isFull = boards.length >= perRow

      if (
        !near(from, left, 0.6) ||
        !near(field.left, left, 0.6) ||
        !near(field.right, right, 0.6) ||
        (isFull && !near(to, right, 0.6))
      ) {
        say(
          'all from line to line',
          list([from - left, to - right, field.left - left, field.right - right]),
        )
      }
    } else if (!near(field.left, from, 0.6) || !near(field.right, to, 0.6)) {
      say('ask edges', list([field.left - from, field.right - to]))
    }

    const isFitted = !/^(all|variants|laptop|lapzoom|zoom|larger|smaller)/.test(name)
    const forOneMore = (boards.length + 1) * its[0].width + boards.length * 20

    if (
      isFitted &&
      app.fillsTheCanvas &&
      boards.length < 3 &&
      right - left >= forOneMore
    ) {
      say('room for one more', right - left - forOneMore)
    }
  }

  function sizes(widths) {
    const least = Math.min(...widths)
    const most = Math.max(...widths)

    if (most - least > 1) say('screen sizes', list(widths))
    if (isAll) {
      const readable = columns >= 128 && cell >= 8 ? 150 : 104

      if (least < readable || most > 153) say('small screens', list(widths))
    } else if (!/lap/.test(name) && least < (columns < 128 ? 160 : 185)) {
      say('screen small', least)
    }
  }

  function names(board) {
    const words = all('.t', board)[0]
    const screen = screenOf(board)
    const over = screen.top - middle(words)

    if (!near(at(words).left, screen.left, 1.6)) {
      say('name vs screen', at(words).left - screen.left)
    }
    if (!near(over, 22, 1.6)) say('name height', over)
  }

  for (const { boards } of rows) {
    const its = boards.map(screenOf)

    if (boards === rows[0].boards) firstRow(boards, its)
    else if (!near(its[0].left, screenOf(rows[0].boards[0]).left)) {
      say('second row edge')
    }

    if (its.at(-1).right > right + 1.5) {
      say('screen cut', its.at(-1).right - right)
    }

    const gaps = its.slice(1).map((each, i) => each.left - its[i].right)
    const most = isVariants ? 161 : 17

    if (gaps.length > 0 && spread(gaps) > 1.5) say('gaps', list(gaps))
    if (!isAll && gaps.some(gap => gap > most)) {
      say('screens far apart', list(gaps))
    }
    if (gaps.some(gap => gap < 15)) say('screens too close', list(gaps))

    sizes(its.map(each => each.width))
    boards.forEach(names)
  }
}

/** The field for asking is under the screens, one height with its button. */
export function asking(tools) {
  const { say, all, at, near, label, by, list } = tools
  const { root, canvas, ask, field, boards, screenOf } = tools

  if (
    boards.length > 0 &&
    Math.max(...boards.map(each => at(each).bottom)) > at(ask).top &&
    at(ask).bottom > at(boards[0]).top
  ) {
    say('field over screens')
  }

  for (const use of all('[data-k^="use-"]', canvas)) {
    const screen = screenOf(use.closest('[data-k^="board-"]'))
    const off = at(use).right - screen.right

    if (!near(off, 0, 1.5)) say('use edge', off)
  }

  const button = by('ask-now')?.firstElementChild
  const fillOf = element => {
    for (let each = element; each; each = each.parentElement) {
      const { backgroundColor } = getComputedStyle(each)

      if (backgroundColor !== 'rgba(0, 0, 0, 0)') return backgroundColor
    }
  }

  if (
    field &&
    button &&
    (!near(at(field).height, at(button).height, 0.6) ||
      !near(at(field).top, at(button).top, 0.6))
  ) {
    say('ask heights', list([at(field).height, at(button).height]))
  }
  for (const each of [field, button].filter(Boolean)) {
    if (fillOf(each) !== getComputedStyle(root).backgroundColor) {
      say('ask not on the panels fill', label(each))
    }
  }
}

/** What is drawn on and round the screens: the zoom, numbers and arrows. */
export function onScreens(tools) {
  const { say, all, at, near, label, by, short } = tools
  const { name, app, canvas, boards, screenOf, isAll, isChecking } = tools
  const zoom = by('zoom-fit')

  if (zoom && /^(known|larger|smaller)$/.test(name) && boards[0]) {
    const is = (screenOf(boards[0]).width / 390) * 100
    const told = parseFloat(zoom.textContent)

    if (!near(is, told, 2)) say('zoom number', `${told} where it is ${short(is)}`)
  }
  if (/^(zoom|zoomtoo|larger|smaller)$/.test(name) && boards[0]) {
    const { width, height } = screenOf(boards[0])

    if (!near(height / width, 844 / 390, 0.02)) {
      say('zoomed screen without its foot', height / width)
    }
  }

  // Numbers stand on the edge of a part, or on the line of the names.
  if (isChecking) {
    const loose = all('[data-k^="pin-"]', canvas)

    for (const pin of loose) {
      const board = pin.closest('[data-k^="board-"]')

      if (!board || at(pin).bottom > screenOf(board).top + 0.5) {
        say('number in the picture', label(pin))
      }
    }
    if (app.looseNumberOn && loose.length === 0 && by(`board-${app.looseNumberOn}`)) {
      say('no loose number')
    }
  }

  if (!isAll) return

  for (const arrow of all('.svg', canvas)) {
    if (arrow.dataset.alt !== 'leads on') continue

    const words = all('.t', arrow.parentElement)[0]
    const isCut =
      words &&
      words.scrollWidth > words.clientWidth + 1 &&
      getComputedStyle(words).display !== 'inline'

    if (words && (at(words).height > 21 || isCut)) say('arrow words', label(words))
    if (at(arrow).right > at(canvas).right) say('arrow cut')
  }
}
