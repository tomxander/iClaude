/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type {
  ElementTable,
  EngineInterface,
  RenderElement,
  RenderInput,
} from 'claude-code'

import type { Line } from '../../types'
import { screenNames } from '../docs/files'
import { plain } from '../guide/unseen'
import { withoutLine } from '../line/act'
import type { Pressable } from '../line/act'
import { readLine } from '../line/keep'
import { TITLES } from '../line/moves'
import { placeOf } from '../line/place'
import { commandFor, contentOf, rowsOfLine, workingOn } from './content'
import type { Content, Item, Press, Row, Shown } from './content'
import { foldOf, inFirstRow, rowsOf } from './fold'
import { isWorking, press } from './press'

type PaneInput = Extract<RenderInput, { component: 'Pane' }>

/** Below this what a station has goes under its state, not beside it. */
const NARROW = 44

/** The longest title, `Design` or `Review`, and the space after it. */
const TITLE_COLUMNS = 8

/** What the terminal draws around a button's label. */
const BUTTON_FRAME = 4

const BUTTON_GAP = 2

const WHAT_IS_WRONG = 'Something is wrong with the line'

const MORE = '↓ More below'

/** What Claude Code can draw everywhere: the elements every surface has. */
type Kit = Pick<ElementTable, 'Box' | 'Text' | 'Button' | 'Progress'>

/** Something the person must not miss: marked, and not by its colour alone. */
function marked({ Box, Text }: Kit, text: RenderElement): RenderElement {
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

function item(kit: Kit, { text, isWarning, isDim, isPath }: Item, isCut = false) {
  const { Text } = kit
  const drawn = (
    <Text dimColor={isDim} wrap={isPath ? 'middle' : isCut ? 'end' : 'wrap'}>
      {plain(text)}
    </Text>
  )

  return isWarning ? marked(kit, drawn) : drawn
}

function heading(kit: Kit, text: string, isTrouble: boolean): RenderElement {
  const { Text } = kit
  const drawn = (
    <Text size="heading" weight="bold">
      {text}
    </Text>
  )

  return isTrouble ? marked(kit, drawn) : drawn
}

function name({ Text }: Kit, line: Line): RenderElement {
  return (
    <Text dimColor wrap="end">
      FACTORY {line.name}
    </Text>
  )
}

/** The line as five rows, where there is room beside the chat. */
function stations({ Box, Text }: Kit, rows: Row[], isNarrow: boolean) {
  return (
    <Box flexDirection="column">
      {rows.map(({ station, mark, state, has }) => (
        <Box>
          <Box width={2} flexShrink={0}>
            <Text color={mark === '✓' ? 'success' : 'claude'}>{mark}</Text>
          </Box>
          <Box width={TITLE_COLUMNS} flexShrink={0}>
            <Text
              dimColor={mark === ' '}
              weight={mark === '▶' ? 'bold' : 'regular'}
            >
              {TITLES[station]}
            </Text>
          </Box>
          <Box
            flexDirection={isNarrow ? 'column' : 'row'}
            columnGap={2}
            flexShrink={1}
          >
            <Text dimColor={mark !== '▶'}>{state}</Text>
            {has !== undefined && <Text dimColor>{has}</Text>}
          </Box>
        </Box>
      ))}
    </Box>
  )
}

const inRow = ({ mark, station }: Row) => `${mark} ${TITLES[station]}`.trim()

/** The line as one row, above the prompt. */
function stationRow({ Box, Text }: Kit, rows: Row[], columns: number) {
  const width = rows.reduce((all, row) => all + inRow(row).length + 2, -2)

  return (
    <Box columnGap={width > columns ? 1 : 2}>
      {rows.map(row => (
        <Text
          color={row.mark === '▶' ? 'claude' : undefined}
          weight={row.mark === '▶' ? 'bold' : 'regular'}
          dimColor={row.mark === ' '}
        >
          {inRow(row)}
        </Text>
      ))}
    </Box>
  )
}

/** What a button does, of what is drawn with it. */
function pressableOf(what: Press, { kept, strays, pressed }: Shown): Pressable {
  const { station, systemVersion } = kept.line
  const seen = { station, systemVersion }

  switch (what) {
    case 'approve':
      return { do: 'approve', seen }
    case 'again':
      return { do: 'again', seen }
    case 'fix':
      return { do: 'fix', seen, problems: pressed?.answer?.problems ?? [] }
    case 'accept':
    case 'undo':
      return { do: what, seen: strays.paths }
  }
}

/** Takes `$`, so it is a declaration: the buttons are followed into it. */
function buttons(
  $: EngineInterface,
  { Box, Button }: Kit,
  shown: Shown,
  { buttons: all }: Content,
  from: number,
  to: number,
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
          onPress={() => press($, station, pressableOf(what, shown))}
        />
      ))}
      {/* Task 8: "Open studio" goes here, at Design. */}
    </Box>
  )
}

