/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { ElementTable, RenderElement } from 'claude-code'

import { ENDS, icon } from './drawn'
import type { Icon } from './drawn'

export type Kit = ElementTable<'desktop'>

/** The columns of the panel and of the rail. */
export const SIDE = 28
export const RAIL = 22

/** The rows of a line of the panel, and of a heading's first. */
const LINE = 2
const MINOR = 1.75
const CHOICE = 1.7

/** The one look of what is chosen among several: a quiet fill, and no edge. */
export const fillOf = (isOn: boolean) =>
  ({
    borderStyle: 'round',
    borderColor: isOn ? 'userMessageBackground' : 'transparent',
    ...(isOn && { backgroundColor: 'userMessageBackground' }),
  }) as const

export function tool(
  { Button, Svg }: Kit,
  id: string,
  name: Icon,
  label: string,
  isOn: boolean,
  onPress: () => unknown,
  width = 28,
): RenderElement {
  return (
    <Button key={id} plain label={label} onPress={() => void (isOn && onPress())}>
      <Svg
        source={icon(name, !isOn, width)}
        alt={label}
        width={width}
        height={28}
      />
    </Button>
  )
}

export function choice(
  { Box, Text, Button }: Kit,
  id: string,
  label: string,
  isOn: boolean,
  onPress: () => unknown,
): RenderElement {
  return (
    <Button
      key={id}
      plain
      label={`${label}${isOn ? ', chosen' : ''}`}
      onPress={() => void onPress()}
    >
      <Box paddingX={1} height={CHOICE} alignItems="center" {...fillOf(isOn)}>
        <Text weight="medium" dimColor={!isOn}>
          {label}
        </Text>
      </Box>
    </Button>
  )
}

/** A line of the panel: its name at the left edge, its control at the right. */
export function line(
  { Box }: Kit,
  name: RenderElement,
  control: RenderElement | false,
  high = LINE,
): RenderElement {
  return (
    <Box
      width="100%"
      height={high}
      alignItems="center"
      justifyContent="space-between"
      gap="sm"
    >
      <Box flexShrink={1} overflow="hidden" alignItems="center" gap="sm">
        {name}
      </Box>
      {control}
    </Box>
  )
}

/** A panel's title, one line whatever it says: what is under it never moves. */
export function heading(
  { Box, Text }: Kit,
  title: string,
  hint: string,
  end?: RenderElement | false,
): RenderElement {
  return (
    <Box flexDirection="column" width="100%" paddingBottom={0.5}>
      <Box
        height={CHOICE}
        alignItems="center"
        justifyContent="space-between"
        gap="sm"
      >
        <Box flexShrink={1} overflow="hidden">
          <Text weight="medium" wrap="truncate-end">
            {title}
          </Text>
        </Box>
        {end}
      </Box>
      <Text size="footnote" dimColor wrap="truncate-end">
        {hint}
      </Text>
    </Box>
  )
}

/** One of the values a setting can have. */
export type Choice = {
  id: string
  label: string
  isOn: boolean
  set: () => unknown
}

/** Its value beside the name of a setting, which opens what it can be. */
export type Setting = {
  id: string
  name: string
  value: string
  end?: RenderElement // what closes the line in place of the arrow
  isMinor?: boolean // one of a group's, under the group's own line
  isOpen: boolean
  toggle: () => unknown
}

/**
 * A line that says a value; pressed, it opens what there is to choose from,
 * right under it. One look for all, whatever is set.
 */
export function setting(
  kit: Kit,
  { id, name, value, end, isMinor = false, isOpen, toggle }: Setting,
  within: RenderElement | false,
): RenderElement {
  const { Box, Text, Button, Svg } = kit

  return (
    <Box flexDirection="column" width="100%">
      <Button
        key={`set-${id}`}
        plain
        label={`${name}, ${value}`}
        onPress={() => void toggle()}
      >
        {line(
          kit,
          <Text wrap="truncate-end">{name}</Text>,
          <Box gap="sm" alignItems="center" flexShrink={0}>
            <Text dimColor tabular>
              {value}
            </Text>
            {end ?? (
              <Svg
                source={icon(isOpen ? 'down' : 'go', false, ENDS.go)}
                alt=""
                width={ENDS.go}
                height={28}
              />
            )}
          </Box>,
          isMinor ? MINOR : LINE,
        )}
      </Button>
      {isOpen && within}
    </Box>
  )
}

/** The values as words, in as many rows as they take. */
export function chips(kit: Kit, of: string, all: Choice[]): RenderElement {
  const { Box } = kit

  return (
    <Box width="100%" flexWrap="wrap" gap="xs" paddingBottom={0.5}>
      {all.map(({ id, label, isOn, set }) =>
        choice(kit, `${of}-${id}`, label, isOn, set),
      )}
    </Box>
  )
}
