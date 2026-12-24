/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { EngineInterface, RenderElement, RenderInput } from 'claude-code'

import type { View } from '../../types'
import { isOnItsWay, withoutLine } from '../line/act'
import type { Seen } from '../line/act'
import { pickPrint } from '../line/design-acts'
import type { Look } from '../line/design-acts'
import { fingerprint, readLine } from '../line/keep'
import { STATIONS, TITLES, isApprovable } from '../line/moves'
import { placeOf } from '../line/place'
import { contentOf } from './content'
import type { Content, Shown } from './content'
import { flowsTab } from './flows-tab'
import { rowsOf } from './fold'
import { BUTTON_GAP, buttons, heading, item, working } from './parts'
import { isWorking, press } from './press'
import {
  choices,
  onShow,
  picksRow,
  screenRow,
  screenView,
  tabs,
} from './screens-tab'
import type { OnShow, PictureKit } from './screens-tab'
import { shownOf } from './shown'
import { showPane } from './toggle'
import { look as show, viewOf } from './view'

type PaneInput = Extract<RenderInput, { component: 'Pane' }>

export const OPENS_AT_DESIGN =
  'The studio opens at Design, once the brief is approved.'

const APPROVED = 'The design is approved. Reopen it with /factory back design.'

const NO_SCREENS =
  'No screens yet. Claude makes them, and each is here as soon as it is made.'

/** With fewer rows they stand close, and what can be left out is. */
const SHORT = 16

/** With fewer still the field gives its row: the prompt is right below. */
const NO_FIELD = 6

/** The rows around the picture where there is room for all of them. */
const ROWS_AROUND = 13

/** The rows under a screen's words that say where the file is. */
const ROWS_OF_PATH = 4

/** The most that is said beside the buttons before it goes over the picture. */
const MOST_BESIDE = 3

function name({ Text }: PictureKit, { kept: { line } }: Shown) {
  const at = STATIONS.indexOf(line.station) + 1

  return (
    <Text dimColor wrap="end">
      {`${line.name} · ${TITLES[line.station]} ${at}/${STATIONS.length}`}
    </Text>
  )
}

function toLine($: EngineInterface, { Button }: PictureKit) {
  return (
    <Button
      key="line"
      plain
      dimColor
      label="Factory line"
      onPress={() => showPane($, 'factory')}
    />
  )
}

/** With a variant on show there is no approval, which would not be of it. */
function withChoice(content: Content, onShown: OnShow | undefined): Content {
  if (!onShown || onShown.look.pick === 'original') return content

  return {
    ...content,
    buttons: content.buttons.filter(({ press }) => press !== 'approve'),
    hint: 'To approve, use one of these or keep the original first.',
  }
}

/** Whether there is no more to say than that the design waits for them. */
const isCalm = ({ kept: { line, lapse } }: Shown, { isTrouble }: Content) =>
  line.status[line.station] === 'ready' && !lapse && !isTrouble

/** The rows that `told` takes. */
function rowsTold(shown: Shown, content: Content, columns: number): number {
  return content.body
    .flat()
    .reduce(
      (sum, { text }) => sum + rowsOf(text, columns),
      isCalm(shown, content) ? 0 : 1,
    )
}

/** What the line pane says too, but for where to look. */
function told(kit: PictureKit, shown: Shown, content: Content) {
  const { Box } = kit
  const parts = content.body.flat()
  const isQuiet = isCalm(shown, content)

  if (isQuiet && parts.length === 0) return null

  return (
    <Box flexDirection="column">
      {!isQuiet && heading(kit, content.heading, content.isTrouble)}
      {parts.map(each => item(kit, each))}
    </Box>
  )
}

/** Keeps the words first, for them to be there still if this comes to nothing. */
async function ask(
  $: EngineInterface,
  seen: Seen,
  look: Look,
  text: string,
): Promise<void> {
  if (text.trim() === '') return

  await $.state.set({ plugin: 'factory', key: 'words' }, text)
  await press($, seen.station, { do: 'change', seen, look, text })
}

