import { plain } from '../guide/unseen'

export type Token = { name: string; group: string; value: string }

/** Where a piece of the file starts and ends. */
type Span = [start: number, end: number]

const NAME = /^--(color|font|text|space|radius|shadow|motion)-[\w-]+$/

/** The same text with comments as spaces, so every offset still holds. */
const withoutComments = (css: string) =>
  css.replace(
    /("(?:\\[\s\S]|[^"\\\n])*"?|'(?:\\[\s\S]|[^'\\\n])*'?)|\/\*[\s\S]*?(?:\*\/|$)/g,
    (found, string: string | undefined) => string ?? found.replace(/./g, ' '),
  )

/**
 * Walks CSS outside its strings: calls `at` for each character with the depth
 * of brackets it is at, and tells whether every string, bracket and brace is
 * closed, and closed once.
 */
function walk(
  css: string,
  at: (char: string, i: number, depth: number) => void,
) {
  let quote = ''
  let depth = 0
  let braces = 0
  let paired = true

  for (let i = 0; i < css.length; i++) {
    const char = css[i]!

    if (char === '\\') {
      if (++i === css.length) return false
    } else if (quote && (char === '\n' || char === '\r')) {
      // A string cannot run on to the next line.
      quote = ''
      paired = false
    } else if (quote) {
      if (char === quote) quote = ''
    } else if (char === '"' || char === "'") {
      quote = char
    } else {
      if (char === '(' || char === '[') depth++
      if (char === ')' || char === ']') depth--
      if (char === '{') braces++
      if (char === '}') braces--
      if (depth < 0 || braces < 0) paired = false
      at(char, i, depth)
    }
  }

  return paired && quote === '' && depth === 0 && braces === 0
}

/** The top-level blocks of `css`: each one's braces. */
function blocksOf(css: string) {
  const blocks: Span[] = []
  let open = 0
  let braces = 0

  walk(css, (char, i) => {
    if (char === '{' && braces++ === 0) open = i
    if (char === '}' && braces > 0 && --braces === 0) blocks.push([open, i])
  })

  if (braces > 0) blocks.push([open, css.length])

  return blocks
}

/** The declarations between two offsets, split at `;`. */
function declarationsIn(css: string, [from, to]: Span) {
  const spans: Span[] = []
  let start = from

  walk(css.slice(from, to), (char, i, depth) => {
    if (char === ';' && depth === 0) {
      spans.push([start, from + i])
      start = from + i + 1
    }
  })
  spans.push([start, to])

  return spans.filter(([a, b]) => css.slice(a, b).trim() !== '')
}

/** Finds the `:root` block and each declaration in it, with its value's span. */
function read(css: string) {
  const masked = withoutComments(css)
  const problems: string[] = []
  const declared: { name: string; value: Span }[] = []
  let outside = masked
  let root: Span | undefined

  for (const [open, close] of blocksOf(masked)) {
    const before = masked.slice(0, open)
    const at = /(?:^|[\s;}]):root\s*$/.exec(before)

    if (at && !root) {
      root = [open + 1, close]
      const start = before.lastIndexOf(':root')
      outside =
        outside.slice(0, start) +
        ' '.repeat(close + 1 - start) +
        outside.slice(close + 1)
    }
  }

  if (!root) {
    return { declared, problems: ['tokens.css has no :root block.'] }
  }

  if (outside.trim() !== '') {
    problems.push(
      `tokens.css may hold one :root block and nothing else, but also has "${outside.trim().slice(0, 40)}".`,
    )
  }

  const declarations = declarationsIn(masked, root)

  if (!walk(masked, () => {})) {
    const open = declarations
      .map(span => masked.slice(...span).trim())
      .find(declaration => !walk(declaration, () => {}))

    problems.push(
      open === undefined
        ? 'tokens.css has a { or } without its pair; close the :root block with one }.'
        : `tokens.css: "${open.slice(0, 40)}" has a quote or bracket that is not closed; give each one its pair.`,
    )
  }

  for (const [from, to] of declarations) {
    const found = /^\s*(--[\w-]+)\s*:\s*/.exec(masked.slice(from, to))
    const name = found?.[1]

    if (!found || !NAME.test(name!)) {
      problems.push(
        `tokens.css: "${name ?? masked.slice(from, to).trim()}" is not a token; name it --color-*, --font-*, --text-*, --space-*, --radius-*, --shadow-* or --motion-*.`,
      )
      continue
    }

    const start = from + found[0].length
    const end = start + masked.slice(start, to).trimEnd().length

    declared.push({ name: name!, value: [start, end] })
  }

  return { declared, problems }
}

