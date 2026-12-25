// Which letters a drawing has, and which of them stand beside each other.

import { letterKey } from './key.mjs'

/** The most of them all, together and alone: each is a place on the page. */
const MOST = 2_400

const APART = new RegExp(
  `^[${'Latin Greek Cyrillic Armenian Georgian Han Hiragana Katakana Hangul Bopomofo Common'
    .split(' ')
    .map(script => `\\p{Script=${script}}`)
    .join('')}]*$`,
  'u',
)

/**
 * Whether each letter of a text looks as it does alone: not in a script whose
 * letters join or go the other way, nor with marks, nor a picture.
 */
const isApart = s =>
  APART.test(s) && !/[\p{M}\p{Cf}\p{Cc}\p{Emoji_Presentation}]/u.test(s)

/** Three that a font may well have as one: `ffi`, and arrows in code. */
const TRIPLE = /^(?:[ft]{2}\p{L}|[-=<>!|&.:+*/~]{3})$/u

/** The words with a letter and its mark as one, as a font has them. */
const composed = ({ s }) => s.normalize('NFC')

const count = (all, each, by) => all.set(each, (all.get(each) ?? 0) + by)

/**
 * The fonts of the texts, those with the largest words first, and for each
 * size of a font the letters set in it: alone, and those beside each other.
 */
export function wantedIn(paint) {
  const fonts = new Map()

  for (const text of paint) {
    if (text.k !== 'text' || !isApart(composed(text))) continue

    const key = letterKey(text)
    const { family, weight, isItalic = false, variant = '' } = text
    const style = { family, weight, isItalic, variant }
    const font = fonts.get(key) ?? { key, ...style, sizes: new Map() }
    const size = font.sizes.get(text.size) ?? {
      alone: new Set(),
      beside: new Map(),
    }
    const letters = [...composed(text)]

    fonts.set(key, font)
    font.sizes.set(text.size, size)
    letters.forEach((each, i) => {
      size.alone.add(each)

      for (const length of [2, 3]) {
        const some = letters.slice(i, i + length)

        if (some.length < length || some.some(one => /\s/.test(one))) continue
        if (length === 2 || TRIPLE.test(some.join(''))) {
          count(size.beside, some.join(''), text.size)
        }
      }
    })
  }

  let left = MOST
  const largest = ({ sizes }) => Math.max(...sizes.keys())

  return [...fonts.values()]
    .sort((a, b) => largest(b) - largest(a))
    .map(font => ({
      ...font,
      sizes: [...font.sizes]
        .sort(([a], [b]) => b - a)
        .map(([size, { alone, beside }]) => {
          const own = [...alone].slice(0, left)
          left -= own.length
          const pairs = [...beside]
            .sort(([, a], [, b]) => b - a)
            .slice(0, left)
            .map(([pair]) => pair)
          left -= pairs.length

          return { size, alone: own, beside: pairs }
        }),
    }))
}
