// What holds for every part of the page: nothing spills, is cut or lies over
// another, and what stands in a row has one middle.

export function insideItsBox(tools) {
  const { say, all, at, label, isTyping, side } = tools

  if (isTyping) {
    if (!side) return

    for (const part of all('.card,.btn,.input', side)) {
      if (/^(row-|set---font)/.test(part.dataset.k)) continue
      if (at(part).right > at(side).right - 1 || at(part).left < at(side).left) {
        say('leaves the panel', label(part))
      }
    }

    return
  }

  for (const part of all('#root *')) {
    const parent = part.parentElement
    const isLaidOver = [part, parent].some(
      each => each.style.position === 'absolute',
    )

    if (part.tagName === 'I' || isLaidOver) continue
    if (getComputedStyle(parent).display === 'inline') continue

    const its = at(part)
    const room = at(parent)

    if (!its.width) continue

    const across = Math.max(its.right - room.right, room.left - its.left)
    const down = Math.max(its.bottom - room.bottom, room.top - its.top)

    if (across > 1.5 || down > 1.5) {
      say('spill', `${label(part)} by ${Math.round(across)},${Math.round(down)}`)
    }
  }
}

export function wholeWords(tools) {
  const { say, all, at, label, hasRail, isSeen, inked, leavesOf, root } = tools
  const isCut = each => each.scrollWidth > each.clientWidth + 1
  const parts = leavesOf(root)

  /** How far it is from the end of cut words to the next thing seen. */
  function freeAfter(words) {
    const line = at(words)
    let end = at(root).right

    // Words stay in what is seen round them, and in their column.
    for (let each = words; each !== root; each = each.parentElement) {
      const isColumn = /^(rail|canvas|side)$/.test(each.dataset.k)

      if (isColumn || isSeen(each)) end = Math.min(end, at(each).right - 8)
    }
    for (const part of parts) {
      if (part === words || part.contains(words) || words.contains(part)) continue

      const its = part.matches('.t') ? inked(part) : at(part)
      const isBeside = its.top < line.bottom - 2 && its.bottom > line.top + 2

      if (isBeside && its.left >= line.right - 1) end = Math.min(end, its.left)
    }

    return end - line.right
  }

  for (const words of all('.t')) {
    if (!isCut(words) || getComputedStyle(words).display === 'inline') continue

    const mayBeShort =
      words.closest('[data-k="rail"]') ||
      words.closest('[data-k^="board-"],[data-k^="set-"]') ||
      (!hasRail && words.closest('[data-k^="job-"],[data-k^="step-"]'))
    const free = freeAfter(words)

    // Less than this is the air that things keep between them.
    if (free >= 40) say('cut beside free room', `${label(words)} ${free}`)
    else say(mayBeShort ? 'shortened' : 'cut text', label(words))
  }
  for (const typed of all('.typed')) {
    const isLong = /^(Ask|Tell)/.test(typed.textContent)

    if (isCut(typed) && !isLong && at(typed).width < 90) {
      say('cut while typing', typed.textContent)
    }
  }
  for (const field of all('.input')) {
    if (isCut(field)) say('cut field', label(field))
  }
}

export function rowMiddles(tools) {
  const { say, all, at, middle, spread, label, leavesOf, isSeen, inked } = tools
  /**
   * The middle of what is seen of a part: a lone sign or line of words may
   * stand off the middle of the box that holds it.
   */
  const seenMiddle = part => {
    const leaves = leavesOf(part)
    const isBoxed = [part, ...part.querySelectorAll('.box')].some(isSeen)

    if (leaves.length !== 1 || isBoxed) return middle(part)

    const { top, height } = inked(leaves[0])

    return top + height / 2
  }

  for (const box of all('.box')) {
    const { flexDirection, alignItems, flexWrap } = getComputedStyle(box)

    if (flexDirection !== 'row' || alignItems !== 'center') continue
    if (flexWrap === 'wrap') continue

    const parts = [...box.children].filter(
      each => at(each).height && at(each).width,
    )
    const middles = parts.map(middle)
    const seen = parts.filter(each => leavesOf(each).length > 0).map(seenMiddle)

    if (middles.length > 1 && spread(middles) > 1) {
      say('row middle', `${label(box)} ${spread(middles).toFixed(1)}`)
    } else if (seen.length > 1 && spread(seen) > 1.6) {
      say('seen middle', `${label(box)} ${spread(seen).toFixed(1)}`)
    }
  }
}

