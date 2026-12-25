// Where each part of a mockup is in its file, written on the part: the page
// that is served has it on every start tag, for the pieces to tell it.

/** The mark: the index of the tag's `<` in the file's text, as JS counts. */
export const AT = 'data-factory-at'

/** What holds text alone, whatever tags that looks to have. */
const RAW = /^(?:style|script|title|textarea|xmp|iframe|noembed|noframes)$/

// The spaces of HTML: a no-break space is a letter like any other in a tag.
const SPACE = /[\t\n\f\r ]/
const NAME = /[a-zA-Z][^\t\n\f\r />]*/y

/** Where the next `form` ends from `at` on, or where the text does. */
function after(html, form, at) {
  form.lastIndex = at

  return form.test(html) ? form.lastIndex : html.length
}

/**
 * Where a tag ends whose name ended at `at`, and whether it closes itself.
 * Undefined where the file ends first: then it is no element.
 */
function endOf(html, at) {
  // A quote only opens a value right after a `=`, and that only follows a name.
  let isNamed = false
  let isValue = false

  for (let i = at; i < html.length; i++) {
    const char = html[i]

    if (char === '>') return { end: i + 1, isClosed: html[i - 1] === '/' }
    if (SPACE.test(char)) continue
    if (!isValue) {
      isValue = char === '=' && isNamed
      isNamed = char !== '/'
      continue
    }
    if (char === '"' || char === "'") {
      i = html.indexOf(char, i + 1)
      if (i < 0) return undefined
    } else {
      while (i + 1 < html.length && !/[\t\n\f\r >]/.test(html[i + 1])) i++
      // The slash in `width=5/>` is of the value.
      if (html[i + 1] === '>') return { end: i + 2, isClosed: false }
    }
    isNamed = false
    isValue = false
  }

  return undefined
}

/**
 * The tag, the comment or the like that begins with the `<` at `at`: where it
 * ends and, of a tag, its name. Without a name it is nothing to be marked.
 */
function partAt(html, at) {
  if (html.startsWith('<!--', at)) {
    // `<!-->` and `<!--->` are whole.
    const [short] = /^-?>/.exec(html.slice(at + 4, at + 6)) ?? []

    return { end: short ? at + 4 + short.length : after(html, /--!?>/g, at + 4) }
  }

  const isEnd = html[at + 1] === '/'

  NAME.lastIndex = at + (isEnd ? 2 : 1)

  const [name] = NAME.exec(html) ?? []

  if (name === undefined) {
    return /[!?/]/.test(html[at + 1] ?? '')
      ? { end: after(html, />/g, at + 1) }
      : { end: at + 1 }
  }

  const nameEnd = NAME.lastIndex
  const found = endOf(html, nameEnd)

  return found
    ? { ...found, name: name.toLowerCase(), nameEnd, isEnd }
    : { end: html.length }
}

/** Where the drawing ends that began before `at`. */
function drawingEnd(html, at) {
  let depth = 1

  while (depth > 0) {
    const next = html.indexOf('<', at)

    if (next < 0) return html.length
    if (html.startsWith('<![CDATA[', next)) {
      at = after(html, /\]\]>/g, next)
      continue
    }

    const { end, name, isEnd, isClosed } = partAt(html, next)

    if (name === 'svg' && !isClosed) depth += isEnd ? -1 : 1
    at = end
  }

  return at
}

/**
 * The page with the mark on every start tag, save for those in a drawing: the
 * parser would take what is in one for something else than it is.
 */
export function marked(html) {
  let page = ''
  let told = 0

  for (let at = html.indexOf('<'); at >= 0; at = html.indexOf('<', at)) {
    const { end, name, nameEnd, isEnd, isClosed } = partAt(html, at)

    if (name !== undefined && !isEnd) {
      page += `${html.slice(told, nameEnd)} ${AT}="${at}"`
      told = nameEnd
    }

    if (name === 'svg' && !isEnd && !isClosed) at = drawingEnd(html, end)
    else if (!isEnd && RAW.test(name)) {
      // Up to its end tag, which is a tag like any other.
      const close = new RegExp(`(?=</${name}[\\t\\n\\f\\r />])`, 'gi')

      at = after(html, close, end)
    } else at = end
  }

  return page + html.slice(told)
}
