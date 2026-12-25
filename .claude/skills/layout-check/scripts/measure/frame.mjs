// The frame: the bar, the two lists, the strip and the canvas, and the lines
// they share.

export function frame(tools) {
  const { say, all, at, near, label, by, list } = tools
  const { root, bar, rail, strip, canvas, side } = tools
  const { name, columns, isBeside, hasRail, left } = tools
  const page = at(root)
  const hasSide = !/^(all|allknown|variants)$/.test(name)

  if (Boolean(rail) !== hasRail) say('rail there', Boolean(rail))
  if (Boolean(side) !== hasSide) say('side there', Boolean(side))

  const isBarWrapped = at(bar).height > 60
  const isStripWrapped = at(strip).height > 60

  if (columns >= 80 && isBarWrapped) say('bar wraps', at(bar).height)
  if (columns >= 72 && isStripWrapped) say('strip wraps', at(strip).height)
  if (!isBarWrapped && !near(at(bar).height, 51, 0.6)) {
    say('bar height', at(bar).height)
  }
  if (!isStripWrapped && !near(at(strip).height, 43, 0.6)) {
    say('strip height', at(strip).height)
  }
  if (rail && !near(at(rail).width, 175, 0.6)) say('rail width', at(rail).width)
  if (side && isBeside && !near(at(side).width, 300, 1.1)) {
    say('side width', at(side).width)
  }

  // The page is filled to its edges, and the columns begin and end together.
  if (!near(at(bar).left, 0) || !near(at(bar).right, page.right)) {
    say('bar edges', list([at(bar).left, at(bar).right - page.right]))
  }
  if (side && isBeside && !near(at(side).right, page.right)) {
    say('side edge', at(side).right - page.right)
  }
  if (!side && !near(at(canvas).right, page.right)) {
    say('canvas edge', at(canvas).right - page.right)
  }

  const head = hasRail ? at(strip).top : at(canvas).top

  for (const column of [rail, isBeside && side].filter(Boolean)) {
    // Where the panel is longer than the window, the lists go on with it.
    const { bottom } = at(column)
    const under = near(bottom, page.bottom, 1.5)
      ? 0
      : bottom - at(canvas).bottom

    if (!near(under, 0, 1.5)) say('foot of', `${label(column)} ${under}`)
    if (!near(at(column).top, head, 1.5)) say('head of', label(column))
  }

  const least = tools.high

  if (page.height < least - 1) say('page not filled', page.height - least)

  const over = all('#root *').find(each => at(each).right > page.right + 1)

  if (over) {
    say('wider than the page', `${label(over)} ${at(over).right - page.right}`)
  }

  // The bar and the strip begin on the line that the screens stand on.
  const modes = all('[data-k^="mode-"]>.box', bar)
  const phone = by('width-390').firstElementChild

  if (!near(at(modes[0]).left, left)) {
    say('modes vs canvas', at(modes[0]).left - left)
  }
  if (!near(at(phone).left, left)) say('strip vs canvas', at(phone).left - left)

  for (const mode of modes) {
    if (!near(at(mode).height, 32, 0.6)) say('mode height', at(mode).height)
  }
}

/** Approve looks and sits the same everywhere. */
export function approve({ say, at, by, root, places }) {
  const button = by('approve')
  const fill = button && getComputedStyle(button).backgroundColor

  if (
    !button?.classList.contains('btn') ||
    fill !== getComputedStyle(root).color
  ) {
    say('approve is dim')
  }
  if (button) {
    const { left, top, width } = at(button)

    places.approve = [left, top, width]
  }
}
