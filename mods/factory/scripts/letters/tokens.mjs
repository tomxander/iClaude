// The words of PDF text, in its objects and in what a page draws.

const TOKEN =
  /[\s\0]+|%[^\r\n]*|<<|>>|<[\da-fA-F\s]*>|[[\]{}]|\/[^\s\0()<>[\]{}/%]*|[+-]?(?:\d+\.?\d*|\.\d+)|\(|[^\s\0()<>[\]{}/%]+|[\s\S]/y

/** The end of the text in brackets that begins at `at`. */
function endOfText(text, at) {
  let depth = 0

  for (let i = at; i < text.length; i++) {
    if (text[i] === '\\') i++
    else if (text[i] === '(') depth++
    else if (text[i] === ')' && --depth === 0) return i + 1
  }

  return text.length
}

/**
 * What stands in PDF text one after the other: a number, a name as `/Name`, a
 * hex string as `{hex}`, a word as `{word}`. Text in brackets is of no use
 * here and is `{hex: ''}`.
 */
export function* tokens(text, from = 0) {
  let at = from

  while (at < text.length) {
    TOKEN.lastIndex = at
    const [piece] = TOKEN.exec(text)
    const [first] = piece

    at += piece.length
    if (/[\s\0%]/.test(first)) continue
    if (first === '(') {
      at = endOfText(text, at - 1)
      yield { hex: '' }
    } else if (first === '/') yield piece
    else if (first === '<' && piece !== '<<') {
      yield { hex: piece.slice(1, -1).replace(/\s/g, '') }
    } else if (/^[+-]?[\d.]+$/.test(piece)) yield Number(piece)
    else yield { word: piece, end: at }
  }
}
