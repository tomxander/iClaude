import type { EngineInterface } from 'claude-code'

import type { Outcome, Place, TokenEdit } from '../../types'
import { whyNot } from '../checks/token-value'
import { parseTokens, restoreToken, setToken } from '../docs/tokens'
import type { Token } from '../docs/tokens'
import { Why, changeDesign, failed } from './change-design'
import { areOwn } from './design-acts'
import type { DesignAct } from './design-acts'

const EDITS = { plugin: 'factory', key: 'edits' } as const

const FILE = 'design/tokens.css'

/** Edits that can be taken back, one after the other. */
const MOST_KEPT = 50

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
  { name, from, to, isBack }: DesignAct & { do: 'token' },
): Promise<void> {
  const file = `${home}/.factory/${FILE}`
  const copy = `${home}/.factory/design/.tokens.css.new`
  const css = await $.fs.read(file)

  if (valueIn(css, name)?.value !== from) throw new Why('it changed meanwhile')

  try {
    await $.fs.write(copy, (isBack ? restoreToken : setToken)(css, name, to))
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

  const { tokens } = parseTokens(await $.fs.read(`${home}/.factory/${FILE}`))
  const token = tokens.findLast(each => each.name === name)

  if (!token) return failed(`There is no ${name} any more.`)

  // What it had before was in the file already, whatever is thought of it.
  const why = act.isBack ? undefined : whyNot(token, to, tokens)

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
