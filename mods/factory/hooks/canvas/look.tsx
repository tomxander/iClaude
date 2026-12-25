/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { EngineInterface, RenderElement } from 'claude-code'

import type { SystemPart } from '../../types'
import {
  ENOUGH,
  hexOf,
  lengthAt,
  lengthIn,
  resolved,
} from '../checks/token-colour'
import type { ColourToken } from '../checks/token-colour'
import { inOneLine } from '../docs/tokens'
import type { Token } from '../docs/tokens'
import { oneLine } from '../guide/unseen'
import { look } from '../panes/view'
import { hasSteps, setValue, stepValue } from './change'
import {
  EDGE,
  ENTER,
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
import { PICTURES, colourCard, lengthBar, specimen, windowOf } from './drawn'
import type { Studio } from './gather'
import { amountSaid, isOnColour, isRound, nameOf, typedAs } from './names'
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
      {on.length > 0 && cardsOf($, kit, studio, on, true)}
    </Box>
  )
}

function cardsOf(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  all: ColourToken[],
  isWhole = false, // their names, which are long
): RenderElement {
  const wide = cardIn(studio.inner)

  return cards(
    kit,
    all.map(({ token, solid }) => ({
      id: `set-${token.name}`,
      label: `${nameOf(token)}, ${solid ? hexOf(solid).toUpperCase() : oneLine(token.value, 30)}`,
      name: nameOf(token),
      isOn: false,
      source: colourCard(solid ? hexOf(solid) : 'none', wide, 34),
      set: () => openToChange($, studio, token.name),
    })),
    wide,
    isWhole,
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
      {tones.length > 0 && caption(kit, 'Lighter and darker')}
      {tones.length > 0 && swatches('tone', tones)}
      {hues.length > 0 && room(kit, 1, 8)}
      {hues.length > 0 && caption(kit, 'Other colours, as strong')}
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
            value={inOneLine(token.value)}
            placeholder="Type one, like teal"
            submitLabel={ENTER}
            onSubmit={typed => void change($, studio, token, typed)}
          />,
        ),
      )}
    </Box>
  )
}

/** A font by its name, or by the first that is there of several. */
function oneFont(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  token: Token,
): RenderElement {
  const { Box, Input, Svg } = kit
  const { inner } = studio

  return (
    <Box flexDirection="column">
      {openedHead(kit, `${nameOf(token)} font`, '', () =>
        look($, { open: null }),
      )}
      {room(kit, 1, 8)}
      {inset(
        kit,
        <Svg
          source={specimen(SAMPLE, token.value, inner)}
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
          value={inOneLine(token.value)}
          submitLabel={ENTER}
          onSubmit={typed => void change($, studio, token, typed)}
        />,
      )}
      {room(kit, 1, 8)}
      {said(kit, 'The first of these that a computer has is used.', true)}
    </Box>
  )
}

const SAMPLE = 'The quick brown fox'

/** An A as large as its place among them, in the app's own letters. */
const LETTERS = [
  'caption',
  'footnote',
  'body',
  'heading',
  'title',
  'title',
] as const

/** How wide the picture of a value is. */
const PICTURE = 28

/** A value drawn: a text by its place among the others, a space as long. */
function pictured(
  kit: Kit,
  part: Group,
  at: number,
  length = 0,
  longest = 1,
): RenderElement {
  const { Box, Text, Svg } = kit

  if (part === 'type') {
    return (
      <Box alignItems="center" gap={0}>
        <Text size={LETTERS[Math.min(at, 5)]!} weight="semibold" dimColor>
          A
        </Text>
        {room(kit, 1, 18)}
      </Box>
    )
  }

  return part === 'space' ? (
    <Svg
      source={lengthBar(length / Math.max(longest, 1), PICTURE)}
      alt=""
      width={PICTURE}
      height={18}
    />
  ) : (
    <Svg
      source={PICTURES.corner(length === 0 ? 0 : isRound(length) ? 2 : 1)}
      alt=""
      width={18}
      height={18}
    />
  )
}

