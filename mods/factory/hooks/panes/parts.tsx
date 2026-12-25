/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { ElementTable, EngineInterface, RenderElement } from 'claude-code'

import { plain } from '../guide/unseen'
import type { Pressable } from '../line/act'
import { workingOn } from './content'
import type { Content, Item, Press, Shown } from './content'
import { isWorking, press } from './press'
import { showPane } from './toggle'

/** What the terminal draws around a button's label. */
export const BUTTON_FRAME = 4

export const BUTTON_GAP = 2

/** What Claude Code can draw everywhere: the elements every surface has. */
export type Kit = Pick<ElementTable, 'Box' | 'Text' | 'Button' | 'Progress'>

/** Something the person must not miss: marked, and not by its colour alone. */
export function marked({ Box, Text }: Kit, text: RenderElement): RenderElement {
  return (
    <Box columnGap={1}>
      <Box flexShrink={0}>
        <Text color="warning" weight="bold">
          !
        </Text>
      </Box>
      <Box flexShrink={1}>{text}</Box>
    </Box>
  )
}

export function item(kit: Kit, { text, isWarning, isDim, isPath }: Item, isCut = false) {
  const { Text } = kit
  const drawn = (
    <Text dimColor={isDim} wrap={isPath ? 'middle' : isCut ? 'end' : 'wrap'}>
      {plain(text)}
    </Text>
  )

  return isWarning ? marked(kit, drawn) : drawn
}

export function heading(kit: Kit, text: string, isTrouble: boolean): RenderElement {
  const { Text } = kit
  const drawn = (
    <Text size="heading" weight="bold">
      {text}
    </Text>
  )

  return isTrouble ? marked(kit, drawn) : drawn
}

/** What a button does, of what is drawn with it. */
function pressableOf(
  what: Exclude<Press, 'studio'>,
  { kept, strays, pressed, print }: Shown,
): Pressable {
  const { station, systemVersion, status } = kept.line
  const seen = { station, systemVersion }

  switch (what) {
    case 'approve':
      return {
        do: 'approve',
        seen: { ...seen, ...(print !== undefined && { print }) },
      }
    case 'again':
    case 'check':
      return { do: what, seen }
    case 'fix':
      return {
        do: 'fix',
        seen,
        problems: pressed?.answer?.problems ?? [],
        isAtWork: status[station] === 'working',
      }
    case 'accept':
    case 'undo':
      return { do: what, seen: strays.paths }
  }
}

/** Takes `$`, so it is a declaration: the buttons are followed into it. */
export function buttons(
  $: EngineInterface,
  { Box, Button }: Kit,
  shown: Shown,
  { buttons: all }: Content,
  from: number,
  to: number,
  note = '', // to be known as one of them is pressed
) {
  const { station } = shown.kept.line

  if (from >= to) return null

  return (
    <Box columnGap={BUTTON_GAP} flexWrap="wrap">
      {all.slice(from, to).map(({ press: what, label, isMain }) => (
        <Button
          key={what}
          label={label}
          variant={isMain ? 'primary' : 'secondary'}
          onPress={() => {
            if (note !== '') $.ui.toast(note)

            return what === 'studio'
              ? showPane($, 'studio')
              : press($, station, pressableOf(what, shown))
          }}
        />
      ))}
    </Box>
  )
}

export function working({ Progress }: Kit, { pressed }: Shown) {
  return pressed && isWorking(pressed) ? (
    <Progress label={workingOn(pressed)} />
  ) : null
}