/** What the person can do with the screen on show, right below it. */
function field(
  $: EngineInterface,
  { Input }: PictureKit,
  seen: Seen,
  look: Look,
  words: string | null | undefined,
) {
  // Sent twice from one drawing, as by a double click, it is asked once.
  let sent: string | undefined

  return (
    Input && (
      <Input
        key="change"
        label="Change this screen"
        placeholder="what should be different"
        submitLabel="send"
        {...(words && { value: words })}
        onSubmit={(text: string) => {
          if (text === sent) return undefined

          sent = text

          return ask($, seen, look, text)
        }}
      />
    )
  )
}

/** The variants to look through, and the choice of one. */
function picking(
  $: EngineInterface,
  kit: PictureKit,
  seen: Seen,
  onShown: OnShow,
  print: string,
) {
  const { Box, Button } = kit
  const { look } = onShown

  return (
    <Box columnGap={3} flexWrap="wrap">
      {picksRow($, kit, onShown)}
      <Button
        key="use"
        label={look.pick === 'original' ? 'Keep the original' : 'Use this one'}
        onPress={() => press($, seen.station, { do: 'use', seen, look, print })}
      />
    </Box>
  )
}

/** The line's own buttons, and what else can be asked of Claude. */
function actions(
  $: EngineInterface,
  kit: PictureKit,
  shown: Shown,
  content: Content,
  seen: Seen,
  look: Look | undefined,
) {
  const { Box, Button } = kit

  return (
    <Box columnGap={BUTTON_GAP} flexWrap="wrap">
      {buttons($, kit, shown, content, 0, content.buttons.length)}
      {look && (
        <Button
          key="variants"
          label="Try 3 variants"
          onPress={() => press($, seen.station, { do: 'variants', seen, look })}
        />
      )}
    </Box>
  )
}

/** A glance: a press may not reach what is drawn as a widget. */
function widget(kit: PictureKit, shown: Shown): RenderElement {
  const { Box, Text } = kit
  const content = contentOf(shown, true, true)

  return (
    <Box flexDirection="column">
      {name(kit, shown)}
      {heading(kit, content.heading, content.isTrouble)}
      <Text dimColor>To look through the screens, type /studio.</Text>
    </Box>
  )
}

/** The tab's own rows, over what it shows. */
function above(
  $: EngineInterface,
  kit: PictureKit,
  shown: Shown,
  view: View,
  onShown: OnShow | undefined,
  isShort: boolean,
) {
  const { Box, Button } = kit

  if (isShort) {
    return onShown
      ? [
          <Box justifyContent="space-between" columnGap={2}>
            {screenRow($, kit, onShown)}
            <Box flexShrink={0}>
              <Button
                key="tab-flows"
                plain
                dimColor
                label="○ Flows"
                onPress={() => show($, { tab: 'flows' })}
              />
            </Box>
          </Box>,
          choices($, kit, onShown, true),
        ]
      : [
          <Box justifyContent="space-between" columnGap={2}>
            {tabs($, kit, view)}
            {toLine($, kit)}
          </Box>,
        ]
  }

  return [
    <Box flexDirection="column">
      <Box justifyContent="space-between" columnGap={2}>
        <Box flexShrink={1}>{name(kit, shown)}</Box>
        <Box flexShrink={0}>{toLine($, kit)}</Box>
      </Box>
      {tabs($, kit, view)}
    </Box>,
    onShown && (
      <Box columnGap={4} flexWrap="wrap">
        {screenRow($, kit, onShown)}
        {choices($, kit, onShown, false)}
      </Box>
    ),
  ]
}

/**
 * The design studio: the app's screens as pictures and the jobs they serve,
 * with what the person can ask for and their approval. It reads the files as
 * it is drawn, so it is drawn again after whatever may have changed them; the
 * pictures come beside it, for they take seconds.
 */
