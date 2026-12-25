import type { Fault, Piece } from '../../types'
import { SCREEN_NAME } from '../docs/brief'
import { oneLine, plain } from '../guide/unseen'
import { isRecord } from '../line/keep'
import { colourFrom } from './clean'

/** The most there is of each, as the script has it too. */
const MOST_PIECES = 400
const MOST_FAULTS = 40
const LONGEST_NAME = 60
const LONGEST_FAULT = 240
/** Past that nobody edits words in a field. */
const LONGEST_WORDS = 2000
/** No page is as long, and no file as large. */
const FARTHEST = 10_000_000
const LAST_PLACE = 20 * 1024 * 1024

const KINDS = /^(?:Button|Link|Field|Heading|Text|Picture|Group)$/
const FAULTS = /^(?:wide|cut|overlap|uneven)$/
const TAG = /^[a-z][a-z0-9:._-]{0,60}$/

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Math.abs(value) <= FARTHEST
const isLength = (value: unknown): value is number =>
  isNumber(value) && value >= 0
const isPlace = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) >= 0 && Number(value) <= LAST_PLACE

const isColour = (value: unknown) => colourFrom(value) !== undefined
const isScreen = (value: unknown) =>
  typeof value === 'string' && SCREEN_NAME.test(value)
const isAlign = (value: unknown) =>
  value === 'left' || value === 'center' || value === 'right'

const areFour = (value: unknown, is: (each: unknown) => boolean) =>
  Array.isArray(value) && value.length === 4 && value.every(is)

/** `{ [key]: value }`, or nothing where the page has no such value. */
const held = <K extends keyof Piece>(
  key: K,
  value: unknown,
  isIt: (value: unknown) => boolean,
) => (isIt(value) ? { [key]: value } : {})

/** Words that are in the file as they are here, for them to be changed there. */
const areWords = (value: unknown) =>
  typeof value === 'string' &&
  value !== '' &&
  value.length <= LONGEST_WORDS &&
  plain(value) === value

function pieceFrom(value: unknown, index: number): Piece | undefined {
  if (!isRecord(value)) return undefined

  const { at, tag, kind, x, y, w, h } = value
  const within = value.in
  const name = typeof value.name === 'string' ? oneLine(value.name, LONGEST_NAME) : ''
  const isOne =
    isPlace(at) &&
    typeof tag === 'string' &&
    TAG.test(tag) &&
    typeof kind === 'string' &&
    KINDS.test(kind) &&
    name !== '' &&
    Number.isInteger(within) &&
    Number(within) >= -1 &&
    Number(within) < index &&
    isNumber(x) &&
    isNumber(y) &&
    isLength(w) &&
    isLength(h)

  if (!isOne) return undefined

  return {
    ...{ at, tag, kind: kind as Piece['kind'], name, in: Number(within), x, y, w, h },
    ...held('isHidden', value.isHidden, each => each === true),
    ...held('words', value.words, areWords),
    ...held('to', value.to, isScreen),
    ...held('fill', value.fill, isColour),
    ...held('ink', value.ink, isColour),
    ...held('size', value.size, isLength),
    ...held('weight', value.weight, isLength),
    ...held('leading', value.leading, isLength),
    ...held('align', value.align, isAlign),
    ...held('padding', value.padding, each => areFour(each, isLength)),
    ...held('margin', value.margin, each => areFour(each, isNumber)),
    ...held('gap', value.gap, isLength),
    ...held('radius', value.radius, isLength),
    ...held('corners', value.corners, each => areFour(each, isLength)),
  }
}

/** The values, each as `from` has it; undefined where one is none. */
function allOf<T>(
  value: unknown,
  most: number,
  from: (each: unknown, at: number) => T | undefined,
): T[] | undefined {
  if (!Array.isArray(value) || value.length > most) return undefined

  const all = value.map(from)

  return all.every(each => each !== undefined) ? (all as T[]) : undefined
}

/**
 * The parts of a page as the script answers them, from which the page's own
 * say is cleaned; undefined where they are not that. All or none: one is said
 * to be in another by its place in the list.
 */
export function piecesFrom(value: unknown): Piece[] | undefined {
  const pieces = allOf(value, MOST_PIECES, pieceFrom)
  const places = new Set(pieces?.map(({ at }) => at))

  return places.size === pieces?.length ? pieces : undefined
}

/** What is out of place on a page, in the same way. */
export const faultsFrom = (value: unknown): Fault[] | undefined =>
  allOf(value, MOST_FAULTS, each => {
    if (!isRecord(each) || typeof each.text !== 'string') return undefined

    const { is, at } = each
    const text = oneLine(each.text, LONGEST_FAULT)

    return typeof is === 'string' && FAULTS.test(is) && text !== ''
      ? { is: is as Fault['is'], ...(isPlace(at) && { at }), text }
      : undefined
  })
