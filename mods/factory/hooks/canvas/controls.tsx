/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { EngineInterface, RenderElement } from 'claude-code'

import type { Outcome } from '../../types'
import { look } from '../panes/view'
import { CLOSE_END, STEP, arrowOf, stepper } from './drawn'
import type { Studio } from './gather'
import { SIDE, bounded, room, rule, tile, tool, within } from './parts'
import type { Kit } from './parts'

/**
 * The one grid of the panel: what is free at its sides, and in it the names,
 * the ready values, and the numbers, each in a column of its own.
 */
export const EDGE = 16

/** What a list's tile stands out by, for its words to be in line. */
export const OUT = 8
export const INNER = SIDE - EDGE * 2
const NAMES = 72
/** What is free between a name and the first of the ready values. */
export const CLEAR = 8
const CHOICES = 91
const APART = 5
const FIELD = 62
const NUMBERS = FIELD + STEP * 2

/** One of the ready values: three of them stand in their column. */
const READY = 29

/** What is free round what stands in it, inside its line. */
const AIR = 3

/** How high a line of the panel is, whatever stands in it. */
const LINE = 40

/** What Enter does in a field for one value, as short as it can be said. */
export const ENTER = '↵'

/** Says why a change was not made, or what came with it; one made is seen. */
export function tell(
  $: EngineInterface,
  { is, text, isWarning }: Outcome,
): void {
  if (is === 'failed' || isWarning) {
    $.ui.toast(text)
  }
}

/** As wide as the panel, so far from its sides. */
export const inset = (
  kit: Kit,
  children: RenderElement,
  side = EDGE,
): RenderElement => (
  <kit.Box gap={0}>
    {room(kit, side, 1)}
    <kit.Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
      {within(kit, children)}
    </kit.Box>
    {room(kit, side, 1)}
  </kit.Box>
)

/** A part of the panel under a line, with its name. */
export function section(
  kit: Kit,
  title: string,
  children: RenderElement,
  end?: RenderElement | false,
): RenderElement {
  return (
    <kit.Box flexDirection="column">
      {rule(kit)}
      {room(kit, 1, 6)}
      {inset(kit, titled(kit, title, end))}
      {room(kit, 1, 3)}
      {children}
      {room(kit, 1, 8)}
    </kit.Box>
  )
}

/** A name at the left edge, and at the right what goes with it. */
function titled(
  kit: Kit,
  title: string,
  end?: RenderElement | false,
): RenderElement {
  const { Box, Text } = kit

  return (
    <Box alignItems="center" justifyContent="space-between" gap={0}>
      <Box alignItems="center" flexShrink={1} minWidth={0} gap={0}>
        <Text size="footnote" weight="semibold" wrap="truncate-end">
          {title}
        </Text>
        {room(kit, 1, 24)}
      </Box>
      {end}
    </Box>
  )
}

/** Words at the end of a name, that open more of it. */
export function opener(
  kit: Kit,
  id: string,
  label: string,
  onPress: () => unknown,
): RenderElement {
  const { Box, Text, Button, Svg } = kit

  return (
    <Button key={id} plain label={label} onPress={() => void onPress()}>
      <Box alignItems="center" gap={0}>
        <Text size="footnote" dimColor>
          {label}
        </Text>
        {room(kit, 6, 24)}
        <Svg source={arrowOf('go')} alt="" width={8} height={16} />
      </Box>
    </Button>
  )
}

/**
 * The head of what was opened, in the place of what was there: the way back,
 * its name, and what it is now. The panel's title over it stays.
 */
export function openedHead(
  kit: Kit,
  title: string,
  value: string,
  back: () => unknown,
): RenderElement {
  const { Box, Text, Button, Svg } = kit

  return (
    <Box flexDirection="column">
      {rule(kit)}
      {room(kit, 1, 9)}
      {inset(
        kit,
        <Box alignItems="center" justifyContent="space-between" gap={0}>
          <Button
            key="open-back"
            plain
            label={`Back from ${title}`}
            onPress={() => void back()}
          >
            <Box alignItems="center" gap={0}>
              <Svg source={arrowOf('back')} alt="" width={8} height={16} />
              {room(kit, 8, 24)}
              <Text size="footnote" weight="semibold">
                {title}
              </Text>
            </Box>
          </Button>
          <Text size="footnote" dimColor tabular>
            {value}
          </Text>
        </Box>,
      )}
    </Box>
  )
}

