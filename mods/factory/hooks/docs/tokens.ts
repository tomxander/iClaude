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
 * of parentheses it is at, and tells whether all of them and the strings close.
 */
function walk(
  css: string,
  at: (char: string, i: number, depth: number) => void,
) {
  let quote = ''
  let depth = 0

  for (let i = 0; i < css.length; i++) {
    const char = css[i]!

    if (char === '\\') {
      if (++i === css.length) return false
    } else if (quote) {
      if (char === quote) quote = ''
    } else if (char === '"' || char === "'") {
      quote = char
    } else {
      if (char === '(') depth++
      if (char === ')') depth--
      at(char, i, depth)
    }
  }

  return quote === '' && depth === 0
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

  for (const [from, to] of declarationsIn(masked, root)) {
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

/** Whether `value` stays inside its own declaration. */
const staysPut = (value: string) =>
  value.trim() !== '' && !/[;{}]|\/\*|\*\//.test(value) && walk(value, () => {})

/** `tokens.css` with one token's value replaced and every other byte kept. */
export function setToken(css: string, name: string, value: string): string {
  if (!staysPut(value)) {
    throw new Error(
      `tokens.css: ${name} cannot be "${value}"; a value has no ; { } or comment marks, and closes its quotes and brackets.`,
    )
  }

  const found = read(css).declared.findLast(token => token.name === name)

  if (!found) throw new Error(`tokens.css has no token ${name}.`)

  const [start, end] = found.value

  return css.slice(0, start) + value + css.slice(end)
}