/** So many values stand under each other at once. */
const MOST_LINES = 15

/** A group's values, the steps before what is one length for one thing. */
function valuesOf(part: Group, { system: { tokens }, view }: Studio) {
  const all = tokens
    .filter(({ group }) => group === GROUPS[part])
    .map(token => ({
      token,
      // What is worked out from the window as it is in the one on show.
      length: lengthAt(token.value, tokens, windowOf(view.width)),
    }))
  const isStep = ({ token }: (typeof all)[number]) =>
    part !== 'space' || /^\d+$/.test(nameOf(token))
  const steps = all.filter(isStep)

  return {
    steps: steps.length > 0 ? steps : all,
    rest: steps.length > 0 ? all.filter(each => !isStep(each)) : [],
  }
}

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
    .filter(({ length }) => length !== undefined)
    .toSorted((one, other) => one.length! - other.length!)
    .slice(0, MOST_VALUES)
  const longest = few.at(-1)?.length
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
          {few.map(({ length }, at) => (
            <Box flexDirection="column" flexShrink={0}>
              {room(kit, wide, 1)}
              {pictured(kit, part, at, length, longest)}
              <Text size="caption" dimColor tabular>
                {amountSaid(length!, part === 'shape')}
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
  // would leave nothing of them.
  const longest = Math.max(
    ...(steps.length > 0 ? steps : rest).map(({ length = 0 }) => length),
  )
  // They come in two parts where the window has no room for all.
  const all = [...steps, ...rest]
  const isMore = studio.view.isMore === true && all.length > MOST_LINES
  const from = isMore ? MOST_LINES : 0
  const most = isMore ? all.length : MOST_LINES
  // One that is no step is drawn as the step it comes next to.
  const lengths = steps.map(({ length = 0 }) => length)
  const placeOf = (length = 0) =>
    Math.max(0, lengths.filter(each => each <= length).length - 1)
  const line = (
    { token, length }: (typeof steps)[number],
    at: number,
    all: typeof steps,
  ) =>
    valueLine(
      kit,
      pictured(kit, part, all === rest ? placeOf(length) : at, length, longest),
      part === 'space' && /^\d+$/.test(nameOf(token))
        ? `Step ${nameOf(token)}`
        : nameOf(token),
      {
        id: token.name,
        label: nameOf(token),
        text:
          length === undefined || !hasSteps(token, tokens)
            ? inOneLine(
                hasSteps(token, tokens)
                  ? (resolved(token.value, tokens) ?? token.value)
                  : token.value,
              )
            : amountSaid(length, part === 'shape'),
        fields: studio.view.fields ?? 0,
        set: typed =>
          change($, studio, token, part === 'shape' ? typedAs(typed) : typed),
        step: hasSteps(token, tokens)
          ? by => move($, studio, token, by)
          : undefined,
      },
      length === undefined ? undefined : `${amountSaid(length)} now`,
    )

  return (
    <Box flexDirection="column">
      {openedHead(kit, TITLES[part], '', () => goToPart($, 'components'))}
      {room(kit, 1, 4)}
      {all.slice(from, from + most).map((each, at) => {
        const place = from + at - steps.length

        return [
          place === 0 && caption(kit, 'Each for one thing only'),
          place < 0
            ? line(each, from + at, steps)
            : line(each, Math.max(0, place), rest),
        ]
      })}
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
          'Lettering',
          <Box flexDirection="column">
            {fonts.map(token => (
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
                      source={specimen(SAMPLE, token.value, studio.inner)}
                      alt=""
                      width={studio.inner}
                      height={26}
                    />
                    <Text size="footnote" dimColor wrap="truncate-end">
                      {`${nameOf(token)}, ${oneLine(token.value.split(',')[0]!.replace(/["']/g, ''), 24)}`}
                    </Text>
                    {room(kit, 1, 4)}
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