/** What a group of choices has in common. */
export const caption = (kit: Kit, text: string): RenderElement =>
  inset(
    kit,
    <kit.Box alignItems="center" gap={0}>
      <kit.Text size="footnote" dimColor>
        {text}
      </kit.Text>
      {room(kit, 1, 28)}
    </kit.Box>,
  )

/** The panel's title, one line whatever it says, and what it is of. */
export function heading(
  kit: Kit,
  title: string,
  hint: string,
  onClose?: () => unknown,
  isWhole = false, // in as many lines as it takes
): RenderElement {
  const { Box, Text } = kit

  return inset(
    kit,
    <Box flexDirection="column">
      {isWhole && room(kit, 1, 4)}
      <Box alignItems="center" gap={0}>
        <Box
          alignItems="center"
          flexGrow={1}
          flexShrink={1}
          minWidth={0}
          gap={0}
        >
          <Text
            size="heading"
            weight="semibold"
            wrap={isWhole ? 'wrap' : 'truncate-end'}
          >
            {title}
          </Text>
          {/* The first of several lines is level with one alone. */}
          {!isWhole && room(kit, 1, 28)}
        </Box>
        {onClose &&
          tool(
            kit,
            'done',
            'close',
            'Stop changing this part',
            true,
            onClose,
            CLOSE_END,
          )}
      </Box>
      {isWhole && room(kit, 1, 4)}
      <Box alignItems="center" gap={0}>
        <Text size="footnote" dimColor wrap="truncate-end">
          {hint}
        </Text>
        {room(kit, 1, 18)}
      </Box>
      {room(kit, 1, 12)}
    </Box>,
  )
}

/** One of two things to press that share the panel's width. */
export type Half = {
  id: string
  label: string
  isOn?: boolean // the chosen one of the two
  isIdle?: boolean // there is nothing for it to do now
  isEdged?: boolean
  press: () => unknown
}

/** Two that stand side by side, each as wide as half of the panel. */
export function halves(kit: Kit, all: Half[]): RenderElement {
  const { Box } = kit
  const gap = 8
  const least = (INNER - gap) / 2

  return inset(
    kit,
    <Box gap={0}>
      {[0, 1].map(at => {
        const its = all[at]

        return [
          at > 0 && room(kit, gap, 1),
          <Box
            flexDirection="column"
            flexGrow={1}
            flexShrink={1}
            width={0}
            minWidth={0}
          >
            {its &&
              tile(
                kit,
                {
                  id: its.id,
                  label: its.label,
                  isOn: its.isOn ?? false,
                  width: least,
                  high: 30,
                  isSmall: true,
                  isQuiet: (its.isIdle ?? false) || its.isEdged === false,
                  isEdged: its.isEdged ?? true,
                  isIdle: its.isIdle ?? false,
                },
                its.press,
              )}
          </Box>,
        ]
      })}
    </Box>,
  )
}

/** One of the app's ready values, drawn, with its number under it. */
export type Ready = {
  id: string
  label: string
  caption?: string // its number, as the field has it
  isOn: boolean
  picture: string // the source of its drawing
  wide?: number // that is, where it is no square
  set: () => unknown
}

/** A value to be typed, and to be moved by steps. */
export type Amount = {
  id: string
  label: string // whole: `Space inside, left and right`
  text: string // as it is now; '' where it can't be said
  hint?: string // in its place
  fields: number // those drawn so far, for one to have its text anew
  set: (typed: string) => unknown
  step?: ((by: number) => unknown) | undefined
}

