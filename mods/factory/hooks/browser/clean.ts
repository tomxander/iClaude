/** Attributes by name; one that is undefined is left out. */
export type Attributes = Record<string, string | number | undefined>

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
}

/** Text as XML takes it, without the characters XML has no place for. */
export const escaped = (text: string): string =>
  text
    .replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
    .replace(/[&<>"]/g, char => ENTITIES[char]!)

export function tag(name: string, attributes: Attributes, inner = ''): string {
  const written = Object.entries(attributes)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => ` ${key}="${escaped(String(value))}"`)
    .join('')

  return inner === ''
    ? `<${name}${written}/>`
    : `<${name}${written}>${inner}</${name}>`
}

const COLOUR =
  /^(#[\da-f]{3,8}|(rgba?|hsla?)\([\d\s.,%/a-z+-]*\)|[a-z]{3,30})$/i

/** A colour as it is, and nothing that is not plainly one. */
export const colourFrom = (value: unknown): string | undefined =>
  typeof value === 'string' && COLOUR.test(value.trim())
    ? value.trim()
    : undefined

/** What a drawing may be made of. All else goes, with what is in it. */
const SHAPES = new Set(
  'g svg path rect circle ellipse line polyline polygon text tspan defs linearGradient radialGradient stop clipPath mask pattern'.split(
    ' ',
  ),
)

const LOCAL = /^url\(\s*["']?#([\w.-]+)["']?\s*\)$/

const local = (value: string) => {
  const id = LOCAL.exec(value)?.[1]

  return id && `url(#${id})`
}

const matching = (form: RegExp) => (value: string) =>
  form.test(value) ? value : undefined

const paint = (value: string) => local(value) ?? colourFrom(value)
const numbers = matching(/^[\d\s.,%a-z+-]*$/i)
const word = matching(/^[a-zA-Z][\w -]*$/)

/** The attributes a drawing may have, each with the form its value takes. */
const FORMS = new Map<string, (value: string) => string | undefined>([
  ...'fill stroke stop-color color'.split(' ').map(name => [name, paint] as const),
  ...'clip-path mask'.split(' ').map(name => [name, local] as const),
  ...'d points x y x1 y1 x2 y2 dx dy cx cy r rx ry fx fy width height offset viewBox pathLength textLength opacity fill-opacity stroke-opacity stop-opacity stroke-width stroke-dasharray stroke-dashoffset stroke-miterlimit font-size font-weight letter-spacing rotate'
    .split(' ')
    .map(name => [name, numbers] as const),
  ...'stroke-linecap stroke-linejoin fill-rule clip-rule text-anchor dominant-baseline font-style vector-effect gradientUnits spreadMethod clipPathUnits maskUnits maskContentUnits patternUnits patternContentUnits preserveAspectRatio lengthAdjust visibility'
    .split(' ')
    .map(name => [name, word] as const),
  ...'transform gradientTransform patternTransform'
    .split(' ')
    .map(name => [name, matching(/^[\d\s.,a-z()+-]*$/i)] as const),
  ['id', matching(/^[\w.-]+$/)],
  ['font-family', value => value.replace(/[^\p{L}\p{N}\s,"'._-]/gu, '')],
])

function cleanAttributes(given: Iterable<[string, string]>): Attributes {
  const kept: Attributes = {}

  for (const [name, value] of given) {
    const clean = FORMS.get(name)?.(value.trim())

    if (clean !== undefined && clean !== '') kept[name] = clean
  }

  return kept
}

/** With the drawing's own names for its ids, and for what refers to them. */
const prefixed = (attributes: Attributes, prefix: string): Attributes =>
  Object.fromEntries(
    Object.entries(attributes).map(([name, value]) => [
      name,
      name === 'id'
        ? `${prefix}-${value}`
        : String(value).replace(/^url\(#/, `url(#${prefix}-`),
    ]),
  )

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
}

/** Text of markup as it reads; a reference it does not know is dropped. */
export const unescaped = (text: string): string =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (_, decimal, hex, name) => {
    if (name !== undefined) return NAMED[String(name).toLowerCase()] ?? ''

    const code = decimal === undefined ? parseInt(hex, 16) : Number(decimal)

    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
  })

/** A comment and the like, a tag, or a run of text; a stray `<` alone. */
const PIECES =
  /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<[!?][^>]*(?:>|$)|<(\/?)([a-zA-Z][^\s/>]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|[^<]+|</g

const ATTRIBUTE = /([^\s"'=<>/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g

/** How many elements drawings may still have drawn again by reference. */
export type Budget = { left: number }

/** An element with an id: from where to where of what is written it goes. */
type Named = { from: number; to: number }

const REFERENCE = /="url\(#([\w.-]+)\)"/g

/**
 * How many elements the references in a drawing come to, each followed as
 * often as it is drawn: a few masks within masks are millions. Endless where
 * one leads back to itself.
 */
function repeatsIn(written: string[], named: Map<string, Named>): number {
  const known = new Map<string, number>()

  const within = (from: number, to: number): number => {
    let sum = 0

    for (const piece of written.slice(from, to)) {
      for (const [, id] of piece.matchAll(REFERENCE)) sum += weigh(id!)
    }

    return sum
  }
  const weigh = (id: string): number => {
    const element = named.get(id)

    if (!element) return 0
    if (!known.has(id)) {
      // For whoever comes back to it while it is being weighed.
      known.set(id, Infinity)
      known.set(
        id,
        element.to - element.from + within(element.from, element.to),
      )
    }

    return known.get(id)!
  }

  return within(0, written.length)
}

/**
 * An inline SVG written out anew from the shapes and values above, well formed
 * whatever came in: a tag left open is closed, one that closes nothing goes.
 * Its ids get `prefix`, for two drawings not to share one. Undefined where it
 * repeats itself more than `budget` has left.
 */
export function cleanDrawing(
  attrs: Record<string, string>,
  inner: string,
  prefix: string,
  budget: Budget,
): { attributes: Attributes; inner: string } | undefined {
  // The drawing's own tag comes first, for what it refers to.
  const own = prefixed(
    cleanAttributes(
      Object.entries(attrs ?? {})
        .filter(([name]) => !/^(x|y|width|height|viewBox|id)$/.test(name))
        .map(([name, value]) => [name, String(value)]),
    ),
    prefix,
  )
  const written: string[] = [tag('svg', own)]
  const named = new Map<string, Named>()
  const starts: number[] = []
  const ids: (string | undefined)[] = []
  const closeOne = () => {
    written.push(`</${open.pop()}>`)

    const id = ids.pop()
    const from = starts.pop()!
    if (id && !named.has(id)) named.set(id, { from, to: written.length })
  }
  const open: string[] = []
  // The element being left out, and how deep in others of its name.
  let left: { name: string; depth: number } | undefined

  for (const [piece, close, name, rest, self] of inner.matchAll(PIECES)) {
    if (name === undefined) {
      const isText = !piece.startsWith('<') && !left

      if (isText) written.push(escaped(unescaped(piece)))
      continue
    }

    if (left) {
      if (name === left.name && !self) left.depth += close ? -1 : 1
      if (left.depth === 0) left = undefined
      continue
    }

    if (close) {
      const at = open.lastIndexOf(name)

      if (at < 0) continue
      while (open.length > at) closeOne()
      continue
    }

    if (!SHAPES.has(name)) {
      if (!self) left = { name, depth: 1 }
      continue
    }

    const attributes = prefixed(
      cleanAttributes(
        [...rest!.matchAll(ATTRIBUTE)].map(([, key, double, single]) => [
          key!,
          unescaped(double ?? single ?? ''),
        ]),
      ),
      prefix,
    )
    const alone = tag(name, attributes)
    const id = attributes.id === undefined ? undefined : String(attributes.id)

    written.push(self ? alone : `${alone.slice(0, -2)}>`)
    if (!self) {
      open.push(name)
      ids.push(id)
      starts.push(written.length - 1)
    } else if (id && !named.has(id)) {
      named.set(id, { from: written.length - 1, to: written.length })
    }
  }

  while (open.length > 0) closeOne()

  budget.left -= repeatsIn(written, named)

  return budget.left < 0
    ? undefined
    : { attributes: own, inner: written.slice(1).join('') }
}
