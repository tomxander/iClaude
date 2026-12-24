/** The rows a text takes, its words broken over lines of `columns`. */
export function rowsOf(text: string, columns: number): number {
  const width = Math.max(1, columns)
  let rows = 1
  let used = 0

  for (const { length } of text.split(' ')) {
    if (used > 0 && used + 1 + length <= width) {
      used += 1 + length
      continue
    }

    if (used > 0) rows++
    // A word longer than a line goes on over the next.
    rows += Math.ceil(Math.max(1, length) / width) - 1
    used = length % width || Math.min(length, width)
  }

  return rows
}

/** How many of the buttons stand in the first row, by their widths. */
export function inFirstRow(widths: number[], columns: number, gap: number) {
  let used = 0
  const at = widths.findIndex(width => {
    used += width + (used > 0 ? gap : 0)

    return used > columns
  })

  return at < 0 ? widths.length : Math.max(1, at)
}

type Room = {
  rows: number // that there are
  head: number // what is always drawn
  body: number[] // each part's rows, what matters most first
  action: number // of the main button, or of what stands in its place
  rest: number // of all that can wait: more buttons, a hint
}

type Fold = {
  isWhole: boolean
  body: number // the parts above the fold
  isCut: boolean // the first of them is cut to one row, and whole below
  left: number // rows that nothing takes
}

const sum = (rows: number[]) => rows.reduce((all, each) => all + each, 0)

/**
 * What to draw above the fold of a pane with few rows, the last of which then
 * says that there is more: the main button always, and as much before it as
 * goes with it.
 */
export function foldOf({ rows, head, body, action, rest }: Room): Fold {
  const left = rows - head - sum(body) - action - rest

  if (left >= 0) {
    return { isWhole: true, body: body.length, isCut: false, left }
  }

  const room = rows - head - action - 1
  let fits = 0

  while (fits < body.length && sum(body.slice(0, fits + 1)) <= room) fits++

  return {
    isWhole: false,
    body: fits,
    isCut: fits === 0 && body.length > 0 && room > 0,
    left: Math.max(0, room - sum(body.slice(0, fits))),
  }
}