/** Reads `tokens.css`. A value is kept as written, `var()` and all. */
export function parseTokens(css: string): {
  tokens: Token[]
  problems: string[]
} {
  const { declared, problems } = read(css)
  const tokens: Token[] = []

  for (const { name, value } of declared) {
    const token = {
      name,
      group: NAME.exec(name)![1]!,
      value: css.slice(...value),
    }

    if (token.value === '') {
      problems.push(`tokens.css: "${name}" has no value.`)
    }

    if (tokens.some(other => other.name === name)) {
      problems.push(`tokens.css: "${name}" is declared twice; keep one.`)
    }

    tokens.push(token)
  }

  return { tokens, problems }
}

/** Longer than that it is no use told in a word or two, but an account. */
const LONGEST_NOTE = 160

/**
 * What the file says each token is for: the comment behind it on its line,
 * where that is plain words.
 */
export function notesIn(css: string): Map<string, string> {
  const notes = new Map<string, string>()

  for (const { name, value } of read(css).declared) {
    const [, text = ''] =
      /^[ \t]*;?[ \t]*\/\*([^\n]*?)\*\//.exec(css.slice(value[1])) ?? []
    const said = plain(text).replace(/\s+/g, ' ').trim()

    notes.delete(name)
    if (
      /\p{L}/u.test(said) &&
      said.length <= LONGEST_NOTE &&
      !/[{}<>`=]|--|\w\(|#[\da-f]{3}/i.test(said)
    ) {
      notes.set(name, said.charAt(0).toUpperCase() + said.slice(1))
    }
  }

  return notes
}

/** Whether `value` stays inside its own declaration. */
const staysPut = (value: string) =>
  value.trim() !== '' && !/[;{}]|\/\*|\*\//.test(value) && walk(value, () => {})

/**
 * A value as one line without its comments, to be read and typed; what is in
 * quotes stays as it is.
 */
export const inOneLine = (value: string): string =>
  withoutComments(value)
    .replace(
      /("(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*')|\s+(?=,)|\s+/g,
      (space, string: string | undefined, at: number, all: string) =>
        string ?? (all[at + space.length] === ',' ? '' : ' '),
    )
    .trim()

/** The file with the value's own bytes replaced, whatever they are. */
function replaced(css: string, name: string, value: string): string {
  const found = read(css).declared.findLast(token => token.name === name)

  if (!found) throw new Error(`tokens.css has no token ${name}.`)

  const [start, end] = found.value

  return css.slice(0, start) + value + css.slice(end)
}

/** `tokens.css` with one token's value replaced and every other byte kept. */
export function setToken(css: string, name: string, value: string): string {
  if (!staysPut(value)) {
    throw new Error(
      `tokens.css: ${name} cannot be "${value}"; a value has no ; { } or comment marks, and closes its quotes and brackets.`,
    )
  }

  return replaced(css, name, value)
}

/**
 * The same with a value the file had before, comments and all: it has to read
 * as just that value again, and everything else as it does now.
 */
export function restoreToken(css: string, name: string, value: string): string {
  const next = replaced(css, name, value)
  const expected = read(css).declared.map(token => token.name)
  const at = expected.lastIndexOf(name)
  const { declared, problems } = read(next)
  const isSame =
    value !== '' &&
    problems.length <= read(css).problems.length &&
    declared.length === expected.length &&
    declared.every(
      ({ name: each, value: span }, i) =>
        each === expected[i] && (i !== at || next.slice(...span) === value),
    )

  if (!isSame) {
    throw new Error(`tokens.css: ${name} cannot have "${value}" again.`)
  }

  return next
}
