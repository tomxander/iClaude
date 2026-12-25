/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { EngineInterface, RenderElement } from 'claude-code'

import type { Corner, Piece, PieceStyle, Side } from '../../types'
import { WHITE, parseColour, ratioOf } from '../checks/colour'
import type { Rgb } from '../checks/colour'
import { ENOUGH, hexOf, lengthIn, resolved } from '../checks/token-colour'
import type { ColourToken } from '../checks/token-colour'
import { CORNERS, SIDES } from '../docs/markup'
import type { Token } from '../docs/tokens'
import { oneLine } from '../guide/unseen'
import { placeOf } from '../line/place'
import { NOTHING_BY_HAND, editDesign, tokensFor } from '../line/studio-edit'
import { look } from '../panes/view'
import { amountOf, putBack, setPiece, stepPiece } from './change'
import type { Stepped } from './change'
import {
  CLEAR,
  ENTER,
  LOW_LINE,
  caption,
  cardIn,
  cards,
  halves,
  heading,
  inset,
  named,
  openedHead,
  opener,
  redrawn,
  ringed,
  said,
  section,
  setting,
  tell,
} from './controls'
import type { Amount, Ready } from './controls'
import { PICTURES, letters, arrowOf, colourCard, wayOf } from './drawn'
import type { Way } from './drawn'
import { showNow } from './gather'
import type { Studio } from './gather'
import {
  ROUNDEST,
  amountSaid,
  inWords,
  isRound,
  nameOf,
  typedAs,
} from './names'
import { room, tile } from './parts'
import type { Kit } from './parts'

/** In place of a value that the next picture tells. */
const COMING = '…'

/** In place of the number where the sides have several, as short as that. */
const MIXED = 'Mix'

/** How many ready values stand beside a number. */
const MOST_READY = 3

const NEAR = 0.05

/** Opens a setting in the place of the others, or says why it can't be. */
function openToChange($: EngineInterface, studio: Studio, id: string) {
  if (studio.mayEdit) return look($, { open: id })
  $.ui.toast(studio.notNow)

  return undefined
}

/** Gives the part a look; a field is left with what is so after it. */
async function change(
  $: EngineInterface,
  studio: Studio,
  style: PieceStyle,
  isTyped = false,
): Promise<void> {
  tell($, await setPiece($, studio, style))
  if (isTyped) await redrawn($, studio)
}

async function move(
  $: EngineInterface,
  studio: Studio,
  its: Stepped,
  by: number,
  edges?: (Side | Corner)[],
): Promise<void> {
  tell($, await stepPiece($, studio, its, by, edges))
}

/** A value of the app that a setting can have, and how long it is. */
type Step = { value: string; name: string; length: number }

/** Whether two lengths are said alike: only then a ready one is the chosen. */
const isAlike = (one: number, other: number, isCorner = false) =>
  amountSaid(one, isCorner) === amountSaid(other, isCorner)

const sorted = (all: Step[]) =>
  all
    .toSorted((one, other) => one.length - other.length)
    .filter(
      ({ length }, at, each) =>
        at === 0 || !isAlike(length, each[at - 1]!.length),
    )

/**
 * The ready values that stand beside a number: the same few whatever it is,
 * for none to move as it changes, and the one it has among them.
 */
function readyOf(all: Step[], now: number | undefined): Step[] {
  const steps = sorted(all)
  const from = Math.max(0, Math.floor((steps.length - MOST_READY) / 2))
  const few = steps.slice(from, from + MOST_READY)
  const own = steps.find(
    ({ length }) => now !== undefined && isAlike(length, now),
  )

  if (!own || few.includes(own)) return few

  // It takes the place of the one at its end.
  return own.length < few[0]!.length
    ? [own, ...few.slice(1)]
    : own.length > few.at(-1)!.length
      ? [...few.slice(0, -1), own]
      : sorted([few[0]!, own, few.at(-1)!])
}

