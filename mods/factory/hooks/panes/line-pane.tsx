/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type {
  ElementTable,
  EngineInterface,
  RenderElement,
  RenderInput,
} from 'claude-code'

import type { Line, Pressed, Station, Strays } from '../../types'
import { screenNames } from '../docs/files'
import { HOW_TO_LOOK } from '../guide/text'
import { howToGoOn, notFinished, straysTold, withoutLine } from '../line/act'
import { LAPSED, PAST_DESIGN, WHERE_TO_LOOK } from '../line/command'
import { readLine } from '../line/keep'
import type { Kept, Lapse } from '../line/keep'
import { STATIONS, TITLES, isApprovable } from '../line/moves'
import { placeOf } from '../line/place'
import { isWorking, markOf, pressAccept, pressApprove } from './press'

type PaneInput = Extract<RenderInput, { component: 'Pane' }>

type Shown = {
  kept: Kept & { kind: 'line' }
  screens: number
  strays: Strays
  unchecked: string | undefined
  pressed: Pressed | undefined
}

/** One station as its row shows it; `has` is what is there to look at. */
type Row = {
  station: Station
  mark: '✓' | '▶' | ' '
  state: string
  has?: string
}

/** Below this what a station has goes under its state, not beside it. */
const NARROW = 44

/** The longest title, `Design` or `Review`, and the space after it. */
const TITLE_COLUMNS = 8

const WHAT_IS_WRONG = 'Something is wrong with the line'

/** The stations this factory does not run yet. */
const NOT_YET: readonly Station[] = ['review', 'ship']

const hasStrays = ({ paths, isWatchOff }: Strays) =>
  !isWatchOff && paths.length > 0

/** Where the line is, as the first thing the person reads. */
function headingOf({ line, lapse }: Shown['kept'], strays: Strays): string {
  const { station, status } = line

  if (station === 'build') return 'The app can be built now'
  if (!isApprovable(station)) return `The line is at ${TITLES[station]}`
  if (status[station] !== 'ready') return notFinished(station)
  if (hasStrays(strays)) return `The ${station} is ready, but app files changed`

  return lapse
    ? `The ${station} needs your approval again`
    : `The ${station} is ready for you`
}

function stateOf(
  { status, station: current }: Line,
  station: Station,
  lapse: Lapse | undefined,
): string {
  switch (status[station]) {
    case 'approved':
      return 'approved'
    case 'done':
      return 'done'
    case 'ready':
      return lapse ? 'ready, approve again' : 'ready'
    case 'working':
      return 'in progress'
    case 'waiting':
      return NOT_YET.includes(station) && station !== current
        ? 'not available yet'
        : 'waiting'
  }
}

function rowsOf({ kept: { line, lapse }, screens }: Shown): Row[] {
  const at = STATIONS.indexOf(line.station)

  return STATIONS.map((station, index) => {
    const isReached = ['ready', 'approved'].includes(line.status[station])

    return {
      station,
      mark: index < at ? '✓' : index === at ? '▶' : ' ',
      state: stateOf(line, station, lapse),
      ...(station === 'design' &&
        isReached && {
          has: `${screens} ${screens === 1 ? 'screen' : 'screens'} · system v${line.systemVersion}`,
        }),
    }
  })
}

/** What Claude Code can draw everywhere: the elements every surface has. */
type Kit = Pick<ElementTable, 'Box' | 'Text' | 'Button' | 'Progress'>

/** Something the person must not miss: marked, and not by its colour alone. */
function notice({ Box, Text }: Kit, text: string): RenderElement {
  return (
    <Box columnGap={1}>
      <Box flexShrink={0}>
        <Text color="warning" weight="bold">
          !
        </Text>
      </Box>
      <Box flexShrink={1}>
        <Text>{text}</Text>
      </Box>
    </Box>
  )
}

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

/** Why the station can be approved, or what else there is to do at it. */
function guidance({ Text }: Kit, { kept: { line, lapse } }: Shown) {
  const { station, status } = line

  if (!isApprovable(station)) return <Text>{PAST_DESIGN}</Text>
  if (status[station] !== 'ready') return <Text>{howToGoOn(station)}</Text>

  return (
    <Text>
      {lapse && `${LAPSED[lapse]} `}
      {WHERE_TO_LOOK[station]}
    </Text>
  )
}

