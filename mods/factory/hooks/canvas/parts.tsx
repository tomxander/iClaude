/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { ElementTable, RenderElement } from 'claude-code'

import { icon, sign, strut } from './drawn'
import type { Icon, Sign } from './drawn'

export type Kit = ElementTable<'desktop'>

/** The grid that all stands on, in the app's own pixels. */
export const RAIL = 176
export const SIDE = 300
export const TOP = 52
export const STRIP = 44

/** Room of so many pixels, which a cell is not. */
export const room = ({ Svg }: Kit, width: number, height: number) => (
  <Svg source={strut(width, height)} alt="" width={width} height={height} />
)

/** A line of one pixel along what it stands beside, and at least so long. */
export const rule = (kit: Kit, isUp = false, least = 1): RenderElement => (
  <kit.Box
    flexShrink={0}
    flexDirection={isUp ? 'column' : 'row'}
    backgroundColor="promptBorder"
  >
    {room(kit, 1, least)}
  </kit.Box>
)

/** As wide as that, whatever it holds: what is longer is cut or wrapped. */
export const bounded = (
  kit: Kit,
  width: number,
  children: RenderElement,
): RenderElement => (
  <kit.Box flexDirection="column" flexShrink={0}>
    {room(kit, width, 1)}
    {within(kit, children)}
  </kit.Box>
)

/** What takes the width of what holds it, and never makes that wider. */
export const within = (
  { Box }: Kit,
  children: RenderElement,
): RenderElement => (
  <Box flexDirection="column" width={0} minWidth="100%">
    {children}
  </Box>
)

/** What is one of several to press: words, a sign, or both. */
export type Tile = {
  id: string
  label: string
  whole?: string // where the label is short for it
  isOn: boolean
  width?: number // pixels, for what follows to stay as another is chosen
  high?: number
  isSmall?: boolean
  isQuiet?: boolean // its words are dim until it is chosen
  isRow?: boolean // of a list: as wide as that, and cut where it is longer
  isLong?: boolean // it has three lines before it is cut
  sign?: Sign
  number?: number // before its words, in a column of its own
  isBare?: boolean // the sign alone
  isEdged?: boolean // it asks to be pressed
  isIdle?: boolean // it has nothing to do now
}

/**
 * The one look of what is chosen among several, on the bar, over the canvas
 * and in the lists: a quiet fill in a line of one pixel.
 */
export function tile(
  kit: Kit,
  {
    id,
    label,
    whole = label,
    isOn,
    width,
    high = 32,
    isSmall = false,
    isQuiet = true,
    isRow = false,
    isLong = false,
    sign: its,
    number,
    isBare = false,
    isEdged = false,
    isIdle = false,
  }: Tile,
  onPress: () => unknown,
): RenderElement {
  const { Box, Text, Button, Svg } = kit
  const size = isSmall ? 'footnote' : 'body'
  const isDim = isQuiet && !isOn
  // Over and under words that take more than a line.
  const air = isLong ? 3 : 0
  const side = isRow ? 8 : isSmall ? 8 : 10
  const inner = (
    <Box
      alignItems="center"
      gap={0}
      justifyContent={isRow ? 'flex-start' : 'center'}
    >
      {room(kit, side, high - 4 - air * 2)}
      {its && <Svg source={sign(its)} alt="" width={16} height={16} />}
      {its && !isBare && room(kit, isRow ? 8 : 6, 16)}
      {number !== undefined && (
        <Box flexDirection="column" flexShrink={0}>
          {room(kit, 24, 1)}
          <Text size={size} dimColor={isDim} tabular>
            {String(number)}
          </Text>
          {room(kit, 24, 1)}
        </Box>
      )}
      {!isBare && (
        <Box flexShrink={isRow ? 1 : 0} minWidth={0} overflow="hidden">
          <Text
            size={size}
            weight={isOn || isEdged ? 'medium' : 'regular'}
            dimColor={isDim}
            {...(isLong ? { maxLines: 3 } : { wrap: 'truncate-end' as const })}
          >
            {label}
          </Text>
        </Box>
      )}
      {room(kit, side, high - 4)}
    </Box>
  )

  return (
    <Button
      key={id}
      plain
      label={`${whole}${isOn ? ', chosen' : ''}`}
      onPress={() => void onPress()}
    >
      <Box
        flexDirection="column"
        flexShrink={0}
        borderStyle="round"
        borderColor={
          isOn || (isEdged && !isIdle)
            ? 'promptBorder'
            : isEdged
              ? 'userMessageBackground'
              : 'transparent'
        }
        {...(isOn && { backgroundColor: 'userMessageBackground' as const })}
      >
        {room(kit, width === undefined ? 1 : width - 2, 1 + air)}
        {isRow ? within(kit, inner) : inner}
        {room(kit, 1, 1 + air)}
      </Box>
    </Button>
  )
}

export function tool(
  { Button, Svg }: Kit,
  id: string,
  name: Icon,
  label: string,
  isOn: boolean,
  onPress: () => unknown,
  width = 28,
  why?: () => unknown, // it does nothing now
): RenderElement {
  return (
    <Button
      key={id}
      plain
      label={label}
      onPress={() => void (isOn ? onPress() : why?.())}
    >
      <Svg
        source={icon(name, !isOn, width)}
        alt={label}
        width={width}
        height={28}
      />
    </Button>
  )
}
