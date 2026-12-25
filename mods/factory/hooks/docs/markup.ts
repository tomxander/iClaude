import type { PieceStyle } from '../../types'

/** An attribute of a tag, and where in the file it and its value stand. */
export type Attribute = {
  name: string
  value: string // as a browser reads it
  span: Span
  inner?: Span // of the value, its quotes left out; none without one
  quote: '"' | "'" | ''
}

/** An element of a mockup, as its file has it. */
export type Element = {
  at: number // of its tag's `<`
  tag: string
  attributes: Attribute[]
  open: number // where its start tag ends
  inner: Span // what it holds, up to its end
  parent?: Element
  classes: string[]
  state?: string // the `data-state` of its section
}

type Span = [from: number, to: number]

/** What stood at a place of a text, and what stands there after a change. */
export type Splice = { at: number; was: string; is: string }

const VOID = new Set(
  'area base br col embed hr img input link meta param source track wbr'.split(
    ' ',
  ),
)

/** Elements whose content is text and no markup. */
const TEXT_ONLY = new Set(
  'style script textarea title xmp iframe noembed noframes'.split(' '),
)

/** What a browser holds together: an end tag from inside ends none of these. */
const SPECIAL = new Set(
  `address article aside blockquote body button caption center dd details dialog
  dir div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 head
  header hgroup html li main menu nav ol p pre search section select summary
  table tbody td template tfoot th thead tr ul`.split(/\s+/),
)

/** Tags that end a paragraph that is open. */
const BLOCKS = new Set(
  `address article aside blockquote center dd details dialog dir div dl dt
  fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr li
  main menu nav ol p pre search section summary table ul`.split(/\s+/),
)

const setOf = (names: string) => new Set(names.split(' '))

const TABLE = setOf('table template')

const but = (names: string) => {
  const left = setOf(names)

  return new Set([...SPECIAL].filter(each => !left.has(each)))
}

const inTable = setOf('td th tr tbody thead tfoot')

/** What a tag ends that is open still, and what it does not reach out of. */
const ENDS: Record<string, [ends: Set<string>, within: Set<string>]> = {
  li: [setOf('li'), but('address div p')],
  dt: [setOf('dt dd'), but('address div p')],
  dd: [setOf('dt dd'), but('address div p')],
  option: [setOf('option'), setOf('select optgroup datalist')],
  optgroup: [setOf('option optgroup'), setOf('select')],
  td: [setOf('td th'), setOf('tr table template')],
  th: [setOf('td th'), setOf('tr table template')],
  tr: [setOf('td th tr'), TABLE],
  tbody: [inTable, TABLE],
  thead: [inTable, TABLE],
  tfoot: [inTable, TABLE],
  body: [setOf('head'), setOf('html')],
}

/** What an end tag does not reach out of. */
const SCOPE = setOf('caption html table td th template')

/** And a tag that ends a paragraph, which a button may be in. */
const PARAGRAPH = new Set([...SCOPE, 'button'])

const SPACE = /[\t\n\f\r ]/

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

/** The attributes from `at` on, and where the tag they are of ends. */
function attributesAt(html: string, at: number) {
  const attributes: Attribute[] = []
  let i = at

  const skipSpace = () => {
    while (i < html.length && SPACE.test(html[i]!)) i++
  }

  for (;;) {
    while (i < html.length && (SPACE.test(html[i]!) || html[i] === '/')) i++
    if (i >= html.length) return { attributes, end: html.length, isCut: true }
    if (html[i] === '>') {
      return { attributes, end: i + 1, isClosed: html[i - 1] === '/' }
    }

    const start = i++

    // A name may begin with `=`, and ends before the next one.
    while (i < html.length && !/[\t\n\f\r />=]/.test(html[i]!)) i++

    const name = html.slice(start, i).toLowerCase()
    const nameEnd = i

    skipSpace()
    if (html[i] !== '=') {
      attributes.push({ name, value: '', span: [start, nameEnd], quote: '' })
      continue
    }

    i++
    skipSpace()

    const quote = html[i] === '"' || html[i] === "'" ? (html[i] as '"') : ''

    if (quote) i++

    const from = i

    while (
      i < html.length &&
      (quote ? html[i] !== quote : !/[\t\n\f\r >]/.test(html[i]!))
    ) {
      i++
    }

    const to = i

    if (quote) i++
    attributes.push({
      name,
      value: decoded(html.slice(from, to)),
      span: [start, i],
      inner: [from, to],
      quote,
    })
  }
}

