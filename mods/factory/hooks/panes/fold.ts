const sum = (all: number[]) => all.reduce((so, each) => so + each, 0)

/** What stands on the character before it, or is not drawn at all. */
const NO_WIDTH = /^[\p{Mn}\p{Me}\p{Cf}]$/u

/** East Asian wide and fullwidth characters, and what is drawn as a picture. */
const WIDE =
  /^[\u1100-\u115f\u2329\u232a\u2e80-\u303e\u3041-\ua4cf\ua960-\ua97f\uac00-\ud7a3\uf900-\ufaff\ufe10-\ufe19\ufe30-\ufe6f\uff01-\uff60\uffe0-\uffe6\u{16fe0}-\u{18dff}\u{1aff0}-\u{1b2ff}\u{1f200}-\u{1f2ff}\u{20000}-\u{3fffd}\p{Emoji_Presentation}]$/u

/** The columns a terminal gives a character. */
const columnsOf = (character: string) =>
  NO_WIDTH.test(character) ? 0 : WIDE.test(character) ? 2 : 1

/** The rows a text takes, its words broken over lines of `columns`. */
export function rowsOf(text: string, columns: number): number {
  const width = Math.max(1, columns)
  let rows = 1
  let used = 0

  for (const word of text.split(' ')) {
    const each = [...word].map(columnsOf)
    const length = sum(each)

    if (used > 0 && used + 1 + length <= width) {
      used += 1 + length
      continue
    }

    if (used > 0) {
      rows++
      used = 0
    }

    // A word longer than a line goes on over the next.
    for (const columnsTaken of each) {
      if (used > 0 && used + columnsTaken > width) {
        rows++
        used = 0
      }

      used += columnsTaken
    }
  }

  return rows
}

/** The rows that things of these widths take, set side by side and wrapped. */
export function rowsWrapped(widths: number[], columns: number, gap: number) {
  let rows = widths.length > 0 ? 1 : 0
  let used = 0

  for (const width of widths) {
    if (used > 0 && used + gap + width > columns) {
      rows++
      used = width
    } else used += (used > 0 ? gap : 0) + width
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
