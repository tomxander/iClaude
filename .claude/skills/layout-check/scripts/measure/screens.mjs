// The screens on the canvas, and the field under them.

/** From edge to edge, evenly apart, at one height, and large enough to read. */
export function screens(tools) {
  const { say, all, at, near, middle, list, spread } = tools
  const { name, columns, app, screenOf, rows, left, right } = tools
  const { isAll, isVariants, ask, canvas } = tools

  function firstRow(boards, its) {
    const from = its[0].left
    const to = its.at(-1).right
    const field = at(ask)

    // It stands from line to line in every view, whatever is over it.
    if (!near(field.left, left, 0.6) || !near(field.right, right, 0.6)) {
      say('ask edges', list([field.left - left, field.right - right]))
    }
    if (from < left - 1.5) say('group over the edge', from - left)
    // As much is free on the one side as on the other, in every view.
    if (!near(from - left, right - to, 1.2)) {
      say('screens off the middle', list([from - left, right - to]))
    }
    // A laptop's is low, so it stands in the middle from top to foot too.
    if (/^laptop$/.test(name)) {
      const over = at(all('.t', boards[0])[0]).top - at(canvas).top
      const under = field.top - 12 - its[0].bottom

      if (under > 80 && !near(over, under, 12)) {
        say('laptop off the middle', list([over, under]))
      }
    }
    if (isAll && rows.length > 1 && boards.length > 1 && !near(from, left, 0.6)) {
      say('all from line to line', list([from - left, to - right]))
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
      // As large as the canvas lets all of those on show be.
      const fit = (free, each) => Math.floor((free + 24) / (each + 24))
      const high = at(ask).top - at(canvas).top - 64
      const isRoomy =
        fit(right - left, 152) * fit(high, 152 * (844 / 390) + 56) >=
        tools.boards.length

      if (least < (isRoomy ? 150 : 104) || most > 153) {
        say('small screens', list(widths))
      }
    } else if (!/lap/.test(name) && least < (columns < 128 ? 160 : 185)) {
      say('screen small', least)
    }
  }

  function names(board) {
    const words = all('.t', board)[0]
    const screen = screenOf(board)
    const over = screen.top - middle(words)

    if (!near(at(words).left, screen.left, 0.6)) {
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
    // One more would stand in the hole, as far from both as they can be.
    if (isAll && gaps.some(gap => gap > its[0].width + 48)) {
      say('hole between small screens', list(gaps))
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

  // What is said under the field has as much room over it as under it.
  const status = all('[data-k="status"] .t', canvas)

  if (status.length === 1 && field) {
    const { top, bottom } = at(status[0])
    const over = top - at(field).bottom
    const under = at(canvas).bottom - bottom

    if (over < 5 || under < 5 || !near(over, under, 3)) {
      say('status squeezed', list([over, under]))
    }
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
  const { say, all, at, near, middle, label, by, short, list } = tools
  const { name, app, canvas, boards, screenOf, isAll, isChecking } = tools
  const { isCut, isVariants } = tools
  const zoom = by('zoom-fit')

  if (zoom && /^(known|larger|smaller)$/.test(name) && boards[0]) {
    const is = (screenOf(boards[0]).width / 390) * 100
    const told = parseFloat(zoom.textContent)

    if (!near(is, told, 2)) say('zoom number', `${told} where it is ${short(is)}`)
  }
  // What has no room at its size is cut, and one can go on to see it: under
  // every screen that is, and not the chosen one alone.
  for (const board of isAll || isVariants ? [] : boards) {
    const { width, height } = screenOf(board)
    const isPhone = height > width
    const whole = isPhone ? 844 / 390 : 900 / 1440
    const isLong = all('[data-k^="look-on"],[data-k^="look-back"]', board).length

    if (height / width < whole - 0.02 && !isLong) {
      say('cut with no way on', `${label(board)} ${short(height / width)}`)
    }
  }

  // It stands as far under what is cut in every view and at every size.
  for (const on of all('[data-k^="look-on"],[data-k^="look-back"]', canvas)) {
    const own = on.closest('[data-k^="board-"]')

    if (isVariants) continue

    const foot = own
      ? screenOf(own).bottom
      : Math.max(...boards.map(each => at(each).bottom))
    const off = middle(all('.t', on)[0]) - foot

    if (!near(off, 18, 1.5)) say('more below apart', `${label(on)} ${short(off)}`)
  }

  const more = by('variants')
  const next = by('screen-before')
  // The sign of an arrow has so much air in its own picture.
  const air = 10

  if (more && next && at(next).left + air - at(more).right < 15) {
    say('groups of the strip too close', at(next).left + air - at(more).right)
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

  // The way in and the way back say so in words.
  const way = by('see-all')

  if (way && way.textContent !== (isAll ? 'Back' : 'See all')) {
    say('see all in words', way.textContent)
  }

  if (!isAll) return

  const under = []
  for (const arrow of all('.svg', canvas)) {
    if (arrow.dataset.alt !== 'leads on') continue

    // The name of the screen, then what leads on, in a line or two.
    const [, ...lines] = all('.t', arrow.closest('[data-k^="board-"]'))
    const [words] = lines

    for (const line of lines) {
      if (at(line).height > 21 || isCut(line)) say('arrow words', label(line))
    }
    if (at(arrow).right > at(canvas).right) say('arrow cut')
    if (!words) {
      say('arrow alone', label(arrow.closest('[data-k^="board-"]')))
      continue
    }

    const screen = screenOf(arrow.closest('[data-k^="board-"]'))

    if (!near(at(words).left, screen.left, 0.6)) {
      say('arrow words', label(words))
    }
    under.push([
      at(words).left - screen.left,
      at(words).top - screen.bottom,
    ])
  }
  if (under.some(each => each.some((off, i) => !near(off, under[0][i], 1)))) {
    say('arrow words apart', under.map(list).join(', '))
  }
}