/** Where the drawing whose tag ended at `from` ends, and its end tag starts. */
function drawingEnd(html: string, from: number): Span {
  let depth = 1
  let i = from

  for (;;) {
    i = html.indexOf('<', i)
    if (i < 0) return [html.length, html.length]
    if (html.startsWith('<!--', i)) {
      i = commentEnd(html, i)
      continue
    }

    const found = /^<(\/?)([a-z][^\t\n\f\r />]*)/i.exec(html.slice(i, i + 80))

    if (!found) {
      i++
      continue
    }

    const { end, isClosed } = attributesAt(html, i + found[0].length)

    if (found[2]!.toLowerCase() === 'svg') {
      if (found[1]) depth--
      else if (!isClosed) depth++
      if (depth === 0) return [i, end]
    }
    i = end
  }
}

/** Where the text that `tag` holds ends. */
function textEnd(html: string, tag: string, from: number): number {
  const close = new RegExp(`</${tag}(?=[\\s/>])`, 'gi')

  close.lastIndex = from

  return close.exec(html)?.index ?? html.length
}

/**
 * The elements of a mockup in the order of their tags, as a browser nests
 * them: forgiving, for a file is what it is. Of a drawing there is only its
 * `<svg>`, for what is in it is no part of the page to be changed.
 */
export function elementsIn(html: string): Element[] {
  const all: Element[] = []
  const open: Element[] = []
  let i = 0

  /** Ends the open elements from the `from`th on, for what starts at `at`. */
  const endFrom = (from: number, at: number) => {
    for (const each of open.splice(from)) each.inner[1] = at
  }
  /** The innermost open one of `names`, looked for no further than `within`. */
  const reach = (names: Set<string>, within: Set<string>) => {
    for (let at = open.length - 1; at >= 0; at--) {
      if (names.has(open[at]!.tag)) return at
      if (within.has(open[at]!.tag)) return -1
    }

    return -1
  }
  const endOpen = (names: Set<string>, within: Set<string>, at: number) => {
    // A new row ends the cell, and then the row it was in.
    for (let from; (from = reach(names, within)) >= 0; ) endFrom(from, at)
  }
  const endBy = (tag: string, at: number) => {
    if (BLOCKS.has(tag)) endOpen(setOf('p'), PARAGRAPH, at)

    const [ends, within] = (Object.hasOwn(ENDS, tag) && ENDS[tag]) || []

    if (ends && within) endOpen(ends, within, at)
    if (/^h[1-6]$/.test(tag) && /^h[1-6]$/.test(open.at(-1)?.tag ?? '')) {
      endFrom(open.length - 1, at)
    }
    if (tag === 'button') endOpen(setOf('button'), setOf('table td th'), at)
    if (tag === 'a') endOpen(setOf('a'), SCOPE, at)
  }

  for (;;) {
    const at = html.indexOf('<', i)

    if (at < 0) break
    if (html.startsWith('<!--', at)) {
      i = commentEnd(html, at)
      continue
    }

    const isEnd = html[at + 1] === '/'
    let end = at + (isEnd ? 2 : 1)

    if (!/[a-z]/i.test(html[end] ?? '')) {
      // `<!doctype`, `<?…` and `</3` run to the next `>`; all else is text.
      const isMarkup = isEnd || /[!?]/.test(html[end] ?? '')
      const close = isMarkup ? html.indexOf('>', at) : at

      i = close < 0 ? html.length : close + 1
      continue
    }

    const start = end

    while (end < html.length && !/[\t\n\f\r />]/.test(html[end]!)) end++

    const tag = html.slice(start, end).toLowerCase()
    const read = attributesAt(html, end)

    i = read.end
    if (read.isCut) break // a browser drops a tag that the file ends in

    if (isEnd) {
      const isInline = !SPECIAL.has(tag)
      const within = isInline
        ? SPECIAL
        : /^(table|tr|td|th|tbody|thead|tfoot)$/.test(tag)
          ? new Set([...TABLE].filter(each => each !== tag))
          : new Set([...SCOPE, ...(tag === 'li' ? ['ul', 'ol'] : [])])
      const from = reach(new Set([tag]), within)

      if (from >= 0) endFrom(from, at)
      continue
    }

    endBy(tag, at)

    const parent = open.at(-1)
    const valueOf = (name: string) =>
      read.attributes.find(each => each.name === name)?.value
    const state =
      (tag === 'section' ? valueOf('data-state') : undefined) ?? parent?.state
    const element: Element = {
      at,
      tag,
      attributes: read.attributes,
      open: i,
      inner: [i, i],
      classes: (valueOf('class') ?? '').split(/\s+/).filter(Boolean),
      ...(parent && { parent }),
      ...(state !== undefined && { state }),
    }

    all.push(element)

    if (tag === 'svg') {
      if (read.isClosed) continue

      const [to, after] = drawingEnd(html, i)

      element.inner = [i, to]
      i = after
    } else if (TEXT_ONLY.has(tag)) {
      // Its end tag is read next, and ends it if it is there.
      i = textEnd(html, tag, i)
      open.push(element)
    } else if (!VOID.has(tag)) {
      open.push(element)
    }
  }

  endFrom(0, html.length)

  return all
}

