import { describe, expect, test } from 'claude-code/testing'

import { inOneLine, parseTokens, restoreToken, setToken } from '../../hooks/docs/tokens'

const CSS = [
  '/* the :root { } of the app */',
  ':root {',
  '  --color-ink: #111; /* --color-old: red; */',
  "  --font-body: 'A; B', serif;",
  '  --color-line: var(--color-ink)',
  '}',
  '',
].join('\r\n')

describe('tokens.css', () => {
  test('reads each token with its group and raw text', () => {
    const read = parseTokens(CSS)

    expect(read.problems).toEqual([])
    expect(read.tokens).toEqual([
      { name: '--color-ink', group: 'color', value: '#111' },
      { name: '--font-body', group: 'font', value: "'A; B', serif" },
      { name: '--color-line', group: 'color', value: 'var(--color-ink)' },
    ])
  })

  test('names what is not a token', () => {
    const read = parseTokens(':root{--size-a: 1px; color: red}\nbody{margin:0}')

    expect(read.problems.length).toBe(3)
    expect(read.problems.join(' ')).toMatch(/"body\{margin:0\}"/)
    expect(read.problems.join(' ')).toMatch(/"--size-a"/)
    expect(read.problems.join(' ')).toMatch(/"color: red"/)
  })

  test('no :root block, a second one, a repeat and an empty value', () => {
    expect(parseTokens('').problems[0]).toMatch(/no :root block/)
    expect(parseTokens(':root{} :root{}').problems[0]).toMatch(/":root\{\}"/)
    expect(
      parseTokens(':root{--space-1: 1px; --space-1: 2px}').problems[0],
    ).toMatch(/"--space-1" is declared twice/)
    expect(parseTokens(':root{--space-1:}').problems[0]).toMatch(/no value/)
  })

  test('setting a token keeps every other byte', () => {
    expect(
      setToken(
        ':root{--color-ink: #111; --space-2: 8px}',
        '--color-ink',
        '#222',
      ),
    ).toBe(':root{--color-ink: #222; --space-2: 8px}')
    expect(setToken(CSS, '--color-ink', '#222')).toBe(
      CSS.replace('#111', '#222'),
    )
    expect(setToken(CSS, '--color-line', 'red')).toBe(
      CSS.replace('var(--color-ink)', 'red'),
    )
  })

  test('a value that would break the file is refused', () => {
    for (const value of ['a;b', 'a{', '}', 'x */', '/* x', '"a', 'rgb(1', '']) {
      expect(() => setToken(CSS, '--color-ink', value)).toThrow(/--color-ink/)
    }
  })

  test('a token that is not there is refused', () => {
    expect(() => setToken(CSS, '--color-old', 'red')).toThrow(/--color-old/)
  })

  test('what stood there is put back to the byte, comments and lines and all', () => {
    const value = '0 1px 2px #0002 /* near; } */,\n    0 8px 24px #0003 /* far */'
    const css = `:root{--shadow-a: ${value}; --space-1: 2px}`
    const { value: was } = parseTokens(css).tokens[0]!
    expect(restoreToken(setToken(css, '--shadow-a', 'none'), '--shadow-a', was)).toBe(css)
    // Never more than the one value.
    for (const bad of ['red; --space-1: 9px', 'red}', '/* open', '']) {
      expect(() => restoreToken(css, '--shadow-a', bad)).toThrow(/--shadow-a/)
    }
  })

  test('a value reads as one line, what is in quotes as it is', () => {
    expect(inOneLine('0 1px 2px #0002 /* near */,\n    0 8px  24px #0003')).toBe(
      '0 1px 2px #0002, 0 8px 24px #0003',
    )
    expect(inOneLine('"A  B",\r\n\tserif')).toBe('"A  B", serif')
  })

  test('what is never closed is reported', () => {
    expect(parseTokens(':root{--color-a:#000;').problems).toEqual([
      'tokens.css has a { or } without its pair; close the :root block with one }.',
    ])
    expect(
      parseTokens(':root{--color-a:rgb(0 0 0; --color-b:#111;}').problems[0],
    ).toMatch(/"--color-a:rgb\(0 0 0; --color-b:#111;" .*not closed/)
    for (const css of [
      ':root{--font-a:"x;}',
      ':root{--font-a:"x;\n--font-b:y";}',
      ':root{--color-a:#000);}',
      ':root{--color-a:#000;}}',
    ]) {
      expect(parseTokens(css).problems.length > 0).toBe(true)
    }
  })
})