function working({ Progress }: Kit, { pressed }: Shown) {
  return pressed && isWorking(pressed) ? (
    <Progress label={workingOn(pressed)} />
  ) : null
}

/** Beside the chat: everything, in the order it is needed. */
function docked(
  $: EngineInterface,
  kit: Kit,
  shown: Shown,
  columns: number,
): RenderElement {
  const { Box, Text } = kit
  const content = contentOf(shown, false)
  const atWork = working(kit, shown)

  return (
    <Box flexDirection="column" rowGap={1}>
      <Box flexDirection="column">
        {name(kit, shown.kept.line)}
        {heading(kit, content.heading, content.isTrouble)}
      </Box>
      {content.body.map(part => (
        <Box flexDirection="column">{part.map(each => item(kit, each))}</Box>
      ))}
      {atWork ??
        (content.buttons.length > 0 && (
          <Box flexDirection="column">
            {buttons($, kit, shown, content, 0, content.buttons.length)}
            {content.hint && <Text dimColor>{content.hint}</Text>}
          </Box>
        ))}
      {stations(kit, rowsOfLine(shown), columns < NARROW)}
    </Box>
  )
}

/**
 * Above the prompt, in few rows: what matters most and the main button first,
 * then a sign that there is more, and the rest under it.
 */
function inline(
  $: EngineInterface,
  kit: Kit,
  shown: Shown,
  columns: number,
  rows: number,
): RenderElement {
  const { Box, Text } = kit
  const content = contentOf(shown, true)
  const line = rowsOfLine(shown)
  const has = line.find(row => row.has !== undefined)?.has
  const parts = content.body.flat()
  const atWork = working(kit, shown)
  const all = atWork ? [] : content.buttons
  const hint = atWork ? undefined : content.hint
  const first = inFirstRow(
    all.map(({ label }) => label.length + BUTTON_FRAME),
    columns,
    BUTTON_GAP,
  )
  const rowsIn = (text: string, sign?: boolean) =>
    rowsOf(plain(text), sign ? columns - 2 : columns)
  const room = {
    rows,
    head: 2 + rowsIn(content.heading, content.isTrouble),
    body: parts.map(({ text, isPath, isWarning }) =>
      isPath ? 1 : rowsIn(text, isWarning),
    ),
    action: atWork
      ? rowsIn(workingOn(shown.pressed!), true)
      : Math.min(1, all.length),
    rest: all.length - first + (hint ? rowsIn(hint) : 0),
  }
  const counted = foldOf({ ...room, head: room.head + 1 })
  // What is approved already is no reason to scroll.
  const isMissed =
    has !== undefined && !counted.isWhole && shown.kept.line.station === 'design'
  const fold =
    has !== undefined && counted.isWhole
      ? counted
      : foldOf({ ...room, rest: room.rest + (isMissed ? 1 : 0) })
  const { isWhole, isCut, left } = fold
  // It takes a row that nothing else needs.
  const isCounted =
    fold === counted || (isMissed && !isCut && left > 0)
  // One gap after the line, one before the button.
  const isAiry = isWhole && left >= 2
  const above = parts.slice(0, isCut ? 1 : fold.body)
  const below = parts.slice(fold.body)
  const last = isWhole ? all.length : first
  const count = has !== undefined && <Text dimColor>{has}</Text>
  const more = isWhole ? hint : MORE

  return (
    <Box flexDirection="column">
      <Box key="above" flexDirection="column" rowGap={isAiry ? 1 : 0}>
        <Box flexDirection="column">
          {name(kit, shown.kept.line)}
          {stationRow(kit, line, columns)}
          {isCounted && count}
        </Box>
        <Box flexDirection="column">
          {heading(kit, content.heading, content.isTrouble)}
          {above.map(each => item(kit, each, isCut))}
        </Box>
        {(atWork !== null || all.length > 0 || more !== undefined) && (
          <Box flexDirection="column">
            {atWork ?? buttons($, kit, shown, content, 0, last)}
            {more !== undefined && <Text dimColor>{more}</Text>}
          </Box>
        )}
      </Box>
      {!isWhole && (
        <Box flexDirection="column">
          {below.map(each => item(kit, each))}
          {buttons($, kit, shown, content, last, all.length)}
          {hint && <Text dimColor>{hint}</Text>}
          {isMissed && !isCounted && count}
        </Box>
      )}
    </Box>
  )
}