/** The app's own lengths of a kind, its steps first where it has such. */
function lengthsOf(
  kind: 'size' | 'space' | 'corner',
  tokens: Token[],
  most: number,
): Step[] {
  const all = tokensFor(kind, tokens).flatMap(token => {
    const length = lengthIn(token.value, tokens)

    return length === undefined || length > most
      ? []
      : [{ value: token.name, name: nameOf(token), length }]
  })
  const steps = all.filter(({ name }) => /^\d+$/.test(name))

  return steps.length >= MOST_READY ? steps : all
}

/** Square and as round as it gets, and between them one of the app's own. */
function cornersOf(tokens: Token[], now: number | undefined): Step[] {
  const all = lengthsOf('corner', tokens, Infinity)
  const own = sorted(all.filter(({ length }) => length > 0 && !isRound(length)))
  const between =
    own.find(({ length }) => now !== undefined && isAlike(length, now)) ??
    own[Math.floor((own.length - 1) / 2)]

  return [
    { value: '0', name: 'None', length: 0 },
    ...(between ? [between] : []),
    {
      ...{ value: '999px', length: 999 },
      ...all.find(({ length }) => isRound(length)),
      name: ROUNDEST,
    },
  ]
}

/** What a line's height can be, as so many times the text's size. */
const LEADINGS = [1.2, 1.4, 1.6]

/** The heights of a line for text of a size: the app's own, if it has any. */
function leadingsOf(size: number, tokens: Token[]): Step[] {
  const own = tokensFor('leading', tokens).flatMap(token => {
    const text = (resolved(token.value, tokens) ?? '').trim()
    const length = /^[\d.]+$/.test(text)
      ? Number(text) * size
      : lengthIn(token.value, tokens)

    return length === undefined
      ? []
      : [{ value: token.name, name: nameOf(token), length }]
  })

  return own.length > 0
    ? own
    : LEADINGS.map(times => {
        const length = Math.round(times * size)

        return {
          value: `${length}px`,
          name: `${times} times the text`,
          length,
        }
      })
}

const WEIGHTS = {
  400: 'Regular',
  500: 'Medium',
  600: 'Semibold',
  700: 'Bold',
}

type Weight = keyof typeof WEIGHTS

/** Three of them: the one between the others is the part's own, if it can. */
const weightsFor = (weight: number): Weight[] => [
  400,
  weight === 600 ? 600 : 500,
  700,
]

/** The one number that the sides named have, or none where they differ. */
function oneOf(
  its: number | number[] | undefined,
  edges: string[] | undefined,
  all: string[],
): number | undefined {
  if (!Array.isArray(its)) return its

  const own = its.filter((_, at) => !edges || edges.includes(all[at]!))

  return own.every(each => Math.abs(each - own[0]!) < NEAR) ? own[0] : undefined
}

/** One line of a length: its ready values, and its number. */
type Line = {
  id: string
  name: string // short, in its column
  label: string // whole
  look: Exclude<Stepped, 'weight'>
  edges?: (Side | Corner)[]
  steps: (now: number | undefined) => Step[]
  picture: (step: number) => string // the first the least of three
  after?: RenderElement
}

function lengthLine(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  { id, name, label, look: its, edges, steps, picture, after }: Line,
): RenderElement {
  const { Svg } = kit
  const { isUnsure, view } = studio
  const all: string[] = its === 'radius' ? CORNERS : SIDES
  const now = oneOf(amountOf(studio.piece!, its), edges, all)
  const styleOf = (value: string) =>
    ({
      [its]: edges
        ? Object.fromEntries(edges.map(edge => [edge, value]))
        : value,
    }) as PieceStyle
  const isCorner = its === 'radius'
  const ready: Ready[] = steps(now).map((step, at) => ({
    id: `${id}-${step.value}`,
    label: `${label}: ${step.name}, ${amountSaid(step.length, isCorner)}`,
    caption: amountSaid(step.length, isCorner),
    isOn: !isUnsure && now !== undefined && isAlike(step.length, now, isCorner),
    picture: picture(at),
    set: () => change($, studio, styleOf(step.value)),
  }))

  return setting(
    kit,
    name,
    ready,
    {
      id,
      label,
      text: isUnsure || now === undefined ? '' : amountSaid(now, isCorner),
      hint: isUnsure ? COMING : MIXED,
      fields: view.fields ?? 0,
      set: typed =>
        change($, studio, styleOf(isCorner ? typedAs(typed) : typed), true),
      step: by => move($, studio, its, by, edges),
    },
    after,
  )
}

