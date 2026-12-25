// Where the things stand that have to stay from one state to the next. The
// states are compared outside the page, in compare.mjs.

export function places(tools) {
  const { all, at, by, middle, places, boards, screenOf, ask, canvas } = tools
  const { name, isAll } = tools
  const stay = [
    ...['take-back', 'put-back', 'width-390', 'width-1440'],
    ...['zoom-out', 'zoom-fit', 'zoom-in', 'state-default'],
  ].map(key => `[data-k="${key}"]`)

  for (const part of all(['[data-k^="mode-"]', ...stay].join(','))) {
    const { left, top, width } = at(part)

    places[part.dataset.k] = [left, top, width]
  }
  if (boards[0] && !isAll) {
    const { width, height } = screenOf(boards[0])

    places.screen = [width, height]
    places.name = [middle(all('.t', boards[0])[0])]

    const chosen = boards.findIndex(
      each => getComputedStyle(all('.t', each)[0]).fontWeight === '600',
    )

    places.chosen = [chosen, boards.length]
  }

  const way = by('see-all')

  // Its two words end at one place.
  if (way) places['see-all'] = [at(way).right, at(way).top]
  places.ask = [at(ask).top, at(ask).left, at(canvas).right - at(ask).right]
}