/** What is chosen looks chosen in one way, wherever it stands. */
export function oneLookForChosen({ say, all, at, label, isSeen }) {
  const looks = new Map()

  for (const chosen of all('[data-chosen]')) {
    const box = [chosen, ...all('.box', chosen)].find(isSeen)

    if (!box) continue

    // A picture that fills its box, as a colour does, would hide a fill.
    const { width, height } = at(box)
    const isCovered = all('.svg:not([data-empty])', box).some(
      each => at(each).width * at(each).height > width * height * 0.6,
    )

    if (isCovered) continue

    const { backgroundColor, borderTopColor } = getComputedStyle(box)
    const look = `fill ${backgroundColor}, edge ${borderTopColor}`

    if (!looks.has(look)) looks.set(look, [])
    looks.get(look).push(label(chosen))
  }

  // The look that most have is the right one; the others are told.
  const [, ...others] = [...looks].sort(
    ([, one], [, other]) => other.length - one.length,
  )

  for (const [look, its] of others) {
    say('looks for chosen', `${its.slice(0, 4).join(', ')} with ${look}`)
  }
}

/** A thin bar of colour along one edge of a box. A line of 1 px parts things. */
export function noStrips({ say, all, at, near, label, isClear, isSeen }) {
  for (const bar of all('.box')) {
    const { width, height, left, right, top, bottom } = at(bar)
    const thin = Math.min(width, height)

    if (thin < 1.5 || thin > 8 || Math.max(width, height) < 16) continue
    if (isClear(getComputedStyle(bar).backgroundColor)) continue

    const isUp = width < height
    const box = bar.parentElement.closest('.box')

    for (let each = box; each; each = each.parentElement.closest('.box')) {
      if (!isSeen(each)) continue

      const its = at(each)
      const isAtEdge = isUp
        ? near(left, its.left, 3) || near(right, its.right, 3)
        : near(top, its.top, 3) || near(bottom, its.bottom, 3)
      const isAlong = isUp
        ? height > its.height * 0.6
        : width > its.width * 0.6

      if (isAtEdge && isAlong) {
        say('strip', `${label(each)} ${Math.round(thin)}`)
        break
      }
    }
  }
}

/** Names are for people: never the name of a file, or words tied by dashes. */
export function plainNames({ say, all, files }) {
  const isCode = /^[a-z0-9]+([-_][a-z0-9]+)+$|\.(html|css|json|mjs|tsx?)$/

  for (const words of all('.t,.btn')) {
    const its = words.textContent.trim()
    const [first] = its.split(',')

    if (isCode.test(its) || files.includes(first)) say('file name', its)
  }
}

export function nothingOverlaps({ say, all, at, label }) {
  const parts = all('.card,.btn,.input')
    .filter(each => !each.closest('.card .card'))
    .map(part => ({ part, box: at(part) }))

  parts.forEach((one, i) => {
    for (const other of parts.slice(i + 1)) {
      if (one.part.contains(other.part) || other.part.contains(one.part)) continue
      if (
        one.box.left < other.box.right - 1 &&
        other.box.left < one.box.right - 1 &&
        one.box.top < other.box.bottom - 1 &&
        other.box.top < one.box.bottom - 1
      ) {
        say('overlap', `${label(one.part)} ${label(other.part)}`)
      }
    }
  })
}
