import type { EngineInterface } from 'claude-code'

import type {
  Corner,
  Outcome,
  Piece,
  PieceStyle,
  Place,
  Setting,
  Side,
} from '../../types'
import { KIND_OF, limitsOf, lookWith, tokenFor, tokenStep } from '../checks/part-value'
import { CORNERS, SIDES } from '../docs/markup'
import type { Token } from '../docs/tokens'
import { aimAt, landed, lookOf } from '../line/aim'
import type { Aim, Amount } from '../line/aim'
import { failed } from '../line/change-design'
import { placeOf } from '../line/place'
import { editDesign } from '../line/studio-edit'
import { viewOf } from '../panes/view'
import { windowOf } from './drawn'
import { showNow, showUnsure } from './gather'
import type { Studio } from './gather'
import { isRound } from './names'

/** The settings that go up and down by steps. */
export type Stepped = Exclude<keyof typeof KIND_OF, 'fill' | 'ink'>

const NOT_READ = 'The browser is still reading it. Try again in a moment.'
const NO_STEPS = 'Type a number first. Then plus and minus go on from it.'

/** The picked part, for an edit, and how far a change of it goes. */
const targetOf = ({ piece, screen, view, like }: Studio) => ({
  folder: 'screens' as const,
  name: screen!,
  at: piece!.at,
  tag: piece!.tag,
  isAlike: view.isOne !== true && like.parts > 1,
})

let ready: Promise<unknown> = Promise.resolve()

/**
 * What a change has to know first, to each in the order they were asked for:
 * what is typed right after a press of plus is not to be made before it.
 */
function readied($: EngineInterface): Promise<{ place: Place; now: number }> {
  const mine = ready.then(async () => ({
    place: await placeOf($),
    now: await $.clock.now(),
  }))

  ready = mine.catch(() => undefined)

  return mine
}

/** What a setting of a part is now, in px or as a weight; four of some. */
export function amountOf(
  piece: Piece,
  look: Stepped,
): number | number[] | undefined {
  return look === 'radius'
    ? (piece.corners ??
        (piece.radius === undefined ? undefined : Array(4).fill(piece.radius)))
    : piece[look]
}

/**
 * Gives the picked part a look, each value a token's name or as it was typed,
 * and shows it. The answer says why where it was not taken.
 */
export async function setPiece(
  $: EngineInterface,
  studio: Studio,
  style: PieceStyle,
): Promise<Outcome> {
  const { piece, mayEdit, seen, home, system } = studio

  if (!mayEdit || !piece) return failed(studio.notNow)

  const { place, now } = await readied($)
  const target = targetOf(studio)
  const shown = lookWith(piece, style, system.tokens)
  const [look, ...others] = Object.keys(style) as (keyof PieceStyle)[]
  const value =
    shown && look && others.length === 0 && isStepped(look) && !studio.isUnsure
      ? amountOf({ ...piece, ...shown }, look)
      : undefined

  if (value === undefined) {
    const came = await editDesign($, place, seen, { do: 'style', ...target, style })

    // What it was before is not known here.
    if (came.is === 'done') await (shown ? showNow($, shown) : showUnsure($))

    return came
  }

  // A plus that comes right after counts on from it, before a file says so.
  const { aim } = aimAt<Amount>(
    now,
    {
      file: `${home}/design/${target.folder}/${target.name}.html`,
      what: look as Stepped,
      at: piece.at,
      reach: `set ${crypto.randomUUID()}`,
    },
    value,
    () => value,
  )
  const came = await follow(
    $,
    aim,
    editDesign($, place, seen, { do: 'style', ...target, style, run: aim.run }),
  )

  if (came.is === 'done' && shown?.leading !== undefined && look === 'size') {
    await showNow($, { leading: shown.leading })
  }

  return came
}

const isStepped = (look: keyof PieceStyle): look is Stepped =>
  look in KIND_OF && look !== 'fill' && look !== 'ink'

/**
 * Has a setting of the picked part go up or down by so many steps, on the
 * sides or corners named or on all. Presses in a row each count, are seen at
 * once and are one step of undo.
 */
