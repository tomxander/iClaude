/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { EngineInterface, RenderElement } from 'claude-code'

import type { SystemPart } from '../../types'
import { tokensFor } from '../checks/part-value'
import { ENOUGH, hexOf, lengthIn, resolved } from '../checks/token-colour'
import type { ColourToken } from '../checks/token-colour'
import { amountIn, rangeOf } from '../checks/token-sum'
import type { Amount } from '../checks/token-sum'
import { inOneLine } from '../docs/tokens'
import type { Token } from '../docs/tokens'
import { oneLine } from '../guide/unseen'
import { look } from '../panes/view'
import { hasSteps, setValue, stepValue } from './change'
import {
  EDGE,
  ENTER,
  MOST_TOLD,
  OUT,
  caption,
  cardIn,
  cards,
  heading,
  inset,
  openedHead,
  opener,
  redrawn,
  ringed,
  said,
  section,
  tell,
  valueLine,
} from './controls'
import {
  PICTURES,
  colourCard,
  cornerSign,
  lengthBar,
  letterSign,
  letterSizes,
  letters,
  specimen,
  windowOf,
} from './drawn'
import type { Studio } from './gather'
import {
  amountSaid,
  groundName,
  isOnColour,
  isRound,
  nameOf,
  typedAs,
} from './names'
import { room, tile } from './parts'
import type { Kit } from './parts'
import { shadesOf } from './shades'

type Group = 'type' | 'space' | 'shape'

const GROUPS = { type: 'text', space: 'space', shape: 'radius' } as const

const TITLES: Record<Exclude<SystemPart, 'components'>, string> = {
  colour: 'Colours',
  type: 'Text sizes',
  space: 'Spaces',
  shape: 'Corners',
}

/** The colours that are shown before the rest are asked for: four rows. */
const MOST_COLOURS = 12

/** How many values of a group stand side by side. */
const MOST_VALUES = 6

/** Goes to all values of a group, or back from them. */
function goToPart($: EngineInterface, part: SystemPart) {
  return look($, { part, open: null })
}

/** Opens one value, or says why it can't be changed. */
function openToChange($: EngineInterface, studio: Studio, id: string) {
  if (studio.mayEdit) return look($, { open: id })
  $.ui.toast(studio.notNow)

  return undefined
}

async function change(
  $: EngineInterface,
  studio: Studio,
  token: Token,
  typed: string,
): Promise<void> {
  tell($, await setValue($, studio, token, typed))
  await redrawn($, studio)
}

async function move(
  $: EngineInterface,
  studio: Studio,
  token: Token,
  by: number,
): Promise<void> {
  const { tokens } = studio.system
  const isCorner = token.group === 'radius'

  // Of the roundest a step is seen only from where it stops to be.
  if (isCorner && isRound(lengthIn(token.value, tokens) ?? 0)) {
    if (by > 0) return

    const [largest = 24] = tokens
      .filter(({ group }) => group === 'radius')
      .map(({ value }) => lengthIn(value, tokens) ?? 0)
      .filter(length => length > 0 && !isRound(length))
      .toSorted((one, other) => other - one)

    return change($, studio, token, String(largest))
  }
  tell($, await stepValue($, studio, token, by))
}

/** What text on a colour is written in comes after the colours there are. */
const sorted = (all: ColourToken[]) =>
  all.toSorted(
    (one, other) =>
      Number(isOnColour(one.name)) - Number(isOnColour(other.name)),
  )

/** The colours, and in a group of its own what is written on one of them. */
function colourCards(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  all: ColourToken[],
): RenderElement {
  const { Box } = kit
  const own = all.filter(({ name }) => !isOnColour(name))
  const on = all.filter(({ name }) => isOnColour(name))

  return (
    <Box flexDirection="column">
      {own.length > 0 && cardsOf($, kit, studio, own)}
      {on.length > 0 && own.length > 0 && room(kit, 1, 10)}
      {on.length > 0 && caption(kit, 'Text on a colour')}
      {on.length > 0 && cardsOf($, kit, studio, on)}
    </Box>
  )
}

