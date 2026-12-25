/**
 * What the letters of a text are kept by: all of its font that says how a
 * letter looks, whatever its size. hooks/browser/letters.ts has the same.
 */
export const letterKey = ({ family, weight, isItalic, variant }) =>
  [family, weight, isItalic ? 'italic' : '', variant ?? ''].join('|')

/** Where a font draws its letters otherwise at each size, those of one size. */
export const sizedKey = text => `${letterKey(text)}|${text.size}`