function workingOn(station: Station, pressed: Pressed | undefined): string {
  if (pressed?.working?.action === 'accept') return 'Keeping these files…'

  // Its screens are looked at in a browser.
  return station === 'design'
    ? 'Checking the design. This can take a while…'
    : `Checking the ${station}…`
}

/** Takes `$`, so it is a declaration: the buttons are followed into it. */
function buttons(
  $: EngineInterface,
  kit: Kit,
  { kept, strays, pressed }: Shown,
) {
  const { Box, Text, Button, Progress } = kit
  const { station, status, systemVersion } = kept.line
  const isHeldBack = isApprovable(station) && hasStrays(strays)
  // It would only be refused, for what is said above already.
  const canApprove =
    isApprovable(station) && status[station] === 'ready' && !isHeldBack

  if (isWorking(pressed)) {
    return (
      <Progress label={workingOn(station, pressed)} />
    )
  }

  if (!canApprove && !isHeldBack) return null

  return (
    <Box flexDirection="column">
      <Box columnGap={2} flexWrap="wrap">
        {isHeldBack && (
          <Button
            key="accept"
            label="Accept these files"
            variant="primary"
            onPress={() => pressAccept($, strays.paths)}
          />
        )}
        {canApprove && (
          <Button
            key="approve"
            label={`Approve the ${station}`}
            variant="primary"
            onPress={() => pressApprove($, { station, systemVersion })}
          />
        )}
        {/* Task 8: "Open studio" goes here, at Design. */}
      </Box>
      {canApprove && (
        <Text dimColor>
          Or type /factory approve. To change something, tell Claude what.
        </Text>
      )}
    </Box>
  )
}

function drawn(
  $: EngineInterface,
  kit: Kit,
  shown: Shown,
  { bodyColumns, placement }: PaneInput['props'],
): RenderElement {
  const { Box, Text } = kit
  const { kept, strays, unchecked, pressed } = shown
  const { line } = kept
  const isWaiting = line.status[line.station] === 'ready'
  const top = (
    <Box flexDirection="column">
      <Text dimColor wrap="end">
        FACTORY {line.name}
      </Text>
      <Text size="heading" weight="bold">
        {headingOf(kept, strays)}
      </Text>
    </Box>
  )

  // A press may not reach what is drawn as a widget.
  if (placement === 'widget') {
    return (
      <Box flexDirection="column">
        {top}
        {isWaiting && <Text dimColor>/factory approve</Text>}
      </Box>
    )
  }

  const answer =
    pressed?.answer?.mark === markOf(line) ? pressed.answer : undefined
  const told = isApprovable(line.station) ? straysTold(strays) : ''
  // Both say what follows the design.
  const isSaid = answer?.isDone === true && !isApprovable(line.station)

  return (
    <Box flexDirection="column" rowGap={1}>
      {top}
      {answer?.isDone && <Text>{answer.text}</Text>}
      {told !== '' && notice(kit, told)}
      {isWaiting && unchecked !== undefined && notice(kit, unchecked)}
      {!isSaid && guidance(kit, shown)}
      {buttons($, kit, shown)}
      {answer?.isDone === false && notice(kit, answer.text)}
      {stations(kit, rowsOf(shown), bodyColumns < NARROW)}
      {isWaiting && line.station === 'design' && (
        <Text dimColor>{HOW_TO_LOOK}</Text>
      )}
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
  const place = await placeOf($)
  const kept = await readLine($, place)

  if (kept.kind === 'none') return <Text>{withoutLine(kept)}</Text>
  if (kept.kind === 'damaged') {
    return (
      <Box flexDirection="column" rowGap={1}>
        {notice(kit, WHAT_IS_WRONG)}
        <Text>{withoutLine(kept)}</Text>
      </Box>
    )
  }

  return drawn(
    $,
    kit,
    {
      kept,
      screens: (await screenNames($, place.home).catch(() => [])).length,
      strays,
      unchecked:
        kept.line.station === 'design' &&
        unchecked?.systemVersion === kept.line.systemVersion
          ? unchecked.text
          : undefined,
      pressed,
    },
    e.props,
  )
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