export async function stepPiece(
  $: EngineInterface,
  studio: Studio,
  look: Stepped,
  by: number,
  edges?: (Side | Corner)[],
): Promise<Outcome> {
  const { piece, mayEdit, seen, home, isUnsure } = studio

  if (!mayEdit || !piece) return failed(studio.notNow)

  const from = amountOf(piece, look)

  if (isUnsure || from === undefined) return failed(NOT_READ)

  const { place, now } = await readied($)
  const target = targetOf(studio)
  const all: string[] = look === 'radius' ? CORNERS : SIDES
  const [least, most] = limitsOf(KIND_OF[look])
  // Of the roundest corner a step is seen only from where it stops to be.
  const seenAs = (value: number) =>
    look === 'radius' && isRound(value) && by < 0
      ? Math.max(1, Math.ceil(Math.min(piece.w, piece.h) / 2))
      : value
  const next = (value: number) => {
    const to = seenAs(value) + by * (look === 'weight' ? 100 : 1)

    return Number(Math.min(Math.max(to, least), most).toFixed(2))
  }
  // From here to the edit nothing waits, for no other press to come between.
  const { aim, value } = aimAt<number | number[]>(
    now,
    {
      file: `${home}/design/${target.folder}/${target.name}.html`,
      what: look,
      at: piece.at,
      reach: `${target.isAlike} ${edges?.join(' ') ?? ''}`,
    },
    from,
    was =>
      Array.isArray(was)
        ? was.map((each, at) =>
            !edges || (edges as string[]).includes(all[at]!) ? next(each) : each,
          )
        : next(was),
  )
  const edit = editDesign($, place, seen, {
    do: 'style',
    ...target,
    style: { [look]: settingFor(look, value, all, edges) },
    run: aim.run,
  })

  return follow($, aim, edit)
}

/** The amounts as they are written: one for all sides where they are alike. */
function settingFor(
  look: Stepped,
  value: number | number[],
  all: string[],
  edges: string[] | undefined,
): Setting | Record<string, Setting> {
  const said = (each: number) => (look === 'weight' ? String(each) : `${each}px`)

  if (!Array.isArray(value)) return said(value)
  if (!edges && value.every(each => each === value[0])) return said(value[0]!)

  return Object.fromEntries(
    all.flatMap((edge, at) =>
      !edges || edges.includes(edge) ? [[edge, said(value[at]!)]] : [],
    ),
  )
}

/** Puts the picked part back as it was before the person changed it. */
export async function putBack(
  $: EngineInterface,
  studio: Studio,
): Promise<Outcome> {
  const { piece, mayEdit, seen } = studio

  if (!mayEdit || !piece) return failed(studio.notNow)

  const { place } = await readied($)
  const came = await editDesign($, place, seen, {
    do: 'back',
    ...targetOf(studio),
  })

  // How it looked then is for the next picture to say.
  if (came.is === 'done') await showUnsure($)

  return came
}

/** Gives a token of the app the value typed for it. */
export async function setValue(
  $: EngineInterface,
  { mayEdit, notNow, seen, home, view, system: { tokens } }: Studio,
  token: Token,
  typed: string,
): Promise<Outcome> {
  if (!mayEdit) return failed(notNow)
  if (typed.trim() === '') return failed('Type a value first.')

  const read = tokenFor(token, typed, tokens, windowOf(view.width))

  if ('refused' in read) return failed(read.refused)

  const { place, now } = await readied($)
  const { name } = token
  const { aim, was } = aimAt<Amount & string>(
    now,
    tokenAim(home, name, `set ${crypto.randomUUID()}`),
    token.value,
    () => read.value,
  )

  return follow(
    $,
    aim,
    editDesign($, place, seen, {
      do: 'token',
      name,
      from: was,
      to: read.value,
      run: aim.run,
    }),
  )
}

const tokenAim = (home: string, name: string, reach: string) => ({
  file: `${home}/design/tokens.css`,
  what: name as `--${string}`,
  at: 0,
  reach,
})

/** Shows what is aimed at while it is written, and what there is after it. */
async function follow(
  $: EngineInterface,
  aim: Aim,
  edit: Promise<Outcome>,
): Promise<Outcome> {
  await showNow($, {})

  const came = await edit
  const isLast = landed(aim, came.is === 'done')

  // Another may have been picked meanwhile.
  if (came.is !== 'done') await showNow($, {})
  else if (
    isLast &&
    !aim.what.startsWith('--') &&
    (await viewOf($)).piece === aim.at
  ) {
    await showNow($, lookOf(aim))
  }

  return came
}

/** Whether a token goes up and down by steps, for it to have a plus. */
export const hasSteps = (
  token: Token,
  { view, system: { tokens } }: Studio,
  by = 1,
): boolean =>
  tokenStep(token, by, tokens, windowOf(view.width)) !== undefined

/** Has a token of the app go up or down, as `stepPiece` does a part. */
export async function stepValue(
  $: EngineInterface,
  studio: Studio,
  token: Token,
  by: number,
): Promise<Outcome> {
  const { mayEdit, notNow, seen, home, view, system } = studio
  const { tokens } = system

  if (!mayEdit) return failed(notNow)
  if (!hasSteps(token, studio, by)) return failed(NO_STEPS)

  const { place, now } = await readied($)
  const { name } = token
  const { aim, was, value } = aimAt<Amount & string>(
    now,
    tokenAim(home, name, ''),
    token.value,
    (from, first) =>
      tokenStep(
        { ...token, value: from },
        by,
        tokens,
        windowOf(view.width),
        first,
      ) ?? from,
  )
  const edit = editDesign($, place, seen, {
    do: 'token',
    name,
    from: was,
    to: value,
    run: aim.run,
  })

  return follow($, aim, edit)
}