/** The field with its minus and plus, as wide in every line. */
function amount(
  kit: Kit,
  { id, label, text, hint = '', fields, set, step }: Amount,
): RenderElement {
  const { Box, Button, Input, Svg } = kit
  const press = (is: 'minus' | 'plus', by: number) =>
    step ? (
      <Button
        key={`${is}-${id}`}
        plain
        label={`${label}, ${is === 'plus' ? 'more' : 'less'}`}
        onPress={() => void step(by)}
      >
        <Svg source={stepper(is, false)} alt="" width={STEP} height={28} />
      </Button>
    ) : (
      room(kit, STEP, 28)
    )

  return (
    // Where an app has buttons with air of their own, the field gives way.
    <Box alignItems="center" flexShrink={1} minWidth={0} gap={0}>
      {press('minus', -1)}
      <Box flexDirection="column" flexShrink={1} minWidth={0}>
        {room(kit, FIELD, 1)}
        {within(
          kit,
          <Input
            // One drawn by a key that was there before keeps its text of then.
            key={`value-${id}-${fields}-${text}`}
            value={text}
            placeholder={hint}
            submitLabel={ENTER}
            onSubmit={typed => void set(typed)}
          />,
        )}
      </Box>
      {press('plus', 1)}
    </Box>
  )
}

/**
 * The names of the settings, in the first column: each in one line, and what
 * stands after it clear of its last letter.
 */
export const named = (
  kit: Kit,
  name: string,
  after?: RenderElement,
): RenderElement =>
  bounded(
    kit,
    NAMES,
    <kit.Box alignItems="center" gap={0}>
      <kit.Box flexShrink={1} minWidth={0} overflow="hidden">
        <kit.Text size="footnote" dimColor wrap="truncate-end">
          {name}
        </kit.Text>
      </kit.Box>
      {after && room(kit, 6, 1)}
      {after}
      {room(kit, 1, LINE)}
    </kit.Box>,
  )

/**
 * A setting, all in one line: its name, the ready values, and the number it
 * has now, which can be any. The number says it, also where it is none of
 * the ready ones and no one of them looks chosen. One that is no number says
 * in its place what is chosen.
 */
export function setting(
  kit: Kit,
  name: string,
  ready: Ready[],
  its: Amount | string,
  after?: RenderElement, // its name
): RenderElement {
  const { Box, Text } = kit
  // It gives way before the field does.
  const air = (wide: number) => (
    <Box flexGrow={wide === APART ? 1 : 0} flexShrink={100} minWidth={0}>
      {room(kit, wide, 1)}
    </Box>
  )

  return inset(
    kit,
    <Box alignItems="center" gap={0}>
      {named(kit, name, after)}
      {air(CLEAR)}
      <Box flexDirection="column" flexShrink={0}>
        {room(kit, CHOICES, 1)}
        <Box justifyContent="space-between" gap={0}>
          {[0, 1, 2].map(at =>
            ready[at] ? choice(kit, ready[at]) : room(kit, READY, 1),
          )}
        </Box>
      </Box>
      {air(APART)}
      {typeof its === 'string'
        ? bounded(
            kit,
            NUMBERS,
            <Box justifyContent="center">
              <Text size="footnote" dimColor>
                {its}
              </Text>
            </Box>,
          )
        : amount(kit, its)}
    </Box>,
  )
}

function choice(
  kit: Kit,
  { id, label, caption: its, isOn, picture, wide, set }: Ready,
): RenderElement {
  const { Box, Text, Button, Svg } = kit
  // A number under it takes some of the height a line has.
  const high = its === undefined ? 18 : 13

  return (
    <Button
      key={id}
      plain
      label={`${label}${isOn ? ', chosen' : ''}`}
      onPress={() => void set()}
    >
      <Box
        flexDirection="column"
        alignItems="center"
        borderStyle="round"
        borderColor={isOn ? 'promptBorder' : 'transparent'}
        {...(isOn && { backgroundColor: 'userMessageBackground' as const })}
      >
        {room(kit, READY - 2, its === undefined ? 7 : AIR)}
        <Svg source={picture} alt="" width={wide ?? high} height={high} />
        {its === undefined ? (
          room(kit, 1, 7)
        ) : (
          <Text size="caption" dimColor={!isOn} tabular>
            {its}
          </Text>
        )}
      </Box>
    </Button>
  )
}

