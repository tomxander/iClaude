// Reads the objects of a PDF as Chrome writes it: a plain table of where each
// is, and streams that are deflated or as they are.

import { inflateSync } from 'node:zlib'

import { tokens } from './tokens.mjs'

/** The most one stream may come to: a font of letters is far less. */
const MOST_STREAM = 32 * 1024 * 1024
const DEEPEST = 32

/** One value out of tokens: lists and dictionaries with all in them. */
function valueFrom(next, depth = 0) {
  if (depth > DEEPEST) throw new Error('the PDF is nested too deep')

  const all = []

  for (;;) {
    const token = next()
    const word = token?.word

    if (token === undefined || word === ']' || word === '>>') {
      return { all, end: token }
    }
    if (word === 'endobj' || word === 'stream') return { all, end: token }
    if (word === '[') all.push(valueFrom(next, depth + 1).all)
    else if (word === '<<') {
      const pairs = valueFrom(next, depth + 1).all
      const dictionary = new Map()

      for (let i = 0; i + 1 < pairs.length; i += 2) {
        dictionary.set(pairs[i], pairs[i + 1])
      }
      all.push(dictionary)
    } else if (word === 'R') {
      all.pop()
      all.push({ ref: all.pop() })
    } else all.push(token)
  }
}

/** The objects of a PDF by number, each read when it is asked for. */
export function openPdf(bytes) {
  const text = bytes.toString('latin1')
  const places = new Map()
  const known = new Map()
  const table = Number(/startxref\s+(\d+)\s+%%EOF\s*$/.exec(text)?.[1])
  const lines = text.slice(table).matchAll(/(\d+) (\d+)(?: ([nf]))?\s/g)
  let number = 0

  for (const [, first, , kind] of lines) {
    if (kind === undefined) number = Number(first)
    else {
      if (kind === 'n') places.set(number, Number(first))
      number++
    }
  }

  /** What an object is, with where its stream begins if it has one. */
  const objectAt = ref => {
    if (!known.has(ref)) {
      const from = text.indexOf('obj', places.get(ref) ?? text.length) + 3
      const each = tokens(text, from < 3 ? text.length : from)
      const { all, end } = valueFrom(() => each.next().value)

      known.set(ref, {
        value: all[0],
        stream:
          end?.word === 'stream'
            ? end.end + (text[end.end] === '\r' ? 2 : 1)
            : undefined,
      })
    }

    return known.get(ref)
  }
  /** A value, whether it stands here or is an object of its own. */
  const get = value =>
    typeof value?.ref === 'number' ? objectAt(value.ref).value : value

  return {
    get,
    /** Follows names from dictionary to dictionary. */
    in: (value, ...names) =>
      names.reduce((from, name) => get(get(from)?.get?.(name)), value),
    streamOf({ ref }) {
      const { value, stream } = objectAt(ref)
      const held = bytes.subarray(stream, stream + get(value.get('/Length')))

      return value.get('/Filter') === '/FlateDecode'
        ? inflateSync(held, { maxOutputLength: MOST_STREAM })
        : held
    },
    pages: [...places.keys()].filter(
      ref => objectAt(ref).value?.get?.('/Type') === '/Page',
    ),
  }
}
