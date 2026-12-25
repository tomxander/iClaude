/**
 * What in a mockup would run code, show another page inside it, or move the
 * page on by itself. The factory's own browser lets none of that happen, but
 * the person's does, when they open the file: so a page that has any of it is
 * not what they were shown, and is refused.
 */

const RUNS_NO_CODE = 'A mockup runs no code'

const ONE_PAGE =
  'A mockup is one page with nothing embedded: draw what it shows in the page itself.'

const READ_OTHERWISE = 'which a browser reads otherwise than the factory does'

/** Elements refused wherever their name stands as a tag, and why. */
const ELEMENTS: Record<string, string> = {
  script: `. ${RUNS_NO_CODE}: take it out, and show each look as its own <section data-state>.`,
  iframe: `. ${ONE_PAGE}`,
  frame: `. ${ONE_PAGE}`,
  frameset: `. ${ONE_PAGE}`,
  object: `. ${ONE_PAGE}`,
  embed: `. ${ONE_PAGE}`,
  applet: `. ${ONE_PAGE}`,
  portal: `. ${ONE_PAGE}`,
  base: ', which changes where every link and file of the page leads: take it out.',
  // With scripts on, what is in these is text; with them off, it is the page.
  noscript: `, ${READ_OTHERWISE}: take it out.`,
  xmp: `, ${READ_OTHERWISE}: take it out.`,
  noembed: `, ${READ_OTHERWISE}: take it out.`,
  noframes: `, ${READ_OTHERWISE}: take it out.`,
  plaintext: `, ${READ_OTHERWISE}: take it out.`,
}

/** A refused name where a tag begins, whatever stands around it. */
const ELEMENT = new RegExp(
  `<(${Object.keys(ELEMENTS).join('|')})(?=[\\s/>]|$)`,
  'gi',
)

/** Elements whose content is text and no markup, outside a drawing. */
const TEXT_ONLY = /^(?:style|textarea|title)$/

/** Attributes that hold an address, or a value that becomes one. */
const ADDRESS =
  /^(?:href|xlink:href|src|action|formaction|data|poster|background|ping|cite|codebase|manifest|to|from|by|values)$/

const an = (name: string) => (/^[aeio]/.test(name) ? 'an' : 'a')

type Tag = { name: string; attributes: [name: string, value?: string][] }

/** Where a comment that starts at `at` ends, as a browser reads it. */
function commentEnd(html: string, at: number): number {
  const inner = at + 4

  if (html.startsWith('>', inner)) return inner + 1
  if (html.startsWith('->', inner)) return inner + 2

  const end = /--!?>/g

  end.lastIndex = inner

  const found = end.exec(html)

  return found ? found.index + found[0].length : html.length
}

/**
 * Every tag of the text, as a browser splits it. A browser takes the content
 * of a style, a field and a title for text in a page and for markup in a
 * drawing, and which holds can't be told without building the page, so the
 * caller asks both ways: `isTextKept` is the page's.
 */
function tagsIn(html: string, isTextKept: boolean): Tag[] {
  const tags: Tag[] = []
  const space = /[\t\n\f\r ]/
  let at = 0

  for (;;) {
    const open = html.indexOf('<', at)

    if (open < 0) return tags

    if (html.startsWith('<!--', open)) {
      at = commentEnd(html, open)
      continue
    }

    const isEnd = html[open + 1] === '/'
    const start = open + (isEnd ? 2 : 1)

    if (!/[a-z]/i.test(html[start] ?? '')) {
      // `<!doctype`, `<?…` and `</3` run to the next `>`; all else is text.
      const isMarkup = /[!?]/.test(html[open + 1] ?? '') || isEnd
      const close = isMarkup ? html.indexOf('>', open) : open

      at = close < 0 ? html.length : close + 1
      continue
    }

    let end = start

    while (end < html.length && !/[\t\n\f\r />]/.test(html[end]!)) end++

    const tag: Tag = { name: html.slice(start, end).toLowerCase(), attributes: [] }

    at = end
    for (;;) {
      while (at < html.length && (space.test(html[at]!) || html[at] === '/')) at++
      if (at >= html.length) break
      if (html[at] === '>') {
        at++
        break
      }

      // A name may begin with `=`, and ends before the next one.
      let nameEnd = at + 1

      while (nameEnd < html.length && !/[\t\n\f\r />=]/.test(html[nameEnd]!)) {
        nameEnd++
      }

      const name = html.slice(at, nameEnd).toLowerCase()

      at = nameEnd
      while (at < html.length && space.test(html[at]!)) at++
      if (html[at] !== '=') {
        tag.attributes.push([name])
        continue
      }

      at++
      while (at < html.length && space.test(html[at]!)) at++

      const quote = html[at]
      let valueEnd: number

      if (quote === '"' || quote === "'") {
        at++
        valueEnd = html.indexOf(quote, at)
        if (valueEnd < 0) valueEnd = html.length
      } else {
        valueEnd = at
        while (valueEnd < html.length && !/[\t\n\f\r >]/.test(html[valueEnd]!)) {
          valueEnd++
        }
      }

      tag.attributes.push([name, html.slice(at, valueEnd)])
      at = quote === '"' || quote === "'" ? valueEnd + 1 : valueEnd
    }

    if (!isEnd) tags.push(tag)

    if (!isEnd && isTextKept && TEXT_ONLY.test(tag.name)) {
      const close = new RegExp(`</${tag.name}(?=[\\s/>])`, 'gi')

      close.lastIndex = at

      const found = close.exec(html)

      at = found ? found.index : html.length
    }
  }
}