/** Classes that say how something is just now, and not what it is. */
const isOfState = (name: string) =>
  /^(is|has)-|^(active|selected|current|aria-current)$/.test(name)

const kindOf = ({ classes }: Element) =>
  [...new Set(classes.filter(name => !isOfState(name)))].sort().join(' ')

/** What holds the page or one of its states; a section in one is a part. */
const isFrame = ({ tag, attributes }: Element) =>
  tag === 'html' ||
  tag === 'body' ||
  (tag === 'section' && attributes.some(({ name }) => name === 'data-state'))

/** What names nothing to be changed, or holds the page. */
const isNoPart = (element: Element) =>
  isFrame(element) ||
  /^(head|meta|link|title|style|script|base|template)$/.test(element.tag)

/**
 * What tells an element from those that are not like it: its tag and classes,
 * and where it has none, those it is in, up to the first with a class or the
 * frame of the page. A file may leave the `<body>` out, so that does not count.
 */
function likenessOf(element: Element): string {
  const parts: string[] = []

  for (let each: Element | undefined = element; each; each = each.parent) {
    if (each.tag === 'html' || each.tag === 'body') break

    const kind = kindOf(each)

    parts.push(`${each.tag}.${kind}`)
    if (kind !== '' || isFrame(each)) break
  }

  return parts.join('<')
}

/**
 * The elements like `one`, itself among them, of its own file or another: what
 * is meant to look the same looks the same on every screen.
 */
export function alike(elements: Element[], one: Element): Element[] {
  if (isNoPart(one)) return []

  const likeness = likenessOf(one)

  return elements.filter(
    each => each.tag === one.tag && likenessOf(each) === likeness,
  )
}

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0',
  ndash: '–', mdash: '—', hellip: '…', middot: '·', bull: '•', times: '×',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»',
  euro: '€', pound: '£', yen: '¥', cent: '¢', copy: '©', reg: '®', trade: '™',
  deg: '°', larr: '←', rarr: '→', uarr: '↑', darr: '↓', check: '✓',
  shy: '\u00ad', frac12: '½', frac14: '¼', frac34: '¾',
}

