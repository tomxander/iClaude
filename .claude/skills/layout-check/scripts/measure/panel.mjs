// The panel on the right: all of it stands 16 px from both sides, and what is
// alike in its lines stands in columns.

/** Hands every rule of the panel what it needs of it, or nothing to do. */
export function panel(tools) {
  const { say, all, at, near, middle, label, spread, inked } = tools
  const { name, side, isBeside, isTyping, hasRail, places, root, high } = tools

  if (!side) return

  const edge = at(side)
  const left = (isBeside ? edge.right - 299 : edge.left) + 16
  const right = edge.right - 16
  const lefts = parts => parts.map(each => at(each).left)
  const rights = parts => parts.map(each => at(each).right)
  const widths = parts => parts.map(each => at(each).width)
  const heights = parts => parts.map(each => at(each).height)
  const numbers = values => values.map(value => Math.round(value * 100) / 100)

  /** All of them are one, and what they should be where that is given. */
  function one(rule, values, wanted) {
    const its = [...new Set(values)]
    const isOff =
      wanted != null && its.length > 0 && !near(its[0], wanted, 1.2)

    if (spread(its) > 1 || isOff) {
      const not = wanted == null ? '' : ` not ${Math.round(wanted)}`

      say(rule, numbers(its).join(' ') + not)
    }
  }
  /** What is seen of the parts whose key begins so. */
  const seen = key =>
    all(`[data-k^="${key}"]`, side).map(each =>
      each.classList.contains('input')
        ? each
        : each.querySelector(':scope>.box') || each.querySelector('.svg'),
    )
  const seenOf = (...keys) => keys.flatMap(seen).filter(Boolean)
  const icons = all('.svg', side)

  const inputs = all('.input', side)
  const fields = inputs.filter(each => at(each).width < 80)
  const wideFields = inputs.filter(each => at(each).width >= 80)

  /** The ready values in a part of the panel, without minus and plus. */
  const tilesIn = part =>
    all('.card>.box', part).filter(
      each => !/^(minus|plus)-/.test(each.parentElement.dataset.k),
    )
  const lines = fields
    .map(field => {
      let line = field

      while (line !== side && tilesIn(line).length < 1) line = line.parentElement

      return line
    })
    .filter(line => tilesIn(line).length <= 3)
  const lineOf = tile => lines.find(line => tilesIn(line).includes(tile))
  const choices = lines.map(tilesIn).filter(tiles => tiles.length === 3)

  function values() {
    one('number left', lefts(fields))
    one('number right', rights(fields), right - 12)
    one('number width', widths(fields), 76)
    one('number height', heights(fields))
    one('minus', lefts(seen('minus-')), right - 100)
    one('plus', rights(seen('plus-')), right)
    one('field left', lefts(wideFields), left)
    one('field right', rights(wideFields), right)

    for (const field of fields) {
      const row = field.parentElement.parentElement
      const signs = [...row.querySelectorAll('.svg')].filter(
        each => at(each).height === 28 && at(each).width > 1,
      )

      for (const sign of signs) {
        const off = at(sign).top + 14 - middle(field)

        if (!near(off, 0, 0.6)) say('sign and number', off)
      }
    }
  }

  // As many columns, one height, in the middle of their line.
  function readyValues() {
    if (/^(picked|heading|sides)$/.test(name) && choices.length < 3) {
      say('no choices found', choices.length)
    }
    for (let i = 0; i < 3; i++) {
      one(`choice column ${i + 1}`, lefts(choices.map(tiles => tiles[i])))
    }
    one('choice height', heights(choices.flat()))
    one('choice width', widths(choices.flat()))

    for (const tiles of choices) {
      for (const tile of tiles) {
        if (!near(middle(tile), middle(lineOf(tile)))) {
          say('choice middle', label(tile))
        }
      }
      const toMinus = right - 100 - at(tiles[2]).right

      if (toMinus < 4.5 && !isTyping) say('choice near minus', toMinus)
      for (let i = 1; i < 3; i++) {
        const gap = at(tiles[i]).left - at(tiles[i - 1]).right

        if (gap < 1.9) say('choices too close', gap)
      }
    }

    const down = choices
      .map(tiles => at(tiles[0]))
      .sort((one, other) => one.top - other.top)

    for (let i = 1; i < down.length; i++) {
      const gap = down[i].top - down[i - 1].bottom

      if (gap < 1.9) say('choice lines too close', gap)
    }

    one('line height', heights(lines))
    for (const line of lines) {
      for (const other of lines) {
        if (
          at(line).top < at(other).top &&
          at(line).bottom > at(other).top + 1
        ) {
          say('lines overlap')
        }
      }
    }
  }

  // Names in one line, clear of what comes after them, and air in every tile.
  function namesOfValues() {
    for (const tiles of choices) {
      const line = lineOf(tiles[0])
      const words = all('.t', line).find(each => !each.closest('.card'))

      if (!words) continue

      const ink = inked(words)
      const sign = all('.svg', line).find(each => at(each).width === 9)
      const end = sign ? at(sign).right : ink.right
      const gap = at(tiles[0]).left - end

      if (words.scrollWidth > words.clientWidth || ink.width > 72) {
        say('name cut', label(words))
      }
      if (ink.height > 21) say('name in two lines', label(words))
      if (gap < 7.9) say('name near its tiles', `${label(words)} ${gap.toFixed(1)}`)
      if (sign && at(sign).left - ink.right < 5.5) {
        say('sign stuck to name', label(words))
      }

      for (const tile of tiles) {
        const box = at(tile)

        for (const inner of all('.svg,.t', tile)) {
          const its = inked(inner)
          // What holds a tile open is as wide as all of it.
          const isSmall = its.width > 1 && its.width < box.width - 2.5
          const beside = Math.min(
            its.left - box.left - 1,
            box.right - 1 - its.right,
          )
          const over = its.top - box.top - 1

          if (isSmall && beside < 2.7) {
            say('no air in tile', `${label(inner)} ${beside.toFixed(1)}`)
          }
          if (inner.tagName === 'IMG' && isSmall && over < 2.9) {
            say('no air over picture', `${label(tile.parentElement)} ${over}`)
          }
        }
      }
    }
  }

  // Titles and names begin at the left line; links and arrows end at the right.
  function edges() {
    const follows = words =>
      icons.some(
        icon =>
          at(icon).width > 1 &&
          at(icon).right <= at(words).left &&
          at(icon).right > at(words).left - 12 &&
          near(middle(icon), at(words).top + 10, 16),
      )

    for (const words of all('.t', side)) {
      if (words.closest('.card,.btn') || follows(words)) continue

      const off = at(words).left - left

      if (!near(off, 0, 1.2) && off < 20) say('text edge', `${label(words)} ${off}`)
    }

    one(
      'tiles left',
      lefts(seenOf('hide', 'before', 'fix-all', 'variants')),
      left,
    )
    if (isBeside) {
      one('tiles right', rights(seenOf('as-it-was', 'reach-one', 'next')), right)
    }
    if (isBeside && tools.by('fix-all')) {
      one('look again', rights(seen('critique')), right)
    }
    one(
      'half widths',
      widths(
        seenOf(
          ...['hide', 'as-it-was', 'before'],
          ...['next', 'fix-all', 'critique', 'variants'],
        ),
      ),
    )

    const links = ['="set-sides"', '^="part-"', '="set-fill"', '="set-ink"']
      .map(key => `[data-k${key}] .svg[style*="height:16px"]`)
      .join(',')

    one(
      'links right',
      rights(all(links, side).filter(each => at(each).width > 1)),
      right,
    )
    one(
      'fixes right',
      rights(seenOf('fix-').filter(each => !each.closest('[data-k="fix-all"]'))),
      right,
    )
  }

  // What stands over the first buttons is as near them in every view, and the
  // letter of a size is in the middle of its line, wherever its picture is.
  function middles() {
    const [first] = seenOf('before', 'fix-all', 'variants')

    if (first) {
      const over = all('.t', side)
        .map(each => at(each).bottom)
        .filter(bottom => bottom <= at(first).top)
      const free = at(first).top - Math.max(...over)

      if (free > 20) say('hole over the buttons', free)
    }

    for (const field of fields) {
      let line = field
      let sign

      while (line !== side && !sign) {
        line = line.parentElement
        sign = all('.svg:not([data-empty])', line).find(
          each => !each.closest('.card') && at(each).width === 28,
        )
      }
      if (!sign) continue

      const source = atob(sign.src.split(',')[1])
      const [, y, size] =
        /<text x="0" y="([\d.]+)"[^>]*font-size="([\d.]+)"/.exec(source) ?? []

      if (!y) continue

      // A capital is 0.727 of the size in the font that these are drawn in,
      // and the letters of the name stand 1.2 px over the middle of their line.
      const off =
        at(sign).top + Number(y) - Number(size) * 0.3635 - middle(field) + 1.2

      if (!near(off, 0, 0.8)) say('letter middle', off)
    }
  }

  // Colours: three to a row, from line to line, as far apart.
  function colours() {
    const tiles = icons.filter(each => at(each).height === 34)
    const columns = [...new Set(tiles.map(each => Math.round(at(each).left)))]
      .sort((one, other) => one - other)
    const [first, second, third] = columns

    if (
      columns.length > 3 ||
      (tiles.length > 0 && !near(first, left, 1.5)) ||
      (third != null &&
        (!near(third + at(tiles[0]).width, right, 2.5) ||
          !near(second - first, third - second, 1)))
    ) {
      say('colour columns', numbers(columns.map(each => each - left)).join(' '))
    }

    const rows = {}
    for (const swatch of icons.filter(each => at(each).width === 22)) {
      ;(rows[Math.round(at(swatch).top)] ??= []).push(at(swatch).left)
    }
    const [one, other] = Object.values(rows)

    if (
      other &&
      one.length === other.length &&
      one.some((each, i) => !near(each, other[i]))
    ) {
      say('swatches of two rows')
    }
    for (const row of Object.values(rows)) {
      const gaps = row.slice(1).map((each, i) => each - row[i])

      if (gaps.length > 0 && spread(gaps) > 1) {
        say('swatch gaps', numbers(gaps).join(' '))
      }
    }
  }

  // The last line of the panel stands beside the field for asking.
  function foot() {
    const [hide] = seen('hide')
    const [title] = all('.t', side)
    const { ask, field, size } = tools
    const page = at(root)

    if (hide && isBeside && page.height <= high + 1) {
      const off =
        middle(hide) - at(field ?? ask).top - (size.button + 6) / 2

      if (!near(off, 0, 2.1)) say('foot vs field', off.toFixed(1))
    }
    if (hide && page.bottom - at(hide).bottom < 8) {
      say('foot at edge', page.bottom - at(hide).bottom)
    }
    if (title && hasRail) places.title = [at(title).left, at(title).top]
    if (hide) places.hide = [at(hide).left, at(hide).width]
  }

  function wording() {
    for (const words of all('.t', side)) {
      if (/\bXl\b|\d+xl\b|^On /.test(words.textContent)) {
        say('name', words.textContent)
      }
    }
    // What a person reads or types over: a value as code is neither.
    for (const words of [...all('.t', side), ...inputs]) {
      if (/\b(?:clamp|calc|var|min|max)\(/.test(words.textContent)) {
        say('code', words.textContent.slice(0, 40))
      }
    }
    for (const field of inputs) {
      if (field.textContent !== 'Full') continue

      const line = field.parentElement.parentElement.parentElement
      const isTwice = all('.t', line).some(
        each => each.textContent === 'Full' && !each.closest('.card'),
      )

      if (isTwice) say('Full twice')
    }
  }

  values()
  readyValues()
  namesOfValues()
  edges()
  middles()
  colours()
  foot()
  wording()
}
