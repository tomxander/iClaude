// What every rule measures with. This and each rule are sent to the page as
// text, so a rule uses only what it is handed here and what it makes itself.

/**
 * Finds the studio's parts in the page. `about` says what is on show: `name`
 * of the state, `columns`, `size` of a column and row, `rows`, `isTyping`,
 * `isFirst` in the moment before the studio has measured a column, the `files`
 * of its screens by name, and what the `app` has that a rule can count on.
 */
export function toolsOf(about) {
  /** The rules that hold too while someone types and the fields are larger. */
  const WHILE_TYPING = ['overlap', 'leaves the panel', 'cut while typing']
  const { name, columns, size } = about
  const found = []
  /** Where the things are that may not move from one state to the next. */
  const places = {}

  const short = value => String(Math.round(value * 10) / 10)
  const say = (rule, detail = '') => {
    if (about.isTyping && !WHILE_TYPING.includes(rule)) return
    found.push({ rule, detail: String(detail).replace(/-?\d+\.\d{3,}/g, short) })
  }
  const all = (selector, inside = document) => [
    ...inside.querySelectorAll(selector),
  ]
  const at = element => element.getBoundingClientRect()
  const near = (one, other, by = 1) => Math.abs(one - other) <= by
  const middle = element => at(element).top + at(element).height / 2
  const list = values => values.map(short).join(' ')
  const spread = values => Math.max(...values) - Math.min(...values)
  /** What a part is called in the report: its key, else its words. */
  const label = element =>
    (
      element.dataset.k ||
      element.dataset.alt ||
      element.textContent ||
      ''
    ).slice(0, 30)
  const by = key => document.querySelector(`[data-k="${key}"]`)

  /** Where the words or the picture of a part are, without air round them. */
  const inked = part => {
    if (part.tagName === 'IMG') return at(part)

    const range = document.createRange()
    range.selectNodeContents(part)

    return range.getBoundingClientRect()
  }
  /** Words with less room than they take, be it by a part of a pixel. */
  const isCut = words =>
    getComputedStyle(words).display !== 'inline' &&
    (words.scrollWidth > words.clientWidth + 1 ||
      (words.matches('.t') && inked(words).width > at(words).width + 0.2))
  const isClear = colour => /^(transparent|rgba\(.*, 0\))$/.test(colour)
  /** Whether a part itself is seen: it has a fill or an edge. */
  const isSeen = part => {
    const { backgroundColor, borderTopWidth, borderTopColor } =
      getComputedStyle(part)

    return (
      !isClear(backgroundColor) ||
      (parseFloat(borderTopWidth) > 0 && !isClear(borderTopColor))
    )
  }
  /** The words and pictures in a part, without pictures that keep room. */
  const leavesOf = part =>
    [part, ...part.querySelectorAll('*')].filter(
      each =>
        each.matches('.t:not(.t .t),.svg:not([data-empty]),.btn,.input') &&
        at(each).width > 1 &&
        at(each).height > 1,
    )

  const root = document.querySelector('#root')
  const bar = by('bar')
  const rail = by('rail')
  const strip = by('strip')
  const canvas = by('canvas')
  const side = by('side')
  const ask = by('asking')

  const isAll = /^all/.test(name)
  const isChecking = /^(check|mark|good)$/.test(name)
  const isVariants = name === 'variants'
  const hasRail = columns >= 128
  const isBeside = columns >= 70
  const boards = canvas ? all('[data-k^="board-"]', canvas) : []

  /** What a picture has round its screen: a ring, or room for numbers. */
  const ring = isVariants ? 5 : isAll || about.isFirst ? 0 : 8
  /** The screen itself on a board, without what is drawn round it. */
  const screenOf = board => {
    const picture = all('.svg', board).find(each =>
      /on the canvas/.test(each.dataset.alt),
    )
    const { x, y, width, height } = at(picture)

    return new DOMRect(
      x + ring,
      y + ring,
      width - ring * 2,
      height - ring * 2,
    )
  }
  /** The boards that stand side by side, row by row. */
  const rows = []
  for (const board of boards) {
    const { top } = screenOf(board)
    const row = rows.find(each => near(each.top, top, 2))

    if (row) row.boards.push(board)
    else rows.push({ top, boards: [board] })
  }

  return {
    ...about,
    ...{ found, places, say, all, at, near, middle, short, list, spread },
    ...{ inked, isCut, isClear, isSeen, leavesOf },
    ...{ label, by, root, bar, rail, strip, canvas, side, ask },
    ...{ isAll, isChecking, isVariants, hasRail, isBeside, boards, rows },
    screenOf,
    cell: size.cell,
    field: ask && all('.input', ask)[0],
    /** The two lines that all on the canvas stands between. */
    left: canvas && at(canvas).left + 16,
    right: canvas && at(canvas).right - 16,
  }
}