const NAMED: Record<string, string> = {
  colon: ':',
  tab: '\t',
  newline: '\n',
  amp: '&',
}

/** An attribute's value with its character references read. */
const decoded = (value: string) =>
  value.replace(
    /&(?:#x([\da-f]+)|#(\d+)|(colon|Tab|NewLine|amp));?/gi,
    (whole, hex?: string, decimal?: string, name?: string) => {
      if (name !== undefined) return NAMED[name.toLowerCase()] ?? whole

      const code = hex === undefined ? Number(decimal) : parseInt(hex, 16)

      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole
    },
  )

/** Whether an address runs code: a browser drops blanks and control characters first. */
const isCode = (address: string) =>
  // eslint-disable-next-line no-control-regex
  /(?:^|;)javascript:/i.test(decoded(address).replace(/[\u0000-\u0020]/g, ''))

function activeInTag({ name, attributes }: Tag): string[] {
  const found: string[] = []
  const valueOf = (asked: string) =>
    attributes.find(([each]) => each === asked)?.[1]

  if (
    name === 'meta' &&
    decoded(valueOf('http-equiv') ?? '').trim().toLowerCase() === 'refresh'
  ) {
    found.push(
      'has <meta http-equiv="refresh">, which moves the page on by itself: take it out.',
    )
  }

  for (const [attribute, value] of attributes) {
    if (value === undefined) continue

    if (/^on[a-z]/.test(attribute)) {
      found.push(
        `has the attribute ${attribute} on <${name}>. A browser runs what an attribute beginning with "on" holds, and a mockup runs no code: take it out, or name it otherwise.`,
      )
    } else if (attribute === 'srcdoc') {
      found.push(
        `sets srcdoc on <${name}>, which holds another page: take the attribute out.`,
      )
    } else if (ADDRESS.test(attribute) && isCode(value)) {
      found.push(
        `has a "javascript:" address in ${attribute} on <${name}>. Link to "#" or to another screen's file instead.`,
      )
    }
  }

  return found
}

/**
 * Why a mockup is not a still page, each reason once and to follow the file's
 * name; none where it is one. Plain text that only names such a thing, and a
 * `data-` attribute, are no reason.
 */
export function activeIn(html: string): string[] {
  const found: string[] = []

  for (const [, name] of html.matchAll(ELEMENT)) {
    const element = name!.toLowerCase()

    // The name is looked for wherever it stands, so the reason says where
    // else than in the page's own markup it may be, and how to write it there.
    found.push(
      `has ${an(element)} <${element}> element${ELEMENTS[element]} It counts in a comment, a field or an attribute too: write &lt;${element}&gt; there.`,
    )
  }

  if (/<!\[CDATA\[/i.test(html)) {
    found.push(
      `has "<![CDATA[", ${READ_OTHERWISE}: write the drawing without it.`,
    )
  }

  for (const isTextKept of [true, false]) {
    found.push(...tagsIn(html, isTextKept).flatMap(activeInTag))
  }

  return [...new Set(found)]
}
