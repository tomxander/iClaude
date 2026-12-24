import type { StateName } from '../../types'
import { unescaped } from './clean'

/** A tag with its attributes, or the text up to the next one. */
const PIECES =
  /<(\/?)([a-z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|[^<]+|</gi

const HIDDEN = /<!--[\s\S]*?(?:-->|$)|<(script|style|svg|title)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi

/** Fields and buttons that hold no text of their own. */
const LONE_BUTTON = /^(submit|button|reset)$/

function attributesOf(written: string): Map<string, string> {
  const found = new Map<string, string>()

  for (const [, name, double, single, bare] of written.matchAll(
    /([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g,
  )) {
    found.set(name!.toLowerCase(), unescaped(double ?? single ?? bare ?? ''))
  }

  return found
}

type Piece = { close: boolean; name: string; attributes: Map<string, string>; text: string }

const piecesOf = (html: string): Piece[] =>
  [...html.replace(HIDDEN, '').matchAll(PIECES)].map(
    ([piece, close, name, rest]) => ({
      close: close === '/',
      name: name?.toLowerCase() ?? '',
      attributes: attributesOf(rest ?? ''),
      text: name === undefined ? unescaped(piece) : '',
    }),
  )

/** What is inside the section of a state, to the tag that ends it. */
function sectionOf(pieces: Piece[], state: StateName): Piece[] {
  const start = pieces.findIndex(
    ({ close, name, attributes }) =>
      !close && name === 'section' && attributes.get('data-state') === state,
  )

  if (start < 0) return []

  let depth = 1
  const inside = pieces.slice(start + 1)
  const end = inside.findIndex(({ close, name }) => {
    if (name === 'section') depth += close ? -1 : 1

    return depth === 0
  })

  return end < 0 ? inside : inside.slice(0, end)
}

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim()

/** Tags that stand within a word as well as around one. */
const WITHIN_WORDS = /^(a|abbr|b|code|em|i|mark|s|sub|sup|u)$/

/** The words of these pieces: what a page sets apart by a tag alone is apart. */
const wordsOf = (pieces: Piece[]) =>
  tidy(
    pieces
      .map(({ name, text }) =>
        name === '' || WITHIN_WORDS.test(name) ? text : ' ',
      )
      .join(''),
  ).replace(/ ([.,;:!?)])/g, '$1')

/** The text from `at` to the tag that closes `name`, or to the end. */
function textFrom(pieces: Piece[], at: number, name: string): string {
  const end = pieces.findIndex(
    (piece, i) =>
      i > at &&
      piece.name !== '' &&
      (piece.close ? piece.name === name : /^h[1-6]$/.test(piece.name)),
  )

  return wordsOf(pieces.slice(at + 1, end < 0 ? undefined : end))
}

/** What a `<select>` shows: the option selected, else the first. */
function chosen(pieces: Piece[], at: number): string {
  const options = pieces
    .map((piece, i) => ({ ...piece, i }))
    .slice(at + 1)
  const end = options.findIndex(({ close, name }) => close && name === 'select')
  const own = options
    .slice(0, end < 0 ? undefined : end)
    .filter(({ close, name }) => !close && name === 'option')
  const shown = own.find(({ attributes }) => attributes.has('selected')) ?? own[0]

  return shown ? textFrom(pieces, shown.i, 'option') : ''
}

/** What a label may be around, whose text is not the label's. */
const FIELD = /^(select|textarea|button)$/

/** The words of a label without those of the fields in it. */
function labelFrom(pieces: Piece[], at: number): string {
  let field = ''
  const words: Piece[] = []

  for (const piece of pieces.slice(at + 1)) {
    const { close, name } = piece

    if (field) {
      if (close && name === field) field = ''
    } else if (close && name === 'label') break
    else if (!close && FIELD.test(name)) field = name
    else words.push(piece)
  }

  return wordsOf(words)
}

/** The label of each field by the id it names, and of the one it is around. */
function labelsOf(pieces: Piece[]) {
  const byId = new Map<string, string>()
  const around = new Map<number, string>()
  let label = ''

  pieces.forEach(({ close, name, attributes }, at) => {
    if (name === 'label') {
      label = close ? '' : labelFrom(pieces, at)
      const id = attributes.get('for')
      if (!close && id) byId.set(id, label)
    } else if (label !== '') around.set(at, label)
  })

  return { byId, around }
}

/**
 * A screen in words, where it cannot be shown as a picture: its headings,
 * buttons and fields in the order they stand.
 */
export function outline(html: string, state: StateName): string[] {
  const pieces = sectionOf(piecesOf(html), state)
  const labels = labelsOf(pieces)
  const lines: string[] = []

  pieces.forEach(({ close, name, attributes }, at) => {
    if (close || name === '') return

    const heading = /^h([1-6])$/.exec(name)?.[1]
    const type = attributes.get('type')?.toLowerCase() ?? 'text'
    const label = tidy(
      attributes.get('aria-label') ??
        labels.byId.get(attributes.get('id') ?? '') ??
        labels.around.get(at) ??
        '',
    )
    const field = (value: string) =>
      lines.push(label ? `${label}: ${value}`.trim() : value || 'A field')

    if (heading) {
      lines.push(`${'#'.repeat(Number(heading))} ${textFrom(pieces, at, name)}`)
    } else if (name === 'button') {
      const named = attributes.get('aria-label')
      lines.push(`[${named || textFrom(pieces, at, name) || label || 'Button'}]`)
    } else if (name === 'select') field(chosen(pieces, at))
    else if (name === 'textarea') {
      field(textFrom(pieces, at, name) || (attributes.get('placeholder') ?? ''))
    } else if (name === 'input' && type !== 'hidden') {
      const value = attributes.get('value') || attributes.get('placeholder')

      if (LONE_BUTTON.test(type)) lines.push(`[${label || (value ?? 'Submit')}]`)
      else if (/^(checkbox|radio)$/.test(type)) {
        field(attributes.has('checked') ? 'yes' : 'no')
      } else field(value ?? '')
    }
  })

  return lines
}
