// The letters of a picture as shapes. Chrome prints each letter in the font it
// has for it, and what it prints holds the outlines.

import { lettersOn } from './content.mjs'
import { openFont } from './fonts.mjs'
import { moved, times, written } from './outline.mjs'
import { openPdf } from './pdf.mjs'

/** The parts of an em: fine enough for the largest words, in whole numbers. */
const EM = 1000

/** The most all letters of a picture may come to, in characters. */
const MOST = 300_000

/** What stands around an entry in the JSON, and its advance. */
const AROUND = 14

/** Closer than this two letters stand as they would without each other. */
const LEAST_KERN = 3

/** Of a page printed at 96 px to the inch, from its foot up, in points. */
const PER_POINT = 96 / 72

const rounded = value => Math.round(value * EM)

/** The letters of each place, in the order they are set. */
function placesOf(pdf, place) {
  const [ref] = pdf.pages
  const page = pdf.get({ ref })
  const fonts = new Map()
  const fontOf = name => {
    if (!fonts.has(name)) {
      fonts.set(name, openFont(pdf, pdf.in(page, '/Resources', '/Font', name)))
    }

    return fonts.get(name)
  }
  const text = pdf.streamOf(page.get('/Contents')).toString('latin1')
  const places = new Map()
  // As tall as it came out, which is a little more or less than was asked.
  const top = pdf.get(page.get('/MediaBox'))[3] * PER_POINT

  for (const { font, code, at, w } of lettersOn(text, fontOf)) {
    const on = times(at, [PER_POINT, 0, 0, -PER_POINT, 0, top])
    const [column, row] = [
      Math.floor(on[4] / place.w),
      Math.floor(on[5] / place.h),
    ]
    const number = row * place.across + column
    const its = places.get(number) ?? []

    its.push({
      font: fontOf(font),
      id: `${font} ${code}`,
      code,
      // From where the letter begins, in ems.
      on: times(on, [
        1 / place.size, 0, 0, 1 / place.size,
        -(column * place.w + place.x) / place.size,
        -(row * place.h) / place.size,
      ]),
      w,
    })
    places.set(number, its)
  }

  return places
}

/**
 * What the letters in a place come to: how far on the next begins, and their
 * outline. Undefined where one of them is not only a shape.
 */
function readPlace(letters, { line, weight }, { size }) {
  if (!letters?.length) return undefined

  const base = letters[0].on[5]
  let outline = []

  // Raised or lowered marks aside, all stand on the line.
  if (Math.abs(base - line / size) > 0.05) return undefined

  for (const { font, code, on } of letters) {
    // Made bold by the browser, which it does not print.
    if (weight >= 600 && !font.isBold) return undefined

    const own = font.outline(code)
    if (!own) return undefined

    const [a, b, c, d, e, f] = on
    const place = [a, b, c, d, e, f - base].map(each => each * EM)
    outline = outline.concat(moved(own, place))
  }

  const last = letters.at(-1)

  return {
    advance: last.on[4] + last.w * last.on[0],
    path: written(outline),
    ids: letters.map(({ id }) => id).join(),
    starts: letters.map(({ on }) => on[4]),
    count: letters.length,
  }
}

/** What two or three beside each other come to, where it is not each alone. */
function together(read, parts) {
  if (!read || !parts.every(Boolean)) return undefined
  if (read.ids === parts.map(({ ids }) => ids).join()) {
    // Three are told of by their pairs.
    if (parts.length > 2) return undefined

    const [first] = parts
    const kern = rounded(read.starts[first.count] - first.advance)

    return Math.abs(kern) >= LEAST_KERN ? [kern, ''] : undefined
  }

  return read.path === '' ? undefined : [rounded(read.advance), read.path]
}

const attempt = run => {
  try {
    return run()
  } catch {
    // This one letter is drawn as text then.
    return undefined
  }
}

/**
 * The `letters` of a `Capture` from what was printed: `sets` is what stands
 * where, as `setLetters` answers it.
 */
export function lettersFrom(bytes, { sets, place }) {
  const pdf = openPdf(bytes)
  const places = placesOf(pdf, place)
  const all = {}
  let at = 0
  let left = MOST

  for (const set of sets) {
    const of = {}
    const known = new Map()
    const put = (letters, entry) => {
      const length = letters.length + entry[1].length + AROUND

      if (length > left) return
      left -= length
      of[letters] = entry
    }

    for (const [blank, w] of set.blanks) put(blank, [rounded(w), ''])
    for (const letter of set.alone) {
      const its = places.get(at++)
      const read = attempt(() => readPlace(its, set, place))

      if (!read || read.path === '') continue
      known.set(letter, read)
      put(letter, [rounded(read.advance), read.path])
    }
    for (const letters of set.beside) {
      const its = places.get(at++)
      const parts = [...letters].map(each => known.get(each))
      const entry = attempt(() => together(readPlace(its, set, place), parts))

      if (entry) put(letters, entry)
    }
    if (Object.keys(of).length > 0) all[set.key] = { em: EM, of }
  }

  return all
}