/** A glance: a press may not reach what is drawn as a widget. */
function widget(kit: Kit, shown: Shown): RenderElement {
  const { Box, Text } = kit
  const content = contentOf(shown, true)
  const command = commandFor(content)

  return (
    <Box flexDirection="column">
      {name(kit, shown.kept.line)}
      {heading(kit, content.heading, content.isTrouble)}
      {command !== undefined && <Text dimColor>{command}</Text>}
    </Box>
  )
}

/**
 * The factory's line beside the chat: where it is and what the person can do
 * now, then every station. What it reads of `$.state` has it drawn again as
 * the line, the strays or a press change; the line itself is read whole, for
 * only that knows of an approval that lapsed.
 */
export async function linePane(
  $: EngineInterface,
  e: PaneInput,
): Promise<RenderElement> {
  const kit: Kit = $.ui.resolve(e)
  const { Box, Text } = kit
  const { placement, bodyColumns, scroll } = e.props

  await $.state.get({ plugin: 'factory', key: 'line' })

  const { value: strays = { paths: [], isWatchOff: false } } =
    await $.state.get({ plugin: 'factory', key: 'strays' })
  const { value: unchecked } = await $.state.get({
    plugin: 'factory',
    key: 'unchecked',
  })
  const { value: pressed } = await $.state.get({
    plugin: 'factory',
    key: 'pressed',
  })
  const { value: turn } = await $.state.get({ plugin: 'factory', key: 'turn' })
  const { value: going } = await $.state.get({
    plugin: 'factory',
    key: 'going',
  })
  const place = await placeOf($)
  const kept = await readLine($, place)

  if (kept.kind === 'none') return <Text>{withoutLine(kept)}</Text>
  if (kept.kind === 'damaged') {
    return (
      <Box flexDirection="column" rowGap={placement === 'inline' ? 0 : 1}>
        {heading(kit, WHAT_IS_WRONG, true)}
        <Text>{withoutLine(kept)}</Text>
      </Box>
    )
  }

  const shown: Shown = {
    kept,
    screens: (await screenNames($, place.home).catch(() => [])).length,
    strays,
    unchecked:
      kept.line.station === 'design' &&
      unchecked?.systemVersion === kept.line.systemVersion
        ? unchecked.text
        : undefined,
    pressed,
    isRunning: turn?.isRunning === true,
    going: going?.station === kept.line.station ? going : undefined,
  }

  switch (placement) {
    case 'widget':
      return widget(kit, shown)
    case 'inline':
      return inline($, kit, shown, bodyColumns, scroll.bodyRows)
    default:
      return docked($, kit, shown, bodyColumns)
  }
}

/** What stands where the line could not be drawn. */
export function brokenPane(
  $: EngineInterface,
  e: PaneInput,
  text: string,
): RenderElement {
  const { Text } = $.ui.resolve(e)

  return <Text>{text}</Text>
}
