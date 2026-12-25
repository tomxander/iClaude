/**
 * What a name may hold that would move the cursor, turn the text around it or
 * end its line, and is not seen itself: a file may be named anything.
 */
const UNSEEN =
  /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g

/** The text to be looked at. */
export const plain = (text: string): string => text.replace(UNSEEN, '\ufffd')

/** The text as one line, cut where it is longer than `most`. */
export function oneLine(text: string, most: number): string {
  const line = Array.from(plain(text.replace(/\s+/g, ' ')).trim())

  return line.length > most ? `${line.slice(0, most - 1).join('')}…` : line.join('')
}

/** The name in quotes, exact, and written with nothing in it unseen. */
export const quoted = (name: string): string =>
  JSON.stringify(name).replace(
    UNSEEN,
    each => `\\u${each.charCodeAt(0).toString(16).padStart(4, '0')}`,
  )
