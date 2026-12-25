import type { Letters, Paint } from '../../types'
import { isRecord } from '../line/keep'

type Text = Extract<Paint, { k: 'text' }>

/**
 * What the letters of a text are kept by: all of its font that says how a
 * letter looks, whatever its size. scripts/letters/key.mjs has the same.
 */
export const letterKey = ({
  family,
  weight,
  isItalic,
  variant,
}: Pick<Text, 'family' | 'weight' | 'isItalic' | 'variant'>): string =>
  [family, weight, isItalic ? 'italic' : '', variant ?? ''].join('|')

/**
 * The letters of a text's font: those of its size first, for a font that draws
 * them otherwise at each.
 */
export function lettersFor(
  letters: Record<string, Letters> | undefined,
  text: Text,
): Letters | undefined {
  const key = letterKey(text)

  return letters?.[`${key}|${text.size}`] ?? letters?.[key]
}

/** The most the letters of a picture come to, and one of them. */
const MOST = 400_000
const MOST_PATH = 20_000

/** What a path of ours is made of, so nothing else goes into a drawing. */
const PATH = /^(?:m[0-9 .\-mlqcz]*)?$/

/** No point is as far off: it would come to no number in a drawing. */
const TOO_FAR = /\d{7}/

const isNumber = (value: unknown, most: number): value is number =>
  typeof value === 'number' && Math.abs(value) <= most

const isLetter = (value: unknown): value is [number, string] =>
  Array.isArray(value) &&
  value.length === 2 &&
  isNumber(value[0], 100_000) &&
  typeof value[1] === 'string' &&
  value[1].length <= MOST_PATH &&
  PATH.test(value[1]) &&
  !TOO_FAR.test(value[1])

/** Letters as the script answers them; undefined where they are not that. */
export function lettersFrom(
  value: unknown,
): Record<string, Letters> | undefined {
  if (!isRecord(value)) return undefined

  let length = 0

  for (const [key, font] of Object.entries(value)) {
    if (!isRecord(font) || !isRecord(font.of)) return undefined
    if (!isNumber(font.em, 100_000) || font.em < 1) return undefined

    length += key.length
    for (const [letter, entry] of Object.entries(font.of)) {
      if (letter.length > 8 || !isLetter(entry)) return undefined
      length += letter.length + entry[1].length
    }
    if (length > MOST) return undefined
  }

  return value as Record<string, Letters>
}