/** Text with its character references read; one that is not known stays. */
const decoded = (text: string) =>
  text.replace(
    /&(?:#x([\da-f]+)|#(\d+)|([a-z][a-z\d]*));?/gi,
    (whole, hex?: string, decimal?: string, name?: string) => {
      if (name !== undefined) {
        return Object.hasOwn(NAMED, name) ? NAMED[name]! : whole
      }

      const code = hex === undefined ? Number(decimal) : parseInt(hex, 16)

      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole
    },
  )

const COMMENTS = /<!--[\s\S]*?(?:-->|$)/g

/** What an element holds in words, those of the elements in it too. */
export const wordsIn = (html: string, { inner }: Element): string =>
  decoded(
    html
      .slice(...inner)
      .replace(COMMENTS, '')
      .replace(/<(?:"[^"]*"|'[^']*'|[^>"'])*>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim()

/** Whether it holds words alone, which can then be other words. */
const holdsWords = (html: string, { tag, open, inner }: Element) =>
  !VOID.has(tag) &&
  tag !== 'svg' &&
  !/^(?:style|script|title|iframe|xmp|noembed|noframes)$/.test(tag) &&
  (tag === 'textarea' ||
    !/<[a-z]/i.test(html.slice(open, inner[1]).replace(COMMENTS, '')))

/**
 * Where the words of an element stand, blanks around them included: all that
 * is in it, or the one run of text beside an icon. Undefined for none or more.
 */
function wordsAt(html: string, element: Element): Splice['at'][] | undefined {
  const { tag, open, inner } = element

  if (holdsWords(html, element)) return inner
  if (VOID.has(tag) || tag === 'svg') return undefined

  const text = html.slice(open, inner[1])

  if (/<(?:style|script|title|textarea|select|iframe|xmp)\b/i.test(text)) {
    return undefined
  }

  const runs = [
    ...text.matchAll(
      /<!--[\s\S]*?(?:-->|$)|<(?:"[^"]*"|'[^']*'|[^>"'])*>|[^<]+/g,
    ),
  ].filter(([run]) => !run.startsWith('<') && decoded(run).trim() !== '')
  const [only] = runs

  return only && runs.length === 1
    ? [open + only.index, open + only.index + only[0].length]
    : undefined
}

/** The words an element has that can be other words; undefined without. */
export function wordsOf(html: string, element: Element): string | undefined {
  const [from, to] = wordsAt(html, element) ?? []

  return from === undefined || to === undefined
    ? undefined
    : decoded(html.slice(from, to)).replace(/\s+/g, ' ').trim()
}

/** Whether its own `style` hides it. */
export const isHiddenByHand = ({ attributes }: Element): boolean =>
  declarationsIn(
    attributes.find(({ name }) => name === 'style')?.value ?? '',
  ).some(isHiding)

/**
 * Gives an element other words; undefined where it holds more than words. The
 * blanks around them, which lay the file out, stay.
 */
export function setWords(
  html: string,
  element: Element,
  words: string,
): Splice[] | undefined {
  const [from, to] = wordsAt(html, element) ?? []

  if (from === undefined || to === undefined) return undefined

  const text = html.slice(from, to)
  const was = text.trim()
  const at = from + (was === '' ? 0 : text.indexOf(was))
  const is = words
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

  return was === is ? [] : [{ at, was, is }]
}

type Declaration = { property: string; value: string; text: string }

/** The declarations of a `style`, each as it is written. */
function declarationsIn(style: string): Declaration[] {
  const found: Declaration[] = []
  const pieces =
    /(?:\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\])*"?|'(?:\\[\s\S]|[^'\\])*'?|\((?:[^()"']|"[^"]*"|'[^']*'|\([^()]*\))*\)|\\[\s\S]|[^;])+/g

  for (const [piece] of style.matchAll(pieces)) {
    const text = piece.trim()
    const bare = text.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ' ')
    const colon = bare.indexOf(':')

    if (text === '') continue
    found.push({
      property: bare.slice(0, Math.max(colon, 0)).trim().toLowerCase(),
      value: bare.slice(colon + 1).trim().toLowerCase(),
      text,
    })
  }

  return found
}

type Look = Exclude<keyof PieceStyle, 'isHidden'>

