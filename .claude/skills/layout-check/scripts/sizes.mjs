// What the app gives a pane: how large a column, a row and a button are.

/** By the width of a column in px, which differs with the app's text size. */
export const SIZES = {
  9: { cell: 9, row: 18, button: 30, pad: 12 },
  8: { cell: 8, row: 18, button: 30, pad: 11 },
  7: { cell: 7, row: 16, button: 28, pad: 10 },
  8.6: { cell: 8.6, row: 20, button: 36, pad: 16 },
  7.4: { cell: 7.4, row: 20, button: 32, pad: 12 },
}

/** So many rows a pane has in every drawing. */
export const ROWS = 50

/** States that are told a column of 9 px where none was asked for. */
const TOLD_NINE = ['known', 'larger', 'smaller', 'allknown']

export const isTold = state => TOLD_NINE.includes(state)

/**
 * The sizes one drawing is measured at. A studio that knows how wide a column
 * is was drawn for that one size; one that does not know it yet, as in its
 * first moment, has to hold at all of them.
 */
export const sizesFor = (cell, state) => {
  if (cell !== 'unknown') return [SIZES[cell]]

  // The first one is the size the pictures are taken at.
  const others = Object.values(SIZES).filter(size => size !== SIZES[9])

  return isTold(state) ? [SIZES[9]] : [SIZES[9], ...others]
}
