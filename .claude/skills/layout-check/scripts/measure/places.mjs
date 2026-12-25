// Where the things stand that have to stay from one state to the next. The
// states are compared outside the page, in compare.mjs.

export function places(tools) {
  const { all, at, middle, places, boards, rows, screenOf, ask } = tools
  const { name, isAll } = tools
  const stay = [
    ...['take-back', 'put-back', 'width-390', 'width-1440'],
    ...(isAll ? [] : ['see-all']),
  ].map(key => `[data-k="${key}"]`)

  for (const part of all(['[data-k^="mode-"]', ...stay].join(','))) {
    const { left, top, width } = at(part)

    places[part.dataset.k] = [left, top, width]
  }
  if (boards[0] && !isAll) {
    const { width, height } = screenOf(boards[0])

    places.screen = [width, height]
    places.name = [middle(all('.t', boards[0])[0])]
  }
  if (!/^(all|zoom|larger|smaller)/.test(name) && rows.length < 2) {
    places.ask = [at(ask).top]
  }
}