/** The property each is set by, and every other way of writing the same. */
const PROPERTIES: Record<Look, [property: string, others: RegExp]> = {
  fill: ['background', /^background-color$/],
  ink: ['color', /^$/],
  size: ['font-size', /^$/],
  weight: ['font-weight', /^$/],
  align: ['text-align', /^$/],
  padding: ['padding', /^padding-/],
  gap: ['gap', /^(?:row|column|grid|grid-row|grid-column)-gap$/],
  radius: ['border-radius', /^border-(?:[a-z]+-[a-z]+)-radius$/],
}

const LOOKS = Object.keys(PROPERTIES) as Look[]

const isHiding = ({ property, value }: Declaration) =>
  property === 'display' && /^none\b/.test(value)

/**
 * The `style` with each thing asked for set, or taken out where it is `null`;
 * what is set comes last, for it to hold over a shorthand that stays.
 */
function restyled(style: string, wanted: PieceStyle): string {
  const asked = LOOKS.filter(look => wanted[look] !== undefined)
  const kept = declarationsIn(style).filter(declaration => {
    if (wanted.isHidden !== undefined && isHiding(declaration)) return false

    return !asked.some(look => {
      const [property, others] = PROPERTIES[look]

      return (
        declaration.property === property || others.test(declaration.property)
      )
    })
  })
  const set = asked.flatMap(look => {
    const value = wanted[look]

    if (value === null) return []

    const isToken = typeof value === 'string' && value.startsWith('--')

    return `${PROPERTIES[look][0]}: ${isToken ? `var(${value})` : value}`
  })

  return [
    ...kept.map(({ text }) => text),
    ...set,
    ...(wanted.isHidden ? ['display: none !important'] : []),
  ].join('; ')
}

/** Whether a `style` says all that is asked for already. */
const isSaid = (style: string, next: string) =>
  JSON.stringify(declarationsIn(style)) ===
  JSON.stringify(declarationsIn(next))

/** Gives an element the look asked for, by the `style` of its tag. */
export function setStyle(
  html: string,
  element: Element,
  style: PieceStyle,
): Splice[] {
  const attribute = element.attributes.find(({ name }) => name === 'style')
  const next = restyled(attribute?.value ?? '', style)

  if (isSaid(attribute?.value ?? '', next)) return []

  const quote = attribute?.quote || '"'
  const value = next
    .replace(/&/g, '&amp;')
    .replaceAll(quote, quote === '"' ? '&quot;' : '&#39;')
  const splice = (from: number, to: number, is: string): Splice[] => [
    { at: from, was: html.slice(from, to), is },
  ]

  if (!attribute) {
    // Right after the tag's name, where nothing can run into it.
    const at = element.at + 1 + element.tag.length

    return splice(at, at, ` style="${value}"`)
  }

  const [from, to] = attribute.span

  if (next === '') {
    // Between two attributes that stand close, as in `a="…"style="…"b`, the
    // blank before it stays, for them not to become one.
    const isApart = /^[\s>]/.test(html.slice(to, to + 1))

    return splice(isApart ? html.slice(0, from).trimEnd().length : from, to, '')
  }
  if (attribute.inner && attribute.quote) {
    return splice(...attribute.inner, value)
  }

  return splice(from, to, `style="${value}"`)
}

/**
 * The text with each change made, their places being those before any; or
 * undefined where it does not hold what was there.
 */
export function apply(text: string, splices: Splice[]): string | undefined {
  const parts: string[] = []
  let from = 0

  for (const { at, was, is } of splices.toSorted((a, b) => a.at - b.at)) {
    if (at < from || !text.startsWith(was, at)) return undefined
    parts.push(text.slice(from, at), is)
    from = at + was.length
  }

  return [...parts, text.slice(from)].join('')
}

/** What takes the same changes back, in the text they made. */
export function reversed(splices: Splice[]): Splice[] {
  let moved = 0

  return splices
    .toSorted((a, b) => a.at - b.at)
    .map(({ at, was, is }) => {
      const back = { at: at + moved, was: is, is: was }

      moved += is.length - was.length

      return back
    })
}

/** Where what stood at `at` stands once the changes are made. */
export const movedTo = (splices: Splice[], at: number): number =>
  splices
    .filter(splice => splice.at + splice.was.length <= at)
    .reduce((to, { was, is }) => to + is.length - was.length, at)