/** A value of the app: what it is called, and its number in the same column. */
export function valueLine(
  kit: Kit,
  picture: RenderElement,
  name: string,
  its: Amount,
  now?: string, // beside what is worked out from the window
): RenderElement {
  const { Box, Text, Input } = kit

  return inset(
    kit,
    <Box flexDirection="column">
      <Box alignItems="center" gap={0}>
        {bounded(kit, 28, <Box>{picture}</Box>)}
        <Box
          alignItems="center"
          flexGrow={1}
          flexShrink={1}
          minWidth={0}
          gap={0}
        >
          <Text size="footnote" wrap="truncate-end">
            {name}
          </Text>
          {room(kit, 1, LINE)}
        </Box>
        {its.step
          ? amount(kit, its)
          : now !== undefined && (
              <Text size="footnote" dimColor tabular>
                {now}
              </Text>
            )}
      </Box>
      {/* What is worked out from the window is changed as it is written. */}
      {!its.step && (
        <Input
          key={`value-${its.id}-${its.fields}-${its.text}`}
          value={its.text}
          submitLabel={ENTER}
          onSubmit={typed => void its.set(typed)}
        />
      )}
      {!its.step && room(kit, 1, 8)}
    </Box>,
  )
}

/** Something to press that is shown by itself, with a ring as it is chosen. */
export function ringed(
  kit: Kit,
  { id, label, isOn }: { id: string; label: string; isOn: boolean },
  picture: RenderElement,
  onPress: () => unknown,
  under?: RenderElement,
): RenderElement {
  const { Box, Button } = kit

  return (
    <Button
      key={id}
      plain
      label={`${label}${isOn ? ', chosen' : ''}`}
      onPress={() => void onPress()}
    >
      <Box flexDirection="column">
        <Box
          borderStyle="round"
          borderColor={isOn ? 'text' : 'transparent'}
          alignItems="center"
          gap={0}
        >
          {room(kit, 1, 1)}
          <Box flexDirection="column">
            {room(kit, 1, 1)}
            {picture}
            {room(kit, 1, 1)}
          </Box>
          {room(kit, 1, 1)}
        </Box>
        {under}
      </Box>
    </Button>
  )
}

/** How wide a card of a colour is, for three to stand in a row. */
export const CARD = 84

/** What a card's ring takes beside it. */
const RING = 2

/** How wide a card is where the panel is wider than beside the canvas. */
export const cardIn = (inner: number) =>
  Math.max(CARD, Math.floor((inner - 7 * 2) / 3))

/**
 * Colours as cards, three to a row, under each other. Where the names are
 * long, each is told in as many lines as it takes.
 */
export function cards(
  kit: Kit,
  all: {
    id: string
    label: string
    name: string
    isOn: boolean
    source: string
    set: () => unknown
  }[],
  wide = CARD,
  isWhole = false,
): RenderElement {
  const { Box, Text, Svg } = kit
  const rows = Array.from({ length: Math.ceil(all.length / 3) }, (_, at) =>
    all.slice(at * 3, at * 3 + 3),
  )

  return inset(
    kit,
    <Box flexDirection="column">
      {rows.map((row, at) => (
        <Box flexDirection="column">
          {at > 0 && room(kit, 1, 6)}
          <Box justifyContent="space-between" gap={0}>
            {[0, 1, 2].map(place => {
              const its = row[place]

              return its
                ? ringed(
                    kit,
                    its,
                    <Svg source={its.source} alt="" width={wide} height={34} />,
                    its.set,
                    <Box gap={0}>
                      {room(kit, RING, 18)}
                      {bounded(
                        kit,
                        wide,
                        <Text
                          size="caption"
                          dimColor={!its.isOn}
                          wrap={isWhole ? 'wrap' : 'truncate-end'}
                        >
                          {its.name}
                        </Text>,
                      )}
                    </Box>,
                  )
                : // As many places in each row, for them to be in line.
                  room(kit, wide + RING * 2, 1)
            })}
          </Box>
        </Box>
      ))}
    </Box>,
    EDGE - RING,
  )
}

/** Has a field of the panel drawn anew, with what is so in it. */
export async function redrawn(
  $: EngineInterface,
  { view }: Studio,
): Promise<void> {
  await look($, { fields: (view.fields ?? 0) + 1 })
}

/** A line of a text, in full. */
export const said = (kit: Kit, text: string, isDim = false): RenderElement =>
  inset(
    kit,
    <kit.Text size="footnote" dimColor={isDim}>
      {text}
    </kit.Text>,
  )
