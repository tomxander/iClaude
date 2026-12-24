import type { EngineInterface } from 'claude-code'

import type { Outcome, Place, TokenEdit } from '../../types'
import { NAMED_COLOURS } from '../checks/colour-names'
import { parseTokens, setToken } from '../docs/tokens'
import type { Token } from '../docs/tokens'
import { plain } from '../guide/unseen'
import { Why, changeDesign, failed } from './change-design'
import { areOwn } from './design-acts'
import type { DesignAct } from './design-acts'

const EDITS = { plugin: 'factory', key: 'edits' } as const

const FILE = 'design/tokens.css'

/** Longer than any value a person types. */
const LONGEST = 500

/** Edits that can be taken back, one after the other. */
const MOST_KEPT = 50

const HEX = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i
const FUNCTION =
  /^(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark|var)\(.+\)$/i

const isColour = (value: string) =>
  HEX.test(value) ||
  FUNCTION.test(value) ||
  /^(transparent|currentcolor)$/i.test(value) ||
  NAMED_COLOURS.has(value.toLowerCase())

/**
 * Why a token can't be given this value, in words for whoever typed it, or
 * undefined where it can: what breaks the file, and what a browser would drop
 * without a word.
 */
export function whyNot(
  { name, group, value: before }: Token,
  value: string,
): string | undefined {
  if (value.trim() === '') return 'Type a value first.'
  if (value.length > LONGEST) return 'That is too long for a value.'
  if (plain(value) !== value) {
    return 'There is something in it that can’t be seen. Type it by hand.'
  }

  try {
    setToken(`:root{${name}:x}`, name, value)
  } catch {
    return 'A value can’t hold ; { } or a comment, and closes every quote and bracket it opens.'
  }

  if (group === 'color' && !isColour(value)) {
    return HEX.test(`#${value}`)
      ? `Did you mean #${value}?`
      : `“${value}” is not a colour. Type one like #2a1f1a, rgb(42 31 26) or tomato.`
  }

  const isBare = /^-?\d*\.?\d+$/.test(value) && Number(value) !== 0

  return isBare && /^-?\d*\.?\d+(px|rem)$/i.test(before)
    ? `Did you mean ${value}px?`
    : undefined
}

/** The last change to a token that the file still holds, to be taken back. */
export const earlierOf = (
  edits: TokenEdit[],
  tokens: Token[],
): TokenEdit | undefined =>
  edits.findLast(({ name, to }) =>
    tokens.some(token => token.name === name && token.value === to),
  )

/** What the person changed in the studio; a drawing that reads it follows it. */
export async function editsOf($: EngineInterface): Promise<TokenEdit[]> {
  return (await $.state.get(EDITS)).value ?? []
}

/** Notes a change for it to be taken back, or that it was. */
async function noteEdit(
  $: EngineInterface,
  { name, from, to, isBack }: DesignAct & { do: 'token' },
): Promise<void> {
  const edits = await editsOf($)
  // Taken back, the change was from the value it has now to the one it had.
  const at = edits.findLastIndex(
    each => each.name === name && each.from === to && each.to === from,
  )

  await $.state.set(
    EDITS,
    isBack && at >= 0
      ? edits.filter((_, each) => each !== at)
      : [...edits, { name, from, to }].slice(-MOST_KEPT),
  )
}

/** Gives the token its value in one step, or leaves the file as it was. */
async function write(
  $: EngineInterface,
  home: string,
  { name, from, to }: DesignAct & { do: 'token' },
): Promise<void> {
  const file = `${home}/.factory/${FILE}`
  const copy = `${home}/.factory/design/.tokens.css.new`
  const css = await $.fs.read(file)

  if (valueIn(css, name)?.value !== from) throw new Why('it changed meanwhile')

  try {
    await $.fs.write(copy, setToken(css, name, to))
    await $.fs.rename(copy, file)
  } catch (error) {
    await $.fs.remove(copy).catch(() => undefined)
    throw error
  }
}

/** The declaration that holds: the last, where there are two. */
const valueIn = (css: string, name: string) =>
  parseTokens(css).tokens.findLast(token => token.name === name)

/** Gives a token another value, or the one it had before with `isBack`. */
export async function editToken(
  $: EngineInterface,
  place: Place,
  act: DesignAct & { do: 'token' },
): Promise<Outcome> {
  const { home } = place
  const { seen, name, to } = act

  if (!(await areOwn($, home, [FILE]))) {
    return failed(
      'tokens.css is not in the design folder itself, so nothing was changed. Ask Claude to put the file there.',
    )
  }

  const token = valueIn(await $.fs.read(`${home}/.factory/${FILE}`), name)

  if (!token) return failed(`There is no ${name} any more.`)

  // What it had before was in the file already, whatever is thought of it.
  const why = act.isBack ? undefined : whyNot(token, to)

  if (why !== undefined) return failed(why)

  return changeDesign($, place, seen, {
    make: async () => {
      await write($, home, act)
      // At once, for the tab to be drawn with it: the check takes a while.
      await noteEdit($, act).catch(() => undefined)
    },
    now: `${name} is ${to} ${act.isBack ? 'again' : 'now'}.`,
    before: `${name} is as it was`,
    busy: 'Claude is at work on the design. You can change values once it is done.',
  })
}