/** How large an A stands for each of the three. */
const LETTERS = [9, 12, 16]

const ALIGNED = { left: 'Left', center: 'Middle', right: 'Right' }

/** The size, the weight, the height of a line, and the side it is on. */
function lettering(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement {
  const { Box, Text, Svg } = kit
  const { system, isUnsure, view } = studio
  const { size, weight, leading, align } = studio.piece!
  const tokens = system.tokens
  const fields = view.fields ?? 0
  const sizeAmount = (text: number | undefined): Amount => ({
    id: 'size',
    label: 'Text size',
    text: isUnsure || text === undefined ? '' : amountSaid(text),
    hint: COMING,
    fields,
    set: typed => change($, studio, { size: typed }, true),
    step: by => move($, studio, 'size', by),
  })
  const weights = tokensFor('weight', tokens)
  const written = (value: number) =>
    weights.find(token => token.value.trim() === String(value))?.name ??
    String(value)

  return section(
    kit,
    'Text style',
    <Box flexDirection="column">
      {size !== undefined &&
        setting(
          kit,
          'Size',
          readyOf(lengthsOf('size', tokens, 100), size).map((step, at) => {
            const isOn = !isUnsure && isAlike(step.length, size)

            return {
              id: `size-${step.value}`,
              label: `Text size: ${step.name}, ${amountSaid(step.length)}`,
              caption: amountSaid(step.length),
              isOn,
              picture: letters('A', LETTERS[at]!, 600),
              wide: 21,
              set: () => change($, studio, { size: step.value }),
            }
          }),
          sizeAmount(size),
        )}
      {weight !== undefined &&
        setting(
          kit,
          'Weight',
          weightsFor(weight).map(value => {
            const isOn = !isUnsure && value === weight

            return {
              id: `weight-${value}`,
              label: `Weight: ${WEIGHTS[value]}`,
              caption: String(value),
              isOn,
              picture: letters('Aa', 12, value),
              wide: 21,
              set: () => change($, studio, { weight: written(value) }),
            }
          }),
          {
            id: 'weight',
            label: 'Weight',
            text: isUnsure ? '' : String(weight),
            hint: COMING,
            fields,
            set: typed => change($, studio, { weight: typed }, true),
            step: by => move($, studio, 'weight', by),
          },
        )}
      {leading !== undefined &&
        setting(
          kit,
          'Line height',
          size === undefined
            ? []
            : readyOf(leadingsOf(size, tokens), leading).map((step, at) => ({
                id: `leading-${step.value}`,
                label: `Line height: ${step.name}`,
                caption: amountSaid(step.length),
                isOn: !isUnsure && isAlike(step.length, leading),
                picture: PICTURES.lines(at),
                set: () => change($, studio, { leading: step.value }),
              })),
          {
            id: 'leading',
            label: 'Line height',
            text: isUnsure ? '' : amountSaid(leading),
            hint: COMING,
            fields,
            set: typed => change($, studio, { leading: typed }, true),
            step: by => move($, studio, 'leading', by),
          },
        )}
      {align !== undefined &&
        setting(
          kit,
          'Align',
          (['left', 'center', 'right'] as const).map(value => ({
            id: `align-${value}`,
            label: `Align: ${ALIGNED[value].toLowerCase()}`,
            isOn: !isUnsure && value === align,
            picture: PICTURES[value](),
            set: () => change($, studio, { align: value }),
          })),
          isUnsure ? COMING : ALIGNED[align],
        )}
    </Box>,
  )
}

const PAIRS: { way: Way; edges: Side[]; says: string }[] = [
  { way: 'across', edges: ['left', 'right'], says: 'left and right' },
  { way: 'down', edges: ['top', 'bottom'], says: 'top and bottom' },
]

const SPACES = {
  padding: { name: 'Inside', label: 'Space inside', picture: PICTURES.inside },
  margin: { name: 'Around', label: 'Space around', picture: PICTURES.around },
}

/** The space in it, round it and between what it holds, and its corners. */
function spaces($: EngineInterface, kit: Kit, studio: Studio): RenderElement {
  const { Box, Svg } = kit
  const piece = studio.piece!
  const { tokens } = studio.system
  const all = lengthsOf('space', tokens, 64)
  const steps = (now: number | undefined) => readyOf(all, now)
  const hasSides =
    piece.padding !== undefined ||
    piece.margin !== undefined ||
    piece.radius !== undefined

  const pairs = (which: 'padding' | 'margin') => {
    const { name, label, picture } = SPACES[which]

    return (
      <Box flexDirection="column">
        {PAIRS.map(({ way, edges, says }) =>
          lengthLine($, kit, studio, {
            id: `${which}-${way}`,
            name,
            label: `${label}, ${says}`,
            look: which,
            edges,
            steps,
            picture: at => picture(at, way),
            after: <Svg source={wayOf(way)} alt="" width={9} height={16} />,
          }),
        )}
      </Box>
    )
  }

  return section(
    kit,
    'Space and corners',
    <Box flexDirection="column">
      {piece.padding !== undefined && pairs('padding')}
      {/* Mostly it has none, or as much on all sides. */}
      {piece.margin !== undefined &&
        (piece.margin.every(each => Math.abs(each - piece.margin![0]) < NEAR)
          ? lengthLine($, kit, studio, {
              id: 'margin',
              name: 'Around',
              label: 'Space around, on all sides',
              look: 'margin',
              steps,
              picture: at => PICTURES.around(at),
            })
          : pairs('margin'))}
      {piece.gap !== undefined &&
        lengthLine($, kit, studio, {
          id: 'gap',
          name: 'Between',
          label: 'Space between what it holds',
          look: 'gap',
          steps,
          picture: PICTURES.between,
        })}
      {piece.radius !== undefined &&
        lengthLine($, kit, studio, {
          id: 'radius',
          name: 'Corners',
          label: 'Corners',
          look: 'radius',
          steps: now => cornersOf(tokens, now),
          picture: PICTURES.corner,
        })}
    </Box>,
    hasSides &&
      opener(kit, 'set-sides', 'Each side', () =>
        openToChange($, studio, 'sides'),
      ),
  )
}

const SIDE_NAMES = ['Top', 'Right', 'Bottom', 'Left']
/** Two by two, as they are read, each called as the sides over them are. */
const CORNER_PAIRS = [
  { name: 'Corners at the top', of: [0, 1] },
  { name: 'Corners at the bottom', of: [3, 2] },
]
const CORNER_NAMES = ['Top left', 'Top right', 'Bottom right', 'Bottom left']

/** Twelve lines and four names over them have to fit a low window. */
const LOW_CAPTION = 24

/** Each side and each corner alone. */
function eachSide($: EngineInterface, kit: Kit, studio: Studio): RenderElement {
  const { Box } = kit
  const piece = studio.piece!
  const { tokens } = studio.system
  const all = lengthsOf('space', tokens, 64)
  const steps = (now: number | undefined) => readyOf(all, now)

  return (
    <Box flexDirection="column">
      {openedHead(kit, 'Each side', '', () => look($, { open: null }))}
      {(['padding', 'margin'] as const).map(its => {
        const { label, picture } = SPACES[its]

        return (
          piece[its] !== undefined && (
            <Box flexDirection="column">
              {caption(kit, label, LOW_CAPTION)}
              {SIDES.map((side, at) =>
                lengthLine($, kit, studio, {
                  id: `${its}-${side}`,
                  name: SIDE_NAMES[at]!,
                  label: `${label}, ${side}`,
                  look: its,
                  edges: [side],
                  steps,
                  picture: step =>
                    picture(step, at % 2 === 0 ? 'down' : 'across'),
                }),
              )}
            </Box>
          )
        )
      })}
      {piece.radius !== undefined && (
        <Box flexDirection="column">
          {CORNER_PAIRS.map(({ name, of }) => [
            caption(kit, name, LOW_CAPTION),
            ...of.map((at, place) =>
              lengthLine($, kit, studio, {
                id: `radius-${CORNERS[at]!}`,
                name: place === 0 ? 'Left' : 'Right',
                label: `Corner, ${CORNER_NAMES[at]!.toLowerCase()}`,
                look: 'radius',
                edges: [CORNERS[at]!],
                steps: now => cornersOf(tokens, now),
                picture: PICTURES.corner,
              }),
            ),
          ])}
        </Box>
      )}
      {room(kit, 1, 4)}
    </Box>
  )
}

const rgbOf = (css: string | undefined): Rgb | undefined => {
  const colour = css === undefined ? undefined : parseColour(css)

  return colour && colour.alpha > 0 ? colour.rgb : undefined
}

/** What the part's words lie on: its own fill, or that of what holds it. */
function groundOf({ pieces, piece, system }: Studio): Rgb {
  let its: Piece | undefined = piece

  while (its) {
    const fill = rgbOf(its.fill)

    if (fill) return fill
    its = pieces[its.in]
  }

  return system.colours.find(({ name }) => name === 'bg')?.solid ?? WHITE
}

/** A colour the part can have, and whether its words can be read then. */
type Shade = {
  colour: ColourToken
  hex: string
  isOn: boolean
  isEasy: boolean
}

type Painted = 'fill' | 'ink'

/** The app's colours for a part: those its words can be read with first. */
function shadesFor(studio: Studio, id: Painted): Shade[] {
  const { piece, system, isUnsure } = studio
  const now = rgbOf(piece![id])
  const hex = now && hexOf(now)
  const other = id === 'ink' ? groundOf(studio) : rgbOf(piece!.ink)
  const own = system.colours.filter(({ solid }) => solid)
  // Of two names for one colour, the one that is meant for this.
  const fits = ({ isText }: ColourToken) => isText === (id === 'ink')
  const hexes = [...new Set(own.map(({ solid }) => hexOf(solid!)))]
  const all = hexes.map(each => {
    const same = own.filter(({ solid }) => hexOf(solid!) === each)
    const colour = same.find(fits) ?? same[0]!

    return {
      colour,
      hex: each,
      isOn: !isUnsure && each === hex,
      isEasy: other === undefined || ratioOf(colour.solid!, other) >= ENOUGH,
    }
  })

  return [
    ...all.filter(({ isEasy }) => isEasy),
    ...all.filter(({ isEasy }) => !isEasy),
  ]
}

const MOST_SWATCHES = 5

const PAINTED: Record<Painted, string> = { fill: 'Fill', ink: 'Text' }

/** The first of the colours in a row, and an arrow to all of them. */
function colourLine(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  id: Painted,
): RenderElement {
  const { Box, Text, Button, Svg } = kit
  const all = shadesFor(studio, id)
  const own = all.find(({ isOn }) => isOn)
  const few = all.slice(0, MOST_SWATCHES)

  if (own && !few.includes(own)) few.splice(-1, 1, own)

  return inset(
    kit,
    <Box alignItems="center" gap={0}>
      {named(kit, PAINTED[id], undefined, LOW_LINE)}
      {room(kit, CLEAR - 2, 1)}
      <Box flexGrow={1} gap={0}>
        {few.map(({ colour, hex, isOn }, at) => [
          at > 0 && room(kit, 3, 1),
          ringed(
            kit,
            {
              id: `${id}-${colour.token.name}`,
              label: `${PAINTED[id]}: ${nameOf(colour.token)}`,
              isOn,
            },
            <Svg
              source={colourCard(hex, 22, 22)}
              alt=""
              width={22}
              height={22}
            />,
            () => change($, studio, { [id]: colour.token.name }),
          ),
        ])}
      </Box>
      {room(kit, 6, 1)}
      <Button
        key={`set-${id}`}
        plain
        label={`${PAINTED[id]}: all colours`}
        onPress={() => void openToChange($, studio, id)}
      >
        <Box alignItems="center" gap={0}>
          {room(kit, 4, 28)}
          <Svg source={arrowOf('down')} alt="" width={12} height={16} />
        </Box>
      </Button>
    </Box>,
  )
}

/** The first word of the part, short enough for a card. */
function wordOf({ words, name }: Piece): string {
  const [first = 'Aa'] = (words ?? name)
    .split(/\s+/)
    .filter(each => each !== '')

  return [...first].length > 8 ? 'Aa' : first
}

/** All the colours, by whether the words can be read, and any other. */
function allColours(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  id: Painted,
): RenderElement {
  const { Box, Input } = kit
  const { view, isUnsure } = studio
  const piece = studio.piece!
  const all = shadesFor(studio, id)
  const own = all.find(({ isOn }) => isOn)
  const now = rgbOf(piece[id])
  const hasWords = piece.ink !== undefined
  const ground = hexOf(groundOf(studio))
  const ink = rgbOf(piece.ink)
  const text = wordOf(piece)
  const wide = cardIn(studio.inner)
  const card = ({ colour, hex, isOn }: Shade) => ({
    id: `${id}-${colour.token.name}`,
    label: `${PAINTED[id]}: ${nameOf(colour.token)}`,
    name: nameOf(colour.token),
    isOn,
    source: colourCard(
      id === 'ink' ? ground : hex,
      wide,
      34,
      id === 'ink' ? { text, ink: hex } : ink && { text, ink: hexOf(ink) },
    ),
    set: () => change($, studio, { [id]: colour.token.name }),
  })
  const easy = all.filter(({ isEasy }) => isEasy)
  const faint = all.filter(({ isEasy }) => !isEasy)
  const value = isUnsure
    ? COMING
    : own
      ? nameOf(own.colour.token)
      : now
        ? hexOf(now).toUpperCase()
        : 'None'

  return (
    <Box flexDirection="column">
      {openedHead(kit, PAINTED[id], value, () => look($, { open: null }))}
      {easy.length > 0 &&
        hasWords &&
        caption(
          kit,
          id === 'fill'
            ? 'The words are easy to read on these'
            : 'Easy to read here',
        )}
      {!hasWords && room(kit, 1, 8)}
      {cards(kit, easy.map(card), wide)}
      {faint.length > 0 && room(kit, 1, 8)}
      {faint.length > 0 &&
        caption(kit, id === 'fill' ? 'Too faint on these' : 'Too faint here')}
      {cards(kit, faint.map(card), wide)}
      {room(kit, 1, 14)}
      {section(
        kit,
        'Another colour',
        inset(
          kit,
          <Input
            key={`value-${id}-${view.fields ?? 0}-${own || !now ? '' : hexOf(now)}`}
            value={own || !now || isUnsure ? '' : hexOf(now)}
            placeholder="Type one, like teal"
            submitLabel={ENTER}
            onSubmit={typed => void change($, studio, { [id]: typed }, true)}
          />,
        ),
      )}
    </Box>
  )
}

/** Gives the part other words. */
async function say(
  $: EngineInterface,
  studio: Studio,
  to: string,
): Promise<void> {
  const { piece, screen, view, like, mayEdit, notNow, seen } = studio

  if (to.trim() === piece!.words) return
  if (to.trim() === '' || !mayEdit) {
    $.ui.toast(mayEdit ? 'Type some words, or hide the part.' : notNow)

    // It has its own words again.
    return redrawn($, studio)
  }

  const came = await editDesign($, await placeOf($), seen, {
    do: 'words',
    folder: 'screens',
    name: screen!,
    at: piece!.at,
    tag: piece!.tag,
    isAlike: view.isOne !== true && like.parts > 1,
    from: piece!.words!,
    to: to.trim(),
  })

  tell($, came)
  await (came.is === 'done'
    ? showNow($, { words: to.trim() })
    : redrawn($, studio))
}

function words(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement | false {
  const { Input } = kit
  const piece = studio.piece!

  if (piece.words !== undefined) {
    return section(
      kit,
      'Words',
      inset(
        kit,
        <Input
          key={`words-${piece.at}-${studio.view.fields ?? 0}-${piece.words}`}
          value={piece.words}
          submitLabel={ENTER}
          onSubmit={text => void say($, studio, text)}
        />,
      ),
    )
  }

  return (
    /^(Button|Link)$/.test(piece.kind) &&
    section(
      kit,
      'Words',
      said(kit, 'To change its words, ask Claude below.', true),
    )
  )
}

/** What was opened, in the place of the settings. */
function opened(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement | undefined {
  const { open } = studio.view

  if (!studio.mayEdit) return undefined
  if (open === 'sides') return eachSide($, kit, studio)
  if (
    (open === 'fill' || open === 'ink') &&
    studio.piece![open] !== undefined
  ) {
    return allColours($, kit, studio, open)
  }

  return undefined
}

/** The settings of the part that is picked: only what it has. */
export function pickedPanel(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement {
  const { Box } = kit
  const { view, like, screen } = studio
  const piece = studio.piece!
  const isOne = view.isOne === true
  const isHidden = piece.isHidden === true
  const hasLetters =
    piece.size !== undefined ||
    piece.weight !== undefined ||
    piece.align !== undefined
  const hasSpaces =
    piece.padding !== undefined ||
    piece.margin !== undefined ||
    piece.gap !== undefined ||
    piece.radius !== undefined
  const isMany = like.parts > 1
  const where = like.screens > 1 ? `, on ${like.screens} screens` : ''
  const all = like.parts === 2 ? 'Both' : `All ${like.parts}`
  // How far a change goes, in the line of the hint: the panel stays as high.
  const reach = (
    id: string,
    label: string,
    whole: string,
    isOn: boolean,
    to: boolean,
  ) =>
    tile(
      kit,
      { id, label, whole, isOn, isSmall: true, high: 26 },
      () => look($, { isOne: to }),
    )

  return (
    <Box flexDirection="column">
      {heading(
        kit,
        piece.name,
        isMany && where !== ''
          ? `${piece.kind}${where}`
          : `${piece.kind} on ${inWords(oneLine(screen ?? '', 24))}`,
        () => look($, { piece: null, open: null }),
        isMany && (
          <Box flexShrink={0} gap={0}>
            {room(kit, 6, 1)}
            {reach('reach-all', all, `${all} alike${where}`, !isOne, false)}
            {room(kit, 2, 1)}
            {reach('reach-one', 'Only this', 'Only this one', isOne, true)}
          </Box>
        ),
      )}
      {isHidden
        ? section(
            kit,
            'Hidden',
            said(kit, 'Not on the screen. Show it to change it.', true),
          )
        : (opened($, kit, studio) ?? (
            <Box flexDirection="column">
              {words($, kit, studio)}
              {(piece.fill !== undefined || piece.ink !== undefined) &&
                section(
                  kit,
                  'Colour',
                  <Box flexDirection="column">
                    {piece.fill !== undefined &&
                      colourLine($, kit, studio, 'fill')}
                    {piece.ink !== undefined &&
                      colourLine($, kit, studio, 'ink')}
                  </Box>,
                  undefined,
                  4,
                )}
              {hasLetters && lettering($, kit, studio)}
              {hasSpaces && spaces($, kit, studio)}
            </Box>
          ))}
    </Box>
  )
}

/** Gives the part what it had before the person changed it. */
async function goBack($: EngineInterface, studio: Studio): Promise<void> {
  tell($, await putBack($, studio))
  await redrawn($, studio)
}

/** What stands at the foot of the panel, level with the field for Claude. */
export function pickedFoot(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement {
  const isHidden = studio.piece!.isHidden === true
  const { canPutBack } = studio

  return halves(kit, [
    {
      id: 'hide',
      label: isHidden ? 'Show it' : 'Hide it',
      // Whether it is hidden is read from its file.
      press: () => change($, studio, { isHidden: !isHidden }),
    },
    {
      id: 'as-it-was',
      label: 'Put back',
      isIdle: !canPutBack,
      press: () =>
        canPutBack ? goBack($, studio) : $.ui.toast(NOTHING_BY_HAND),
    },
  ])
}
