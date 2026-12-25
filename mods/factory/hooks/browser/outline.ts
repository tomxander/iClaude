import type { StateName } from '../../types'
import { unescaped } from './clean'

/** A tag with its attributes, or the text up to the next one. */
const PIECES = /<(\/?)([a-z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|[^<]+|</gi

const HIDDEN =
  /<!--[\s\S]*?(?:-->|$)|<(script|style|svg|title)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi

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

type Piece = {
  close: boolean
  name: string
  attributes: Map<string, string>
  text: string
}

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

const HEADING = /^h[1-6]$/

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

/** Where the tag at `at` is closed, or the next heading begins, or the end. */
function endOf(pieces: Piece[], at: number, name: string): number {
  const end = pieces.findIndex(
    (piece, i) =>
      i > at &&
      piece.name !== '' &&
      (piece.close ? piece.name === name : HEADING.test(piece.name)),
  )

  return end < 0 ? pieces.length : end
}

/** The text from `at` to there. */
const textFrom = (pieces: Piece[], at: number, name: string): string =>
  wordsOf(pieces.slice(at + 1, endOf(pieces, at, name)))

/** What a `<select>` shows: the option selected, else the first. */
function chosen(pieces: Piece[], at: number): string {
  const options = pieces.map((piece, i) => ({ ...piece, i })).slice(at + 1)
  const end = options.findIndex(({ close, name }) => close && name === 'select')
  const own = options
    .slice(0, end < 0 ? undefined : end)
    .filter(({ close, name }) => !close && name === 'option')
  const shown =
    own.find(({ attributes }) => attributes.has('selected')) ?? own[0]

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

/** One line of a screen told in words. */
export type Told = {
  is: 'heading' | 'words' | 'control' // a button or a field
  text: string
}

/** What a list or a table has one of for each thing in it. */
const ROW = /^(li|tr)$/

/** Side by side in a row, each of these is a thing of its own. */
const PART = /^(span|strong|small)$/

/** The most of one text: what it goes on with is in the file. */
const LONGEST = 200

const cut = (text: string) =>
  text.length > LONGEST ? `${text.slice(0, LONGEST).trimEnd()}…` : text

/**
 * A screen in words, where it cannot be shown as a picture: its headings, its
 * texts, a row of a list as one line, and its buttons and fields, in the order
 * they stand.
 */
export function outline(html: string, state: StateName): Told[] {
  const pieces = sectionOf(piecesOf(html), state)
  const labels = labelsOf(pieces)
  const lines: Told[] = []
  // The row that is being read: its parts, and what follows it as lines.
  let parts: string[] = []
  let words: Piece[] = []
  let controls: Told[] = []
  let depth = 0
  // Up to there the text is told already.
  let muted = 0
  let isInLabel = false

  const endPart = () => {
    const text = wordsOf(words)

    words = []
    if (text !== '') parts.push(text)
  }
  const endRow = () => {
    endPart()
    if (parts.length > 0) {
      lines.push({ is: 'words', text: cut(parts.join(' · ')) })
    }
    lines.push(...controls)
    parts = []
    controls = []
  }
  const control = (text: string) => {
    if (depth > 0) endPart()
    else endRow()

    const told = { is: 'control' as const, text: cut(text) }

    if (depth > 0) controls.push(told)
    else lines.push(told)
  }

  pieces.forEach((piece, at) => {
    const { close, name, attributes } = piece

    if (name === '' || WITHIN_WORDS.test(name)) {
      const before = words.at(-1)

      // A link that begins right where another ended, with not a letter or a
      // space between: two things side by side, and no word that goes on.
      if (name === 'a' && !close && before?.name === 'a' && before.close) {
        endPart()
      }
      if (at >= muted && !isInLabel) words.push(piece)

      return
    }
    if (name === 'label') {
      isInLabel = !close
      if (!isInLabel) endPart()

      return
    }
    if (PART.test(name)) {
      const before = words.findLast(
        ({ text, name }) => name !== '' || text.trim(),
      )

      // Small print in a row stands below what it goes with.
      const isApart = depth > 0 && name === 'small'

      if (!close && (isApart || (before?.close && PART.test(before.name)))) {
        endPart()
      }
      if (at >= muted && !isInLabel) words.push(piece)

      return
    }
    if (ROW.test(name)) {
      if (depth === 0) endRow()
      else endPart()
      depth = Math.max(0, depth + (close ? -1 : 1))
      if (depth === 0) endRow()

      return
    }

    const isHeading = HEADING.test(name)
    const type = attributes.get('type')?.toLowerCase() ?? 'text'
    const label = tidy(
      attributes.get('aria-label') ??
        labels.byId.get(attributes.get('id') ?? '') ??
        labels.around.get(at) ??
        '',
    )
    const field = (value: string) =>
      control(label ? `${label}: ${value}`.trim() : value || 'A field')

    if (close) {
      if (depth > 0) endPart()
      else endRow()
    } else if (isHeading) {
      if (depth > 0) endPart()
      else endRow()

      const text = textFrom(pieces, at, name)

      if (depth > 0) parts.push(text)
      else if (text !== '') lines.push({ is: 'heading', text: cut(text) })
      muted = endOf(pieces, at, name)
    } else if (name === 'button') {
      const named = attributes.get('aria-label')

      control(
        `Button: ${named || textFrom(pieces, at, name) || label || 'no name'}`,
      )
      muted = endOf(pieces, at, name)
    } else if (name === 'select') {
      field(chosen(pieces, at))
      muted = endOf(pieces, at, name)
    } else if (name === 'textarea') {
      field(textFrom(pieces, at, name) || (attributes.get('placeholder') ?? ''))
      muted = endOf(pieces, at, name)
    } else if (name === 'input') {
      const value = attributes.get('value') || attributes.get('placeholder')

      if (type === 'hidden') return
      if (LONE_BUTTON.test(type)) {
        control(`Button: ${label || (value ?? 'Submit')}`)
      } else if (/^(checkbox|radio)$/.test(type)) {
        field(attributes.has('checked') ? 'yes' : 'no')
      } else field(value ?? '')
    } else if (name === 'br') words.push(piece)
    else if (depth > 0) endPart()
    else endRow()
  })
  depth = 0
  endRow()

  return lines
}