function cardsOf(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  all: ColourToken[],
): RenderElement {
  const wide = cardIn(studio.inner)

  return cards(
    kit,
    all.map(({ token, name, solid, ground }) => {
      const hex = solid ? hexOf(solid) : 'none'
      const isOn = isOnColour(name)

      return {
        id: `set-${token.name}`,
        label: `${nameOf(token)}${solid ? `, ${hex.toUpperCase()}` : ''}`,
        name: isOn ? groundName(name) : nameOf(token),
        isOn: false,
        // One for text is seen as letters, on the colour that it is for.
        source:
          isOn && solid && ground
            ? colourCard(hexOf(ground), wide, 34, { text: 'Aa', ink: hex })
            : colourCard(hex, wide, 34),
        set: () => openToChange($, studio, token.name),
      }
    }),
    wide,
  )
}

/** One colour of the app: others to try for it, or any that is typed. */
function oneColour(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  { token, solid, isText, ratio, fails }: ColourToken,
): RenderElement {
  const { Box, Input, Svg } = kit
  const hex = solid && hexOf(solid)
  const note = studio.system.notes.get(token.name)
  const own = inOneLine(token.value)
  // One that is mixed or made of another is told as what it comes to.
  const text = /^[a-z]+$/i.test(own)
    ? own
    : ((/^#[\da-f]+$/i.test(own) ? own : hex)?.toUpperCase() ?? '')
  const { tones, hues } = solid ? shadesOf(solid) : { tones: [], hues: [] }
  const swatches = (of: string, all: string[]) =>
    inset(
      kit,
      <Box justifyContent="space-between" gap={0}>
        {all.map((colour, at) =>
          ringed(
            kit,
            // It stands in both rows, and is marked where it has its place.
            {
              id: `${of}-${at}`,
              label: colour,
              isOn: colour === hex && of === 'tone',
            },
            <Svg
              source={colourCard(colour, 24, 24)}
              alt=""
              width={24}
              height={24}
            />,
            () => change($, studio, token, colour),
          ),
        )}
      </Box>,
      14,
    )

  return (
    <Box flexDirection="column">
      {openedHead(kit, nameOf(token), hex?.toUpperCase() ?? '', () =>
        look($, { open: null }),
      )}
      {note !== undefined && said(kit, note, true)}
      {note !== undefined && room(kit, 1, 6)}
      {tones.length > 0 && caption(kit, 'Lighter and darker')}
      {tones.length > 0 && swatches('tone', tones)}
      {hues.length > 0 && room(kit, 1, 8)}
      {hues.length > 0 && caption(kit, 'Other colours')}
      {hues.length > 0 && swatches('hue', hues)}
      {isText && ratio !== undefined && room(kit, 1, 12)}
      {isText &&
        ratio !== undefined &&
        said(
          kit,
          fails
            ? `Hard to read: ${ratio.toFixed(1)} to 1, it needs ${ENOUGH}`
            : `Easy to read: ${ratio.toFixed(1)} to 1`,
          true,
        )}
      {room(kit, 1, 14)}
      {section(
        kit,
        'Another colour',
        inset(
          kit,
          <Input
            key={`value-${token.name}-${studio.view.fields ?? 0}-${token.value}`}
            value={text}
            placeholder="Type one, like teal"
            submitLabel={ENTER}
            onSubmit={typed =>
              void (typed.trim() !== text && change($, studio, token, typed))
            }
          />,
        ),
      )}
    </Box>
  )
}

/** The fonts of one that is made of another, too, by their names. */
const fontsOf = ({ value }: Token, { system: { tokens } }: Studio): string =>
  inOneLine(resolved(value, tokens) ?? '')

/** A font by its name, or by the first that is there of several. */
function oneFont(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  token: Token,
): RenderElement {
  const { Box, Input, Svg } = kit
  const { inner } = studio
  const text = fontsOf(token, studio)

  return (
    <Box flexDirection="column">
      {openedHead(kit, `${nameOf(token)} font`, '', () =>
        look($, { open: null }),
      )}
      {room(kit, 1, 8)}
      {inset(
        kit,
        <Svg
          source={specimen(SAMPLE, text, inner)}
          alt={SAMPLE}
          width={inner}
          height={26}
        />,
      )}
      {room(kit, 1, 8)}
      {inset(
        kit,
        <Input
          key={`value-${token.name}-${studio.view.fields ?? 0}-${token.value}`}
          value={text}
          submitLabel={ENTER}
          onSubmit={typed =>
            void (typed.trim() !== text && change($, studio, token, typed))
          }
        />,
      )}
      {room(kit, 1, 8)}
      {said(kit, 'The first of these that a computer has is used.', true)}
    </Box>
  )
}

const SAMPLE = 'The quick brown fox'

/** How wide the picture of a value is. */
const PICTURE = 28

/** A value of a group, and what it comes to in the window on show. */
type Valued = { token: Token; now: Amount | undefined }

/** Its length in px, where it is one. */
const lengthOf = ({ now }: Valued) =>
  now?.is === 'length' ? now.amount : undefined

const WEIGHT = /-weight(?:-|$)/

/** The sign of each of a group: what a person tells one from another by. */
function signsOf(
  part: Group,
  steps: Valued[],
  rest: Valued[] = [],
  isList = false, // each on a line of its own
): (its: Valued) => string {
  const lengths = steps.map(its => lengthOf(its) ?? 0)
  const inOrder = lengths.toSorted((one, other) => one - other)
  const sizes = letterSizes(inOrder)
  const straight = lengths.filter(length => !isRound(length))
  const last = Math.max(...(part === 'shape' ? straight : lengths), 1)
  // One that is not much more than the steps is in proportion with them.
  const longest = Math.max(
    last,
    ...rest
      .map(its => lengthOf(its) ?? 0)
      .filter(length => part === 'space' && length <= last * 2),
  )

  return its => {
    const length = lengthOf(its)

    if (part === 'space') return lengthBar((length ?? 0) / longest, PICTURE)
    if (part === 'shape') {
      return cornerSign(length ?? 0, longest, isRound(length ?? 0))
    }
    if (length !== undefined && steps.includes(its)) {
      return letterSign(sizes[inOrder.indexOf(length)]!, isList)
    }

    return WEIGHT.test(its.token.name)
      ? letters('Aa', 12, its.now?.amount ?? 400)
      : PICTURES.lines(1)
  }
}

/** How wide and how high the sign is that `source` draws. */
const drawnSign = ({ Svg }: Kit, source: string): RenderElement => {
  const [, width = '18', height = '18'] =
    /width="(\d+)" height="(\d+)"/.exec(source) ?? []

  return (
    <Svg source={source} alt="" width={Number(width)} height={Number(height)} />
  )
}

/** So many values stand under each other at once. */
const MOST_LINES = 14

/** What the values are that come after the steps of a group. */
const OTHERS = {
  type: 'Other text settings',
  space: 'Named spaces',
  shape: '',
}

/** A group's values, the steps before what is one length for one thing. */
function valuesOf(part: Group, { system: { tokens }, view }: Studio) {
  const sizes = tokensFor('size', tokens)
  const all: Valued[] = tokens
    .filter(({ group }) => group === GROUPS[part])
    .map(token => ({
      token,
      // What is worked out from the window as it is in the one on show.
      now: amountIn(token, tokens, windowOf(view.width)),
    }))
  const isStep = ({ token }: Valued) =>
    part === 'type'
      ? sizes.includes(token)
      : part !== 'space' || /^\d+$/.test(nameOf(token))
  const steps = all.filter(isStep)

  return {
    steps: steps.length > 0 ? steps : all,
    rest: steps.length > 0 ? all.filter(each => !isStep(each)) : [],
  }
}

/** A length where a few words are all there is room for. */
const about = (length: number) =>
  amountSaid(Math.abs(length) >= 10 ? Math.round(length) : length)

/** What the number of a share is of, by its unit. */
const SHARES: Record<string, string> = {
  '%': 'Per cent',
  em: 'Times the text size',
  lh: 'Lines high',
  ch: 'Letters wide',
  ic: 'Letters wide',
}

/**
 * What is to be known of a value beside its number, in few words: how it
 * goes with the window, else what the design's file says it is for.
 */
function noteOf({ token, now }: Valued, studio: Studio): string | undefined {
  const { tokens, notes } = studio.system
  const range = rangeOf(token, tokens)
  const word = inOneLine(token.value)

  if (!now) {
    return /^[a-z-]{1,12}$/i.test(word)
      ? `Set as “${word}”`
      : 'Worked out by a browser'
  }
  if (range) {
    const { from, to } = range

    return `${from < to ? 'Grows' : 'Shrinks'} from ${about(from)} to ${about(to)}`
  }
  if (now.is === 'length' && now.more.length > 1) {
    const all = [...new Set(now.more.map(about))]

    return all.length === 1
      ? undefined
      : `Several: ${all.length > 3 ? `${all.slice(0, 3).join(', ')}…` : all.join(', ')}`
  }
  if (now.is === 'share' && now.unit !== '') {
    return SHARES[now.unit.toLowerCase().replace(/^r/, '')] ?? 'Letters high'
  }

  const note = notes.get(token.name)

  // Whole, or as far as its first comma; cut it would say nothing.
  return [note, note?.split(/[,;:(]/)[0]!.trim()].find(
    each => each !== undefined && [...each].length <= MOST_TOLD,
  )
}

/** The number a value has now, as its field has it. */
const numberOf = ({ now }: Valued, part: Group): string =>
  now === undefined
    ? ''
    : now.is === 'length'
      ? amountSaid(now.amount, part === 'shape')
      : String(Number(now.amount.toFixed(3)))

/** The values of a group side by side, which open all of them. */
function valueRow(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  part: Group,
): RenderElement | false {
  const { Box, Text, Button } = kit
  const { steps, rest } = valuesOf(part, studio)
  const few = steps
    .filter(its => lengthOf(its) !== undefined)
    .toSorted((one, other) => lengthOf(one)! - lengthOf(other)!)
    .slice(0, MOST_VALUES)
  const signOf = signsOf(part, few)
  const wide = Math.floor(studio.inner / MOST_VALUES)

  if (steps.length === 0) return false

  return section(
    kit,
    TITLES[part],
    <Button
      key={`row-${part}`}
      plain
      label={`Change the ${TITLES[part].toLowerCase()}`}
      onPress={() => void goToPart($, part)}
    >
      {inset(
        kit,
        <Box gap={0}>
          {few.map(its => (
            <Box flexDirection="column" flexShrink={0}>
              {room(kit, wide, 1)}
              {drawnSign(kit, signOf(its))}
              <Text size="caption" dimColor tabular>
                {numberOf(its, part)}
              </Text>
            </Box>
          ))}
        </Box>,
      )}
    </Button>,
    opener(kit, `part-${part}`, `All ${steps.length + rest.length}`, () =>
      goToPart($, part),
    ),
  )
}

/** All values of a group under each other, each with its number. */
function allValues(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  part: Group,
): RenderElement {
  const { Box } = kit
  const { tokens } = studio.system
  const { steps, rest } = valuesOf(part, studio)
  // The steps are what a bar is seen beside: one large value of the others
  // would leave nothing of them, so its bar is drawn with a break in it.
  const signOf = signsOf(part, steps, rest, true)
  // They come in two parts where the window has no room for all.
  const all = [...steps, ...rest]
  const isMore = studio.view.isMore === true && all.length > MOST_LINES
  const from = isMore ? MOST_LINES : 0
  const most = isMore ? all.length : MOST_LINES
  const shown = all.slice(from, from + most)
  const isGrowing = shown.some(({ token }) => rangeOf(token, tokens))
  const line = (its: Valued) => {
    const { token } = its
    const name = nameOf(token)

    return valueLine(
      kit,
      drawnSign(kit, signOf(its)),
      part === 'space' && /^\d+$/.test(name) ? `Step ${name}` : name,
      {
        id: token.name,
        label: name,
        text: numberOf(its, part),
        hint: '–',
        fields: studio.view.fields ?? 0,
        set: typed =>
          change($, studio, token, part === 'shape' ? typedAs(typed) : typed),
        step: by => move($, studio, token, by),
        isStill: !hasSteps(token, studio),
      },
      noteOf(its, studio),
    )
  }

  return (
    <Box flexDirection="column">
      {openedHead(kit, TITLES[part], '', () => goToPart($, 'components'))}
      {room(kit, 1, 4)}
      {shown.map((each, at) => [
        from + at === steps.length && caption(kit, OTHERS[part]),
        line(each),
      ])}
      {isGrowing && room(kit, 1, 8)}
      {isGrowing &&
        said(
          kit,
          `What grows follows the size of the window. Its number is the one on this ${studio.view.width === 390 ? 'phone' : 'laptop'}.`,
          true,
        )}
      {all.length > MOST_LINES &&
        inset(
          kit,
          tile(
            kit,
            {
              id: 'more-values',
              label: isMore ? 'The first ones' : `${all.length - most} more`,
              isOn: false,
              isSmall: true,
              isRow: true,
              high: 28,
            },
            () => look($, { isMore: !isMore }),
          ),
          EDGE - OUT - 1,
        )}
    </Box>
  )
}

/** What the app's look is made of, each with a way to all of it. */
function overview($: EngineInterface, kit: Kit, studio: Studio): RenderElement {
  const { Box, Text, Button, Svg } = kit
  const { colours, tokens } = studio.system
  const all = sorted(colours)
  const few = all.length > MOST_COLOURS ? all.slice(0, MOST_COLOURS) : all
  const fonts = tokens.filter(({ group }) => group === 'font')

  return (
    <Box flexDirection="column">
      {section(
        kit,
        'Colours',
        colourCards($, kit, studio, few),
        few.length < all.length &&
          opener(kit, 'part-colour', `All ${all.length}`, () =>
            goToPart($, 'colour'),
          ),
      )}
      {fonts.length > 0 &&
        section(
          kit,
          'Fonts',
          <Box flexDirection="column">
            {fonts.map((token, at) => (
              <Button
                key={`set-${token.name}`}
                plain
                label={`${nameOf(token)} font`}
                onPress={() => void openToChange($, studio, token.name)}
              >
                {inset(
                  kit,
                  <Box flexDirection="column">
                    <Svg
                      source={specimen(
                        SAMPLE,
                        fontsOf(token, studio),
                        studio.inner,
                      )}
                      alt=""
                      width={studio.inner}
                      height={26}
                    />
                    <Text size="footnote" dimColor wrap="truncate-end">
                      {`${nameOf(token)}, ${oneLine(fontsOf(token, studio).split(',')[0]!.replace(/["']/g, ''), 24)}`}
                    </Text>
                    {at < fonts.length - 1 && room(kit, 1, 4)}
                  </Box>,
                )}
              </Button>
            ))}
          </Box>,
        )}
      {valueRow($, kit, studio, 'type')}
      {valueRow($, kit, studio, 'space')}
      {valueRow($, kit, studio, 'shape')}
    </Box>
  )
}

/** The values of the app itself, which every screen reads. */
export function lookPanel(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement {
  const { Box } = kit
  const { view, system, mayEdit } = studio
  const open = mayEdit ? view.open : null
  const colour = system.colours.find(({ token }) => token.name === open)
  const font = system.tokens.find(
    ({ name, group }) => group === 'font' && name === open,
  )
  const { part = 'components' } = view

  return (
    <Box flexDirection="column">
      {heading(kit, 'The app’s look', 'A change here reaches every screen')}
      {colour ? (
        oneColour($, kit, studio, colour)
      ) : font ? (
        oneFont($, kit, studio, font)
      ) : part === 'colour' ? (
        <Box flexDirection="column">
          {openedHead(kit, 'Colours', '', () => goToPart($, 'components'))}
          {room(kit, 1, 8)}
          {colourCards($, kit, studio, sorted(system.colours))}
        </Box>
      ) : part === 'components' ? (
        overview($, kit, studio)
      ) : (
        allValues($, kit, studio, part)
      )}
    </Box>
  )
}
