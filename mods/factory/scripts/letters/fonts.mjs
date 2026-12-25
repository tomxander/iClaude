// The fonts of a PDF: how wide each letter is, and its outline.

import { compact } from './cff.mjs'
import { drawnLetter } from './content.mjs'
import { moved } from './outline.mjs'
import { tablesOf, trueType } from './sfnt.mjs'

/** A font whose letters are each drawn by commands. */
function drawnFont(pdf, font) {
  const matrix = pdf.get(font.get('/FontMatrix'))
  const first = pdf.get(font.get('/FirstChar'))
  const widths = pdf.get(font.get('/Widths'))
  const names = new Map()
  let code = 0

  for (const each of pdf.in(font, '/Encoding', '/Differences')) {
    if (typeof each === 'number') code = each
    else names.set(code++, each)
  }

  const weight = pdf.in(font, '/FontDescriptor', '/FontWeight')

  return {
    wide: 2,
    widthOf: code => pdf.get(widths[code - first]) * matrix[0],
    outline: code => {
      const { ref } = pdf.in(font, '/CharProcs').get(names.get(code))
      const outline = drawnLetter(pdf.streamOf({ ref }).toString('latin1'))

      return outline && moved(outline, matrix)
    },
    // Where it says nothing of its weight it is taken as asked.
    isBold: weight === undefined || weight >= 600,
  }
}

/** The widths of a font of many letters: `code [w w w]` or `from to w`. */
function widthsOf(pdf, font) {
  const all = pdf.get(font.get('/W')) ?? []
  const widths = new Map()

  for (let i = 0; i < all.length; ) {
    const [first, next] = [all[i], pdf.get(all[i + 1])]

    if (Array.isArray(next)) {
      next.forEach((w, j) => widths.set(first + j, w))
      i += 2
    } else {
      const last = Math.min(next, 0xffff)
      for (let code = first; code <= last; code++) widths.set(code, all[i + 2])
      i += 3
    }
  }

  const other = pdf.get(font.get('/DW')) ?? 1000

  return code => (widths.get(code) ?? other) / 1000
}

function fileOf(pdf, about) {
  const file = name => about.get(name) && pdf.streamOf(about.get(name))
  const plain = file('/FontFile2')

  if (plain) return trueType(tablesOf(plain))

  const other = file('/FontFile3')

  if (!other) throw new Error('a font has no outlines')

  // The bare font, or a font file with it in a table.
  const isFile = other.toString('latin1', 0, 4) === 'OTTO'

  return compact(isFile ? tablesOf(other).get('CFF ') : other)
}

/** A font of a page's by its dictionary. */
export function openFont(pdf, font) {
  if (font.get('/Subtype') === '/Type3') return drawnFont(pdf, font)

  const own = pdf.get(pdf.get(font.get('/DescendantFonts'))[0])
  const about = pdf.get(own.get('/FontDescriptor'))
  const file = fileOf(pdf, about)

  return {
    wide: 4,
    widthOf: widthsOf(pdf, own),
    outline: file.outline,
    isBold:
      file.isBold ||
      /bold|black|heavy|semi|demi/i.test(String(pdf.get(about.get('/FontName')))),
  }
}