export async function studio(
  $: EngineInterface,
  e: PaneInput,
): Promise<RenderElement> {
  // What a surface has not is not there, whatever the types of all say.
  const kit = $.ui.resolve(e) as PictureKit
  const { Box, Text } = kit
  const { surface } = e
  const { placement, bodyColumns: columns, scroll } = e.props

  await $.state.get({ plugin: 'factory', key: 'line' })
  await $.state.get({ plugin: 'factory', key: 'pictures' })

  const { value: words } = await $.state.get({ plugin: 'factory', key: 'words' })
  const view = await viewOf($)
  const place = await placeOf($)
  const { home } = place
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return <Text>{withoutLine(kept)}</Text>
  if (kept.line.station === 'brief') {
    return (
      <Box flexDirection="column">
        <Text>{OPENS_AT_DESIGN}</Text>
        <Box>{toLine($, kit)}</Box>
      </Box>
    )
  }

  const said = await shownOf($, place, kept)

  if (placement === 'widget') return widget(kit, said)

  const rows = scroll.bodyRows
  const isShort = surface === 'terminal' && rows < SHORT
  const isOpen = isApprovable(kept.line.station)
  // First: what is shown was read after it, and is at least as new.
  const now = isOpen ? await fingerprint($, home, 'design') : undefined
  const onShown =
    view.tab === 'screens'
      ? await onShow($, place, view, surface, said.isRunning)
      : undefined
  const flows =
    view.tab === 'flows'
      ? await flowsTab($, kit, home, { isShort, columns })
      : undefined
  const isOld = onShown?.picture?.isOld === true
  const shown: Shown = {
    ...said,
    ...(now !== undefined && { print: isOld ? '' : now }),
  }
  const content = withChoice(contentOf(shown, isShort, true), onShown)
  const seen: Seen = {
    station: kept.line.station,
    systemVersion: kept.line.systemVersion,
  }
  const atWork = working(kit, shown)
  // One thing at a time: what was asked last may still be on its way.
  const isFree = !isWorking(shown.pressed) && !isOnItsWay(shown.going)
  const isBeside =
    surface !== 'terminal' ||
    (!isShort && rowsTold(shown, content, columns) <= MOST_BESIDE)
  const line = isOpen ? told(kit, shown, content) : null
  const hint = isShort ? undefined : content.hint
  const picks = onShown && onShown.picks.length > 0
  // While Claude is at it there is no button to ask for three more.
  const isTaken =
    shown.isRunning ||
    (shown.pressed?.answer?.is === 'asked' && shown.going?.is !== 'missed')

  const below = isOpen
    ? [
        onShown &&
          picks &&
          isFree &&
          picking(
            $,
            kit,
            seen,
            onShown,
            isOld ? '' : await pickPrint($, home, onShown.look),
          ),
        onShown &&
          isFree &&
          !(isShort && rows < NO_FIELD) &&
          field($, kit, seen, onShown.look, words),
        isBeside && line,
        atWork ??
          (content.buttons.length > 0 || (onShown && !picks && !isTaken) ? (
            <Box flexDirection="column">
              <Box justifyContent="space-between" columnGap={2}>
                {actions(
                  $,
                  kit,
                  shown,
                  content,
                  seen,
                  isFree && !picks && !isTaken ? onShown?.look : undefined,
                )}
                {isShort && onShown && (
                  <Box flexShrink={0}>{toLine($, kit)}</Box>
                )}
              </Box>
              {hint && <Text dimColor>{hint}</Text>}
            </Box>
          ) : (
            hint && <Text dimColor>{hint}</Text>
          )),
      ]
    : [
        <Box flexDirection="column">
          {content.body
            .flat()
            .filter(({ text }) => text === shown.pressed?.answer?.text)
            .map(each => item(kit, each))}
          <Text>{APPROVED}</Text>
        </Box>,
      ]

  // Words that leave room have what can be done with them right below.
  const rowsWithin = onShown
    ? onShown.words.length + ROWS_OF_PATH
    : (flows?.rows ?? 1)
  const isLow =
    !isShort && onShown?.picture === undefined && isBeside
      ? rowsWithin + ROWS_AROUND < rows
      : false

  return (
    <Box flexDirection="column" rowGap={isShort ? 0 : 1}>
      {above($, kit, shown, view, onShown, isShort)}
      <Box
        flexDirection="column"
        rowGap={isShort ? 0 : 1}
        {...(!isLow && { overflowY: 'scroll' as const })}
      >
        {!isBeside && line}
        {flows ? (
          flows.drawn
        ) : onShown ? (
          await screenView($, kit, surface, onShown, view, {
            columns,
            rows: Math.max(1, rows - ROWS_AROUND),
          })
        ) : (
          <Text dimColor>{NO_SCREENS}</Text>
        )}
      </Box>
      {below}
    </Box>
  )
}
