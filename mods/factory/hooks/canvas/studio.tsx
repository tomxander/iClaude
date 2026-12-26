/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { EngineInterface, RenderElement, RenderInput } from 'claude-code'

import type { Letter, Piece, View } from '../../types'
import { NO_BROWSER } from '../browser/capture'
import { SCREEN_NAME } from '../docs/brief'
import { oneLine, plain } from '../guide/unseen'
import { keepWords } from '../line/design-acts'
import type { DesignAct } from '../line/design-acts'
import type { LineKept } from '../line/change-design'
import { TO_REOPEN } from '../line/command'
import { readLine } from '../line/keep'
import { placeOf } from '../line/place'
import { reopenDesign } from '../line/reopen'
import { redo, undo } from '../line/studio-edit'
import { buttons, item, working } from '../panes/parts'
import { thumbOf, tryAgain } from '../panes/pictures'
import { press } from '../panes/press'
import { look, viewOf } from '../panes/view'
import {
  PIN_ROOM,
  RING,
  blank,
  framed,
  lookFor,
  numbered,
  looksAt,
  placeIn,
  screenOf,
  sign,
  sized,
  strut,
  windowOf,
} from './drawn'
import type { Lying, Pin, Sign } from './drawn'
import { gather, partOf, showUnsure } from './gather'
import type { Drawn, Mode, Option, Stop, Studio } from './gather'
import { STATES, inWords, shortened, titleOf } from './names'
import { EDGE, INNER, tell } from './controls'
import { foot, panel } from './panel'
import {
  RAIL,
  SIDE,
  STRIP,
  TOP,
  bounded,
  room as space,
  rule,
  tile,
  tool,
  within,
} from './parts'
import type { Kit } from './parts'
import type { Spot } from './pointer'

type PaneInput = Extract<RenderInput, { component: 'Pane' }>

/** The modes, each as wide as its name takes when it is chosen. */
const MODES: [Mode, string, number][] = [
  ['design', 'Design', 70],
  ['preview', 'Preview', 78],
  ['variants', 'Variants', 80],
  ['check', 'Check', 68],
]

/** How high a name's line is over a screen, and the air under it. */
const NAME = 28
const UNDER_NAME = 8

/** What is free over the names, under the screens, and under the field. */
const OVER = 24
const FOOT = 40

/** So much of that is the panels' ground, on which the field stands. */
const GROUND = 12
const FIELD = 40

/** Under the field one line has room, whether something is said there or not. */
const LAST = 32

/** What is free between screens, and between variants. */
const GAP = 16
const WIDE_GAP = 32

/** A screen is as large as it is on the phone at the most. */
const LEAST_HIGH = 320
const MOST_HIGH = 844

/** The room there is, in pixels, as far as it can be known. */
type Room = {
  hasRail: boolean
  isRoomy: boolean // for all of the strip, in its words
  isBeside: boolean // the panel stands beside the canvas, not under it
  hasPanel: boolean
  side: number // free at the canvas's sides
  across: number // of the whole pane, about
  width: number // of the canvas in them
  sure: number // the same at the least, or as it is once that is measured
  isMeasured: boolean
  canMeasure: boolean // or will be, in a moment
  high: number // of a screen
}

/** What is free at the canvas's sides, as at those of the panel. */
const MARGIN = 16

/** A column is 7 to 9 pixels in the app, and a row 16 to 20. */
const COLUMN = 8
const LEAST_COLUMN = 7
const ROW = 18
/** With the narrowest letters a row is lower too. */
const LOW_ROW = 16

/** From so many columns on, the lists have room beside a screen and panel. */
const WITH_RAIL = 128

/** From here on all that is over the canvas has, with its words. */
const ROOMY = 152

function roomIn(
  columns: number,
  rows: number,
  studio: Pick<Studio, 'view' | 'mode' | 'options'>,
): Room {
  const hasRail = columns >= WITH_RAIL
  const isBeside = columns >= 70
  const hasPanel = !studio.view.isAll && !isPicking(studio)
  const { cell } = studio.view
  const row = cell !== undefined && cell < 7.3 ? LOW_ROW : ROW
  const taken =
    MARGIN * 2 + (hasRail ? RAIL : 0) + (hasPanel && isBeside ? SIDE + 1 : 0)
  const rest = TOP + STRIP + OVER + NAME + UNDER_NAME + FOOT + FIELD + LAST

  return {
    hasRail,
    isRoomy: columns >= ROOMY,
    isBeside,
    hasPanel,
    side: MARGIN,
    across: columns * (cell ?? COLUMN),
    width: Math.max(160, columns * COLUMN - taken),
    sure: Math.max(140, columns * (cell ?? LEAST_COLUMN) - taken),
    isMeasured: cell !== undefined,
    canMeasure: columns * LEAST_COLUMN > SIDE,
    high: Math.min(MOST_HIGH, Math.max(LEAST_HIGH, (rows || 50) * row - rest)),
  }
}

/** What a panel beside the canvas has under its first line, to the foot. */
const panelIn = ({ hasRail, high }: Room): number =>
  (hasRail ? STRIP : 0) +
  (OVER + NAME + UNDER_NAME + high + FOOT + FIELD + LAST) -
  (OVER_PANEL + UNDER_PANEL)

/** What there is for several to stand in, none of them squeezed. */
const surelyIn = ({ width, sure }: Room) => Math.min(width, sure)

/** Whether what stands on the canvas has no room for whole sentences. */
const isNarrow = (wide: number) => wide < 360

/** Whether there are variants to choose between. */
const isPicking = ({ mode, options }: Pick<Studio, 'mode' | 'options'>) =>
  mode === 'variants' && options.length > 0

const LEAST_ZOOM = 0.25
const MOST_ZOOM = 1.2

/** What a screen can be drawn at with both its sides in sight. */
const mostZoom = ({ sure }: Room, across: number) =>
  Math.min(MOST_ZOOM, Math.floor((sure / across) * 100) / 100)

const inHundredths = (size: number) => Math.round(size * 100) / 100

/** How many stand in a row, and how large each is there at the most. */
type Row = {
  count: number
  scale: number
  down: number // so much of its window is on show, in the screen's pixels
}

/** What each of four has at the least. */
const FOURTH = 248

/**
 * As many screens as there is room for at a size they can be read at: a
 * smaller window has fewer of them, and none is made small for another.
 */
function rowIn(room: Room, { view }: Pick<Studio, 'view'>): Row {
  const { across, down } = windowOf(view.width)
  const zoom =
    room.isRoomy && view.zoom
      ? Math.min(view.zoom, mostZoom(room, across))
      : undefined
  const scale = zoom ?? room.high / down
  const least = zoom ? across * zoom : view.width === 390 ? 232 : 560
  const wide = zoom || room.isMeasured ? room.sure : room.width
  const count = Math.floor((wide + GAP) / (least + GAP))
  // A fourth comes in once the others need not give way much for it.
  const most = (wide - 3 * GAP) / 4 >= Math.max(least, FOURTH) ? 4 : 3

  return {
    count: Math.min(most, Math.max(1, count)),
    scale,
    // One that is made larger is cut there, and one goes on to see the rest:
    // the page stays as high, and the field where it is.
    down: Math.min(down, Math.round(room.high / scale)),
  }
}

/**
 * How large that is on the canvas: at the least and at the most, which are one
 * as soon as the canvas is measured.
 */
function drawnIn(
  room: Room,
  { count, scale }: Row,
  { view, stops }: Pick<Studio, 'view' | 'stops'>,
): { least: number; most: number } {
  if (view.zoom && room.isRoomy) return { least: scale, most: scale }

  const shown = Math.min(count, Math.max(stops.length, 1))
  const fitted = Math.min(
    scale,
    (room.sure - (shown - 1) * GAP) / shown / windowOf(view.width).across,
  )

  return { least: fitted, most: room.isMeasured ? fitted : scale }
}

/** The name over a screen, at one height in every mode. */
function named(
  kit: Kit,
  name: string,
  isOn: boolean,
  end?: RenderElement | false,
  under = UNDER_NAME,
  after?: RenderElement | false,
): RenderElement {
  const { Box, Text } = kit

  return (
    <Box flexDirection="column">
      {within(
        kit,
        <Box alignItems="center" gap={0}>
          <Box
            alignItems="center"
            flexGrow={1}
            flexShrink={1}
            minWidth={0}
            gap={0}
          >
            <Box flexShrink={1} minWidth={0} overflow="hidden">
              <Text
                weight={isOn ? 'semibold' : 'medium'}
                dimColor={!isOn}
                wrap="truncate-end"
              >
                {name}
              </Text>
            </Box>
            {after}
          </Box>
          {end}
          {space(kit, 1, NAME)}
        </Box>,
      )}
      {under > 0 && space(kit, 1, under)}
    </Box>
  )
}

/** What leads on from a screen, with its arrow right after the words. */
function leading(
  kit: Kit,
  { isLeading, words }: Stop,
  before = 8, // free between it and a name
): RenderElement | false {
  const { Box, Text, Svg } = kit

  return (
    isLeading &&
    // An arrow alone would not say what it is for.
    words !== undefined &&
    words !== '' && (
      <Box alignItems="center" flexShrink={1} minWidth={0} gap={0}>
        {before > 0 && space(kit, before, 16)}
        <Box flexShrink={1} minWidth={0} overflow="hidden">
          <Text size="footnote" dimColor wrap="truncate-end">
            {words}
          </Text>
        </Box>
        {/* The arrow has some room of its own before it. */}
        {space(kit, 2, 16)}
        <Svg source={sign('arrow')} alt="leads on" width={16} height={16} />
      </Box>
    )
  )
}

type Board = {
  key: string
  name: string
  drawn: Drawn | undefined
  page: 390 | 1440
  isOn: boolean
  end?: RenderElement | false // of the line with its name
  foot?: RenderElement | false
  after?: RenderElement | false // the name
  isWalk?: boolean
  spots: Spot[]
}

/** Has what stands over and under a screen begin and end where that does. */
const inRing = (
  kit: Kit,
  children: RenderElement,
  free: number,
): RenderElement => (
  <kit.Box gap={0}>
    {space(kit, free, 1)}
    <kit.Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
      {children}
    </kit.Box>
    {space(kit, free, 1)}
  </kit.Box>
)

/** One screen on the canvas under its name, with what can be pressed on it. */
function board(
  $: EngineInterface,
  kit: Kit,
  {
    key,
    name,
    drawn,
    page,
    isOn,
    end,
    foot,
    after,
    isWalk = false,
    spots,
  }: Board,
  lying: Lying,
): RenderElement {
  const { Box, Text, Button, Svg, Client } = kit
  const window = windowOf(page)
  const { across, round } = window
  const { scale, picked, down = window.down, free = 0 } = lying
  const { capture, failure } = drawn ?? {}
  const source = capture
    ? screenOf(capture, lying).source
    : blank(
        Math.round(across * scale) + free * 2,
        Math.round(down * scale) + free * 2,
        round * scale,
        free,
      )
  const at = picked
    ? spots.findIndex(({ post }) => (post as { at?: number }).at === picked.at)
    : -1
  const says =
    isOn && drawn?.isOld && drawn.isComing ? ', drawing it again' : ''
  const over = named(kit, `${name}${says}`, isOn, end, UNDER_NAME - free, after)

  const content = (
    <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
      {free > 0 ? inRing(kit, over, free) : over}
      {/* As large as it says, or as there is room for: it has no width of its
          own to keep. */}
      <Box position="relative" flexDirection="column" minWidth={0}>
        <Svg source={source} alt={`${name}, on the canvas`} />
        {failure ? (
          <Box
            position="absolute"
            top={0}
            left={0}
            right={0}
            bottom={0}
            flexDirection="column"
            alignItems="center"
            justifyContent="center"
            padding="lg"
            gap="sm"
          >
            <Text size="footnote" dimColor>
              {`There is no picture of ${name}: ${plain(failure.failed)}.`}
            </Text>
            <Button
              key={isOn ? 'try-again' : `try-again-${key}`}
              label="Try again"
              onPress={() => tryAgain($)}
            />
          </Box>
        ) : (
          spots.length > 0 && (
            <Box position="absolute" top={0} left={0} right={0} bottom={0}>
              <Client
                key={`canvas-${key}`}
                module="./pointer.tsx"
                props={{ spots, picked: at, isWalk }}
                width="100%"
                height="100%"
              />
            </Box>
          )
        )}
      </Box>
    </Box>
  )

  return (
    <Box
      key={`board-${key}`}
      flexDirection="column"
      flexShrink={1}
      minWidth={0}
    >
      {content}
      {foot && free > 0 ? inRing(kit, foot, free) : foot}
    </Box>
  )
}

/** Spots on a screen, as shares of its drawing with the room round that. */
const inRoom = (
  spots: Spot[],
  { scale, down, free = 0 }: Lying,
  page: 390 | 1440,
): Spot[] => {
  if (free === 0) return spots

  const window = windowOf(page)
  const wide = Math.round(window.across * scale)
  const tall = Math.round((down ?? window.down) * scale)
  const across = wide + free * 2
  const high = tall + free * 2

  return spots.map(({ box: [x, y, w, h], post }) => ({
    post,
    box: [
      (x * wide + free) / across,
      (y * tall + free) / high,
      (w * wide) / across,
      (h * tall) / high,
    ],
  }))
}

/** The parts of a screen that can be pressed, as shares of its window. */
function spotsOf(
  { capture, screen }: Drawn,
  { look = 0, down }: Lying,
  postOf: (piece: Piece) => unknown,
): Spot[] {
  if (!capture) return []

  const window = windowOf(capture.w === 390 ? 390 : 1440)
  const { across } = window
  const high = down ?? window.down

  return (capture.pieces ?? []).flatMap(piece => {
    const place = piece.w > 0 && placeIn(capture, piece, look, high)
    const post = place ? postOf(piece) : undefined

    return !place || post === undefined
      ? []
      : [
          {
            post: { screen, ...(post as object) },
            box: [
              piece.x / across,
              place.top / high,
              piece.w / across,
              place.tall / high,
            ] as Spot['box'],
          },
        ]
  })
}

/** The whole of a drawing as one thing to press. */
const whole = (post: unknown): Spot[] => [{ box: [0, 0, 1, 1], post }]

/** What the check found on a screen, as numbers on its parts. */
const pinsOf = (
  { troubles }: Studio,
  drawn: Drawn | undefined,
): (Omit<Pin, 'piece'> & { piece: Piece | undefined })[] =>
  troubles.flatMap((trouble, at) => {
    if (!drawn || trouble.screen !== drawn.screen) return []

    const piece = partOf(trouble, drawn.capture)
    // What is wrong with a part at another of its states is seen there.
    const isElsewhere =
      trouble.from === 'measure' && !piece && trouble.state !== drawn.state

    return isElsewhere ? [] : [{ number: at + 1, piece }]
  })

/** The numbers themselves to press, over the parts they are on. */
const pinSpots = (drawn: Drawn, lying: Lying): Spot[] => {
  if (!drawn.capture || !lying.pins?.length) return []

  const { width, height, badges } = screenOf(drawn.capture, lying)
  const { free = 0 } = lying

  return badges.map(({ number, x, y }) => ({
    post: { mark: number - 1, screen: drawn.screen },
    box: [
      (x + free - 12) / (width + free * 2),
      (y + free - 12) / (height + free * 2),
      24 / (width + free * 2),
      24 / (height + free * 2),
    ],
  }))
}

/** The numbers of what is no one part's, after the screen's name. */
function looseOf(
  $: EngineInterface,
  kit: Kit,
  numbers: number[],
  screen: string,
): RenderElement | false {
  const { Box, Button, Svg } = kit

  return (
    numbers.length > 0 && (
      <Box alignItems="center" flexShrink={0} gap={0}>
        {numbers.map(number => [
          space(kit, 6, 1),
          <Button
            key={`pin-${number}`}
            plain
            label={`Number ${number}, on the whole screen`}
            onPress={() => pressedOn($, { mark: number - 1, screen })}
          >
            <Svg source={numbered(number)} alt="" width={24} height={24} />
          </Button>,
        ])}
      </Box>
    )
  )
}

/** The words that go on or back, so far under what is seen of it. */
const UNDER_SCREEN = 8

/** Goes on to see the rest, as far under what is cut in every mode. */
function lookOn(
  $: EngineInterface,
  kit: Kit,
  at: number,
  looks: number,
  free = 0, // under a screen, in its own drawing
  other?: { key: string; goes: Partial<View> }, // one that is not looked at yet
): RenderElement | false {
  const { Box, Text, Button } = kit
  const word = (id: string, label: string, to: number) => (
    <Button
      key={other ? `${id}-${other.key}` : id}
      plain
      label={label}
      onPress={() => void look($, { ...other?.goes, section: to })}
    >
      <Box flexDirection="column">
        {free < UNDER_SCREEN && space(kit, 1, UNDER_SCREEN - free)}
        <Box alignItems="center" gap={0}>
          {space(kit, 1, FOOT - GROUND - UNDER_SCREEN)}
          <Text size="footnote" dimColor>
            {label}
          </Text>
        </Box>
      </Box>
    </Button>
  )

  return (
    looks > 1 && (
      <Box justifyContent="center" gap="md">
        {at > 0 && word('look-back', 'Back up', at - 1)}
        {at < looks - 1 && word('look-on', 'More below', at + 1)}
      </Box>
    )
  )
}

/** The screens of a row that are on show: the one looked at among them. */
export function inSight(
  { stops, here }: Pick<Studio, 'stops' | 'here'>,
  count: number,
): number[] {
  // The one before it stays as long as there is room for two: what is made
  // larger is still where it was.
  const before = Math.min(1, count - 1)
  const from = Math.max(0, Math.min(here - before, stops.length - count))

  return stops.map((_, at) => at).slice(from, from + count)
}

/**
 * The room for numbers round a screen. In the moment before the canvas is
 * measured a screen shrinks as it has to, and that would with it: so there is
 * none yet, and the numbers stand on the screen's own edge.
 */
const roundIn = ({ isMeasured, canMeasure }: Room) =>
  isMeasured || !canMeasure ? PIN_ROOM : 0

/** Whether a laptop's screen leaves much free under it, and is whole. */
function isLow(studio: Studio, room: Room, row: Row): boolean {
  const scale = room.isMeasured ? drawnIn(room, row, studio).most : row.scale

  return (
    studio.view.width === 1440 &&
    windowOf(1440).down * scale + OVER <= room.high
  )
}

/** The screen on show between those that are come from and gone on to. */
function flow(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  room: Room,
  { count, down, ...its }: Row,
): RenderElement {
  // As large as it is seen: what is round it would else shrink with it.
  const scale = room.isMeasured
    ? drawnIn(room, { count, down, ...its }, studio).most
    : its.scale
  const free = roundIn(room)
  const { mode, main, piece, state, view, stops, here, troubles } = studio
  const isPreview = mode === 'preview'
  const isCheck = mode === 'check'
  const mark = isCheck ? troubles[view.mark ?? -1] : undefined
  const shown = inSight(studio, count)
  const boards = shown.map(at => {
    const stop = stops[at]!
    const isMain = at === here
    const isFirst =
      isMain ||
      (stop.screen !== stops[here]?.screen &&
        shown.find(each => stops[each]!.screen === stop.screen) === at)
    const drawn = isMain ? main : stop.drawn
    // One screen can be there twice, at two of its states.
    const key = isFirst ? stop.screen : `${stop.screen}-${at}`
    const looks = drawn?.capture ? looksAt(drawn.capture, down) : 1
    const goes: Partial<View> =
      isPreview && stop.step !== undefined
        ? { step: stop.step }
        : { screen: stop.screen, state: stop.state }
    const all = isCheck && isFirst ? pinsOf(studio, drawn) : []
    const lying: Lying = {
      scale,
      down,
      // In every mode, for a screen to be as large where it has numbers.
      free,
      ...(isMain && { look: view.section }),
      ...(isMain && piece && { picked: piece }),
      ...(mark &&
        isFirst &&
        drawn?.screen === mark.screen && {
          picked: partOf(mark, drawn?.capture),
        }),
      isDim: isPreview && !isMain,
      pins: all.flatMap(({ number, piece: on }) =>
        on ? [{ number, piece: on }] : [],
      ),
    }
    const spots =
      !drawn || (isMain && drawn.isOld)
        ? // While a new picture comes, the old one's parts may have moved.
          []
        : [
            ...inRoom(
              isMain
                ? spotsOf(drawn, lying, ({ at: its, to }) =>
                    isPreview
                      ? to === undefined
                        ? undefined
                        : { to }
                      : { at: its },
                  )
                : whole(goes),
              lying,
              view.width,
            ),
            ...pinSpots(drawn, lying),
          ]

    return board(
      $,
      kit,
      {
        key,
        name: titleOf(stop.screen, isMain ? state : stop.state),
        drawn,
        page: view.width,
        isOn: isMain,
        end: leading(kit, stop),
        after: looseOf(
          $,
          kit,
          all.flatMap(({ number, piece: its }) => (its ? [] : [number])),
          stop.screen,
        ),
        foot: isMain
          ? lookOn($, kit, Math.min(view.section, looks - 1), looks, free)
          : lookOn($, kit, 0, looks, free, { key, goes }),
        isWalk: isPreview,
        spots,
      },
      lying,
    )
  })

  return row(kit, boards, GAP - free * 2)
}

/**
 * Side by side, so far apart whatever is free beside them; or spread, with what
 * is free between them.
 */
const row = (
  kit: Kit,
  all: RenderElement[],
  gap: number,
  isSpread = false,
): RenderElement => (
  <kit.Box
    alignItems="flex-start"
    justifyContent={isSpread ? 'space-between' : 'flex-start'}
    gap={0}
  >
    {all.flatMap((each, at) =>
      at === 0 || gap === 0 ? [each] : [space(kit, gap, 1), each],
    )}
  </kit.Box>
)

/** What a small letter takes in a sentence. */
const LETTER_SAID = 5.6

/** What is said of a variant under it. */
const saidOf = ({ pick, bets, why }: Option): string => {
  if (pick === 'original') return 'The screen as it is.'

  // What it bets on is told as `On the whole list: ...`.
  const said = why ?? (bets ?? '').trim().replace(/^on /i, '')
  // What is before a colon stands beside its letter already.
  const [, rest = said] = /^[^.,;:]{1,30}:\s+(\S.*)$/s.exec(said) ?? []

  return rest.charAt(0).toUpperCase() + rest.slice(1)
}

/** What a variant bets on in a few words, to stand beside its letter. */
function shortOf({ bets, why }: Option): string {
  const [first = ''] = (bets ?? why ?? '')
    .trim()
    .replace(/^on /i, '')
    .split(/[.,;:]|\s(?:that|which|with|you|so|and|in|where|for)\s/)

  return inWords(shortened(plain(first), 30))
}

const asSentence = (text: string) =>
  text === '' || /[.!?…]$/.test(text) ? text : `${text}.`

/** How the variants stand. */
type Beside = {
  count: number // side by side
  pages: number // of them, one row at a time
  gap: number // between them, at the least
  scale: number
  isSpread: boolean // from one side of the canvas to the other
  page: number // how high a row is, from the names to the last words
}

/** A line of what is said under a variant, and what is free over the first. */
const SAID = 20
const UNDER_VARIANT = 12
const MOST_SAID = 5

/** What stays free at the end of a line, before a word that goes on. */
const WORD = 24

/** From here on what is left over between two would tear them apart. */
const MOST_BETWEEN = 160

/** As many side by side as have room to be compared. */
function besideIn({ options, view }: Studio, room: Room): Beside {
  const { across, down } = windowOf(view.width)
  const least = view.width === 390 ? 192 : 360
  const free = surelyIn(room)
  const fits = Math.floor((free + GAP) / (least + GAP))
  const count = Math.min(options.length, Math.max(1, fits))
  const gap =
    (free - (count - 1) * WIDE_GAP) / count >= least ? WIDE_GAP : GAP
  const wide = (free - (count - 1) * gap) / count
  const longest = Math.max(
    0,
    ...options.map(option => {
      const its = option.why === undefined ? '' : 'Recommended. '

      return (its + saidOf(option)).length * LETTER_SAID
    }),
  )
  // The words are as wide as the screen over them, which gives them its foot:
  // so many lines as they take there, each with a part of a word free.
  const scaleAt = (lines: number) =>
    Math.min(wide / across, (room.high - lines * SAID - UNDER_VARIANT) / down)
  let lines = 2

  while (
    lines < MOST_SAID &&
    lines * (across * scaleAt(lines) - WORD) < longest
  ) {
    lines++
  }

  const scale = scaleAt(lines)
  const left = free - count * Math.round(across * scale)

  return {
    count,
    pages: Math.ceil(options.length / count),
    gap,
    scale,
    isSpread: count > 1 && left / (count - 1) <= MOST_BETWEEN,
    page: Math.ceil(
      NAME + UNDER_NAME + down * scale + UNDER_VARIANT + lines * SAID,
    ),
  }
}

/** Has the variant that is looked at stay on show at another width. */
function pageOf(
  studio: Studio,
  room: Room,
  width: View['width'],
): Partial<View> {
  const { options, view } = studio
  const at = options.findIndex(each => each.pick === view.pick)
  const { count } = besideIn({ ...studio, view: { ...view, width } }, room)

  return isPicking(studio) && at > 0 ? { section: Math.floor(at / count) } : {}
}

/** The variants side by side, each with what it bets on under it. */
function variants(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  room: Room,
): RenderElement {
  const { Box, Text, Button } = kit
  const { options, view, prints, seen, screen, state, isOpen } = studio
  const { across } = windowOf(view.width)
  const { count, pages, gap, scale, isSpread } = besideIn(studio, room)
  const picked =
    options.find(each => each.pick === view.pick)?.pick ?? 'original'
  const use = (pick: Option['pick']) => {
    const print = prints.get(pick)
    const label =
      pick === 'original' ? 'Keep this one' : `Use ${pick.toUpperCase()}`

    return (
      <Button
        key={`use-${pick}`}
        plain
        label={label}
        onPress={() =>
          print === undefined
            ? look($, { pick, section: view.section })
            : press($, seen.station, {
                do: 'use',
                seen,
                look: { screen: screen!, pick, state, width: view.width },
                print,
              })
        }
      >
        <Box
          borderStyle="round"
          borderColor="promptBorder"
          alignItems="center"
          gap={0}
        >
          {space(kit, 9, 26)}
          <Text size="footnote" weight="medium" dimColor={print === undefined}>
            {label}
          </Text>
          {space(kit, 9, 26)}
        </Box>
      </Button>
    )
  }
  const boards = options.map(option => {
    const { pick, drawn, why } = option
    const isOn = pick === picked

    return board(
      $,
      kit,
      {
        key: `pick-${pick}`,
        name:
          pick === 'original'
            ? 'Now'
            : `${pick.toUpperCase()}  ${shortOf(option)}`.trim(),
        drawn,
        page: view.width,
        isOn,
        end: isOpen && (
          <Box flexShrink={0} gap={0}>
            {space(kit, 8, 1)}
            {use(pick)}
          </Box>
        ),
        foot: (
          <Box flexDirection="column">
            {space(kit, 1, UNDER_VARIANT - RING)}
            {within(
              kit,
              <Text size="footnote" dimColor={!isOn}>
                {why !== undefined && (
                  <Text size="footnote" weight="semibold">
                    {'Recommended. '}
                  </Text>
                )}
                {asSentence(plain(saidOf(option)))}
              </Text>,
            )}
          </Box>
        ),
        spots: whole({ pick }),
      },
      { scale, isPicked: isOn, free: RING },
    )
  })
  const from = Math.min(
    Math.min(view.section, pages - 1) * count,
    boards.length - count, // the last ones, and none missing beside them
  )

  return row(
    kit,
    boards.slice(from, from + count),
    gap - RING * 2,
    isSpread,
  )
}

/** How the screens stand where all are seen. */
type Small = {
  count: number // side by side
  lines: number // of them, one under the other
  pages: number
  wide: number
  tall: number
  pitch: number // from one to the next
  said: number // lines of what leads on
  isFew: boolean // fewer than one line could hold, so it is no longer than they
}

/** How wide a small screen is, and how wide it has to be to tell it by. */
const SMALL = {
  390: { most: 152, least: 104 },
  1440: { most: 260, least: 180 },
} as const

/** What is free between two of them, at the least and where there is room. */
const LEAST_BETWEEN = 24
const BETWEEN = 40

/** A line under a small screen, with what leads on from it. */
const LEADS = 20
const OVER_LEADS = 4
const LETTER_LEADING = 6.4
/** What the arrow takes at the end of the last one. */
const ARROW = 20

/** What leads on, in one line where it has room so wide, else in two. */
function leadLines(words: string, wide: number): string[] {
  const letters = Math.floor(wide / LETTER_LEADING)

  if (words.length * LETTER_LEADING + ARROW <= wide) return [words]

  const at = words.lastIndexOf(' ', letters)

  return at > 0 ? [words.slice(0, at), words.slice(at + 1)] : [words]
}

/**
 * As many as can be told in the room there is, and those as large as that
 * lets them be. Where they are more, one goes on to see the rest.
 */
function smallIn({ view, stops }: Studio, room: Room): Small {
  const { most, least } = SMALL[view.width]
  const { across, down } = windowOf(view.width)
  const about = NAME + UNDER_NAME + OVER_LEADS
  const high = NAME + UNDER_NAME + room.high
  const all = Math.max(1, stops.length)
  // Whether one stands better than another, by the first that they differ in.
  const worth = ({
    count,
    lines,
    wide,
  }: Pick<Small, 'count' | 'lines' | 'wide'>) => [
    Math.min(all, count * lines),
    wide,
    Number(room.sure - count * wide >= (count - 1) * BETWEEN),
    count,
  ]
  /** So many beside and under each other, with lines for what leads on. */
  const sizedIn = (count: number, lines: number, said: number) => {
    const tall = (high - (lines - 1) * OVER) / lines - about - said * LEADS
    const wide = Math.floor(
      Math.min(
        most,
        (room.sure - (count - 1) * LEAST_BETWEEN) / count,
        (tall * across) / down,
      ),
    )
    const pitch = count > 1 ? (room.sure - wide) / (count - 1) : wide

    return { count, lines, wide, pitch, said }
  }
  let best = { ...sizedIn(1, 1, 1), wide: 0 }

  for (let lines = 1; lines <= 4; lines++) {
    for (let count = 1; count <= 16; count++) {
      const short = sizedIn(count, lines, 1)
      const isWrapped = stops.some(
        ({ isLeading, words = '' }) =>
          isLeading && leadLines(words, short.wide).length > 1,
      )
      const its = isWrapped ? sizedIn(count, lines, 2) : short
      const { wide, pitch } = its
      // Where one more could stand between two of them, there is a hole.
      const isHoled = count > 1 && pitch > (wide + LEAST_BETWEEN) * 2
      const [one, other] = [worth(its), worth(best)]
      const at = one.findIndex((each, place) => each !== other[place])

      // One alone is there in any window, however small.
      const isFit = count * lines === 1 || (wide >= least && !isHoled)

      if (isFit && one[at]! > other[at]!) best = its
    }
  }

  return {
    ...best,
    count: Math.min(best.count, all),
    isFew: all < best.count,
    pages: Math.ceil(all / (best.count * best.lines)),
    tall: Math.round((best.wide * down) / across),
  }
}

/** How many lines of words stand under each line of them, from the first on. */
const saidIn = (stops: Stop[], small: Small): number[] =>
  Array.from({ length: Math.ceil(stops.length / small.count) }, (_, line) =>
    Math.max(
      0,
      ...stops
        .slice(line * small.count, (line + 1) * small.count)
        .map(({ isLeading, words = '' }) =>
          isLeading && words !== ''
            ? leadLines(words, small.wide).length
            : 0,
        ),
    ),
  )

/** How high the highest page of them is, with all that stands round them. */
function highOf(stops: Stop[], small: Small): number {
  const { lines, pages, tall } = small
  const said = saidIn(stops, small)

  return Math.max(
    ...Array.from({ length: pages }, (_, page) =>
      said
        .slice(page * lines, (page + 1) * lines)
        .reduce(
          (sum, its) =>
            sum + OVER + NAME + UNDER_NAME + tall + OVER_LEADS + its * LEADS,
          -OVER,
        ),
    ),
  )
}

/** The screens there are, small, in the order they are come to. */
function everything(
  kit: Kit,
  { stops, here, view }: Studio,
  its: Small,
): RenderElement {
  const { count, lines, pages, wide, tall, pitch, isFew } = its
  const { Box, Text, Svg, Client } = kit
  const { across, round } = windowOf(view.width)
  const first = Math.min(view.section, pages - 1) * count * lines
  const shown = stops.slice(first, first + count * lines)
  const said = saidIn(stops, its).slice(first / count)
  /** One screen, and what is free up to the next, over which its words go on. */
  const small = (stop: Stop, spot: number, at: number) => {
    const { screen, state, drawn } = stop
    const isLast = spot % count === count - 1
    // Nothing stands beside it, so its name is whole.
    const isAlone = at === stops.length - 1 && !isLast
    const leads = leadLines(stop.words ?? '', wide)

    return (
      <Box
        key={`board-all-${at}`}
        flexDirection="column"
        flexGrow={isLast ? 0 : 1}
        flexShrink={1}
        minWidth={0}
      >
        <Box position="relative" flexDirection="column">
          {space(
            kit,
            isFew && !isLast ? Math.floor(pitch) : 1,
            NAME + UNDER_NAME,
          )}
          <Box
            position="absolute"
            top={0}
            left={0}
            {...(!isAlone && { right: 0 })}
          >
            <Box
              alignItems="center"
              flexGrow={1}
              flexShrink={isAlone ? 0 : 1}
              minWidth={0}
              gap={0}
            >
              <Box flexShrink={1} minWidth={0} overflow="hidden">
                <Text
                  size="footnote"
                  weight={at === here ? 'semibold' : 'medium'}
                  dimColor={at !== here}
                  wrap="truncate-end"
                >
                  {titleOf(screen, state)}
                </Text>
              </Box>
              {space(kit, 1, NAME)}
            </Box>
            {!isLast && !isAlone && space(kit, 4, 1)}
          </Box>
        </Box>
        <Box gap={0}>
          <Box
            position="relative"
            flexDirection="column"
            flexShrink={1}
            minWidth={0}
          >
            <Svg
              source={
                drawn?.capture
                  ? // Drawn twice as large, for its words to stay words.
                    sized(
                      framed(
                        thumbOf(drawn.capture, wide * 2),
                        wide * 2,
                        tall * 2,
                        ((round * wide) / across) * 2,
                      ),
                      wide,
                      tall,
                    )
                  : blank(wide, tall, (round * wide) / across)
              }
              alt={`${titleOf(screen, state)}, on the canvas`}
            />
            <Box position="absolute" top={0} left={0} right={0} bottom={0}>
              <Client
                key={`canvas-all-${at}`}
                module="./pointer.tsx"
                props={{ spots: whole({ screen, state }), picked: -1 }}
                width="100%"
                height="100%"
              />
            </Box>
          </Box>
          {!isLast && space(kit, LEAST_BETWEEN, 1)}
        </Box>
        {/* As wide as the name over it has, and as high without any words. */}
        {space(kit, 1, OVER_LEADS)}
        <Box gap={0}>
          <Box width={0} flexShrink={0}>
            {space(kit, 1, Math.max(1, LEADS * said[Math.floor(spot / count)]!))}
          </Box>
          <Box
            flexDirection="column"
            flexGrow={1}
            flexShrink={1}
            minWidth={0}
          >
            {within(
              kit,
              <Box flexDirection="column">
                {stop.isLeading && leads.length > 1 && (
                  <Box alignItems="center" gap={0}>
                    <Text size="footnote" dimColor wrap="truncate-end">
                      {leads[0]!}
                    </Text>
                    {space(kit, 1, LEADS)}
                  </Box>
                )}
                <Box alignItems="center" gap={0}>
                  {leading(kit, { ...stop, words: leads.at(-1)! }, 0)}
                  {space(kit, 1, LEADS)}
                </Box>
              </Box>,
            )}
          </Box>
          {!isLast && space(kit, 4, 1)}
        </Box>
      </Box>
    )
  }

  return (
    <Box flexDirection="column">
      {Array.from({ length: Math.ceil(shown.length / count) }, (_, line) => (
        <Box flexDirection="column">
          {line > 0 && space(kit, 1, OVER)}
          <Box alignItems="flex-start" gap={0}>
            {Array.from({ length: count }, (_, place) => {
              const spot = line * count + place
              const stop = shown[spot]
              const isLast = place === count - 1

              return stop ? (
                small(stop, spot, first + spot)
              ) : (
                <Box
                  key={`empty-${spot}`}
                  flexGrow={isLast ? 0 : 1}
                  flexShrink={1}
                  minWidth={0}
                >
                  <Svg
                    source={strut(wide + (isLast ? 0 : LEAST_BETWEEN), 1)}
                    alt=""
                  />
                </Box>
              )
            })}
          </Box>
        </Box>
      ))}
    </Box>
  )
}

const NO_SCREENS = 'Claude draws the screens, and each is here once it is made.'

/** What is said on the canvas where there is no picture. */
function instead(
  $: EngineInterface,
  kit: Kit,
  { screen, main, seen, mayCheck }: Studio,
): RenderElement | false {
  const { Box, Text, Button } = kit

  if (screen === undefined) return <Text dimColor>{NO_SCREENS}</Text>
  // One that has no picture says so in its own place.
  if (main?.failure?.failed !== NO_BROWSER) return false

  return (
    <Box flexDirection="column" gap="sm" alignItems="center">
      <Text>
        The studio draws with Chrome, Chromium or Edge, and there is none here.
      </Text>
      <Box gap="xs">
        {mayCheck && (
          <Button
            key="browser"
            label="Have Claude get a browser"
            onPress={() => press($, seen.station, { do: 'browser', seen })}
          />
        )}
        <Button key="try-again" label="Try again" onPress={() => tryAgain($)} />
      </Box>
    </Box>
  )
}

/**
 * What the canvas shows, on the quiet ground, and the field under it. The
 * field goes from the one line of the canvas to the other and stands at the
 * window's foot, whatever is over it: what has no room there is gone on to.
 */
function canvas(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  room: Room,
  row: Row,
): RenderElement {
  const { Box } = kit
  const { view } = studio
  const message = instead($, kit, studio)
  const small = view.isAll ? smallIn(studio, room) : undefined
  const beside =
    !small && isPicking(studio) ? besideIn(studio, room) : undefined
  // Round the screens is room for a ring or for numbers, inside what is free.
  const free = small || message ? 0 : beside ? RING : roundIn(room)
  const side = room.side - free
  const { pages } = small ?? beside ?? { pages: 1 }
  const field = asking($, kit, studio, room)
  const high = NAME + UNDER_NAME + room.high
  // The last of several pages can have less, and what goes on stays there.
  const page = small ? highOf(studio.stops, small) : (beside?.page ?? high)
  const isMiddle = !small && !beside && isLow(studio, room, row)
  const content = small
    ? everything(kit, studio, small)
    : beside
      ? variants($, kit, studio, room)
      : flow($, kit, studio, room, row)

  return (
    <Box key="canvas" flexDirection="column" flexGrow={1}>
      <Box
        flexDirection="column"
        flexGrow={1}
        backgroundColor="userMessageBackground"
      >
        {space(kit, 1, OVER)}
        <Box gap={0}>
          {space(kit, side, high + FOOT - GROUND)}
          <Box
            flexGrow={1}
            flexShrink={1}
            minWidth={0}
            alignItems={message || isMiddle ? 'center' : 'flex-start'}
            // Whatever is there stands in the middle, however much is free.
            justifyContent="center"
            gap={0}
          >
            {message || (
              <Box
                flexDirection="column"
                // From the one side to the other, or as wide as what is there.
                {...(((small && small.count > 1 && !small.isFew) ||
                  beside?.isSpread) && { flexGrow: 1 })}
                flexShrink={1}
                minWidth={0}
              >
                <Box gap={0}>
                  {pages > 1 && (
                    <Box width={0} flexShrink={0}>
                      {space(kit, 1, page)}
                    </Box>
                  )}
                  <Box
                    flexDirection="column"
                    flexGrow={1}
                    flexShrink={1}
                    minWidth={0}
                  >
                    {content}
                  </Box>
                </Box>
                {lookOn($, kit, Math.min(view.section, pages - 1), pages)}
                {/* As much as is over it all, for it to be in the middle. */}
                {isMiddle && space(kit, 1, OVER)}
              </Box>
            )}
          </Box>
          {space(kit, side, 1)}
        </Box>
      </Box>
      {/* On the ground that the panels have. */}
      <Box gap={0}>
        {space(kit, room.side, GROUND)}
        <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
          {space(kit, 1, GROUND)}
          {field && within(kit, field)}
        </Box>
        {space(kit, room.side, 1)}
      </Box>
      {/* The field keeps two over its foot, and the window's foot as many. */}
      <Box alignItems="center" gap={0}>
        {space(kit, room.side, LAST - 2)}
        <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
          {within(kit, status($, kit, studio, isNarrow(room.width)))}
        </Box>
        {space(kit, room.side, 1)}
      </Box>
      {space(kit, 1, 2)}
    </Box>
  )
}

/** The sign before a part in the list, by what it is. */
const SIGNS: Record<Piece['kind'], Sign> = {
  Button: 'button',
  Link: 'link',
  Field: 'field',
  Heading: 'text',
  Text: 'text',
  Picture: 'picture',
  Group: 'group',
}

/**
 * The parts of a screen that are worth a line: what is read or pressed, by
 * its name. What only holds others is there once it is picked, and what is
 * in a button is a part of that.
 */
export function partsOf(pieces: Piece[], picked: Piece | undefined): Piece[] {
  const isOf = (piece: Piece): boolean => {
    const holder = pieces[piece.in]

    return (
      holder !== undefined &&
      (/^(Button|Link)$/.test(holder.kind) || isOf(holder))
    )
  }

  return pieces.filter(
    piece =>
      piece.at === picked?.at ||
      (piece.kind !== 'Group' && piece.name !== piece.kind && !isOf(piece)),
  )
}

/** So much of a part's words is looked for in those of what holds it. */
const BEGINNING = 12

/**
 * What a part is called in the list: a mere box by the first words in it, and
 * a row of several by its own words, for none to be called as what it holds.
 */
export function partName(pieces: Piece[], piece: Piece): string {
  const holds = new Set([pieces.indexOf(piece)])
  const held = pieces.filter((each, at) => {
    if (!holds.has(each.in)) return false
    holds.add(at)

    return each.name !== each.kind
  })

  if (piece.name === piece.kind) {
    return held[0] ? `${piece.kind}: ${held[0].name}` : piece.name
  }
  // Only what has a line of its own there is told apart from it.
  if (/^(Button|Link)$/.test(piece.kind)) return piece.name

  const starts = held
    .map(({ name }) => piece.name.indexOf(name.slice(0, BEGINNING)))
    .filter(start => start >= 0)

  if (starts.length === 0) return piece.name

  const own = piece.name.slice(0, Math.min(...starts)).trim()

  return own === '' ? `Row: ${piece.name}` : own
}

/** Those that are called alike, by the first of them: each once in the list. */
function alikeIn(pieces: Piece[], parts: Piece[]): [string, Piece[]][] {
  const all = new Map<string, Piece[]>()

  for (const part of parts) {
    const name = partName(pieces, part)
    const key = `${part.kind} ${name}`

    all.set(key, [...(all.get(key) ?? []), part])
  }

  return [...all.values()].map(each => [partName(pieces, each[0]!), each])
}

/** What has room in a line of the list, in letters: of a screen, of a part. */
const MOST_NAME = 20
const MOST_PART = 19

/** A job has three lines of it. */
const MOST_JOB = 52

/** What brings another screen or state along, where a walk has led to one. */
const hereOf = ({ screen, state, view }: Studio): Partial<View> => ({
  ...(screen !== undefined && screen !== view.screen && { screen }),
  ...(state !== view.state && { state }),
})

const HEAD = 32
const LINE = 32
const PART = 28
const PADDING = 8

/** A list's name over it, with what there is to do for all of it. */
function listHead(
  kit: Kit,
  title: string,
  end?: RenderElement | false,
): RenderElement {
  const { Box, Text } = kit

  return (
    <Box alignItems="flex-start" gap={0}>
      {space(kit, 9, HEAD)}
      <Box flexGrow={1} flexShrink={1} minWidth={0} alignItems="center" gap={0}>
        <Box flexGrow={1} flexShrink={1} minWidth={0} overflow="hidden">
          <Text size="footnote" weight="medium" dimColor wrap="truncate-end">
            {title}
          </Text>
        </Box>
        {end}
        {space(kit, 1, 28)}
      </Box>
      {space(kit, 9, HEAD)}
    </Box>
  )
}

/** Has every screen seen at once, or again the one. */
function seeAll(
  $: EngineInterface,
  { Box, Text, Button }: Kit,
  { view }: Studio,
): RenderElement {
  return (
    <Box flexShrink={0}>
      <Button
        key="see-all"
        plain
        label={view.isAll ? 'Back to one screen' : 'See all screens'}
        onPress={() => look($, { isAll: !view.isAll, piece: null, open: null })}
      >
        <Box>
          <Text size="footnote" weight="medium">
            {view.isAll ? 'Back' : 'See all'}
          </Text>
        </Box>
      </Button>
    </Box>
  )
}

/** The screens and what is on the one on show; in Preview the jobs. */
function rail(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  room: Room,
): RenderElement {
  const { Box } = kit
  const {
    view,
    mode,
    screens,
    screen,
    state,
    pieces,
    piece,
    jobs,
    job,
    step,
    has,
  } = studio
  // The line beside it is of its width too.
  const width = RAIL - PADDING * 2
  const inside = (children: RenderElement) => (
    <Box key="rail" flexShrink={0} gap={0}>
      {space(kit, PADDING, 1)}
      {bounded(
        kit,
        width,
        <Box flexDirection="column">
          {space(kit, 1, PADDING - 1)}
          {children}
          {space(kit, 1, PADDING)}
        </Box>,
      )}
      {space(kit, PADDING - 1, 1)}
    </Box>
  )

  if (mode === 'preview') {
    return inside(
      <Box flexDirection="column">
        {listHead(kit, jobs.length > 0 ? 'Jobs' : 'Screens')}
        {/* Without a job to walk there are still the screens to look at. */}
        {jobs.length === 0 &&
          screens.map(each =>
            tile(
              kit,
              {
                id: `screen-${each}`,
                label: shortened(inWords(each), MOST_NAME),
                whole: inWords(each),
                isOn: each === screen,
                isQuiet: false,
                isRow: true,
                width,
              },
              () => look($, { screen: each, mode: 'preview' }),
            ),
          )}
        {jobs.map((each, at) =>
          tile(
            kit,
            {
              id: `job-${at}`,
              label: shortened(oneLine(each.job, 80), MOST_JOB),
              whole: oneLine(each.job, 80),
              isOn: each === job,
              isQuiet: false,
              isRow: true,
              isLong: true,
              width,
            },
            () => look($, { job: at, step: 0, open: null }),
          ),
        )}
        {job && space(kit, 1, 20)}
        {job && listHead(kit, 'Screens in this job')}
        {job?.steps.map((each, at) =>
          tile(
            kit,
            {
              id: `step-${at}`,
              label: shortened(titleOf(each.screen, each.state), MOST_NAME - 3),
              whole: `${titleOf(each.screen, each.state)}${has(each) ? '' : ', not drawn yet'}`,
              isOn: at === step,
              isQuiet: !has(each),
              isRow: true,
              number: at + 1,
              width,
            },
            () => goTo($, studio, at),
          ),
        )}
      </Box>,
    )
  }

  // What the canvas is high, less all that is not a part.
  const free =
    STRIP +
    OVER +
    NAME +
    UNDER_NAME +
    room.high +
    FOOT +
    FIELD +
    LAST -
    PADDING * 2 -
    HEAD * 2 -
    LINE * screens.length -
    20
  const parts = mode === 'check' ? [] : alikeIn(pieces, partsOf(pieces, piece))
  // With some to spare, as a button can be drawn a little larger than it is.
  const fits = Math.max(5, Math.floor(free / (PART + 3)))
  const isLong = parts.length > fits && !view.isMore
  const most = isLong ? fits - 1 : parts.length
  // The picked one is in sight, however long the list.
  const isPicked = (each: Piece) => each.at === piece?.at
  const at = parts.findIndex(([, each]) => each.some(isPicked))
  const from = Math.max(
    0,
    Math.min(at - Math.floor(most / 2), parts.length - most),
  )

  return inside(
    <Box flexDirection="column">
      {listHead(
        kit,
        'Screens',
        screens.length > 0 &&
          seeAll($, kit, studio),
      )}
      {screens.map(each =>
        tile(
          kit,
          {
            id: `screen-${each}`,
            label: shortened(inWords(each), MOST_NAME),
            whole: inWords(each),
            isOn: each === screen,
            isQuiet: false,
            isRow: true,
            width,
          },
          () => look($, { screen: each }),
        ),
      )}
      {parts.length > 0 && space(kit, 1, 20)}
      {parts.length > 0 && listHead(kit, `Parts of ${titleOf(screen!, state)}`)}
      {parts.slice(from, from + most).map(([name, all]) => {
        const place = all.findIndex(isPicked)
        // Pressed again, it goes on to the next that is called so.
        const its = all[(place + 1) % all.length]!
        const count = all.length > 1 ? ` (${all.length})` : ''
        const after = all.every(({ isHidden }) => isHidden) ? ', hidden' : count

        return tile(
          kit,
          {
            id: `layer-${all[0]!.at}`,
            label: `${shortened(name, MOST_PART - after.length)}${after}`,
            whole: `${name}${after}`,
            isOn: place >= 0,
            isSmall: true,
            isRow: true,
            sign: SIGNS[its.kind],
            high: PART,
            width,
          },
          () =>
            look($, {
              ...hereOf(studio),
              mode: 'design',
              piece: its.at,
              ...sightOf(studio, its),
            }),
        )
      })}
      {(isLong || (view.isMore && parts.length > fits)) &&
        tile(
          kit,
          {
            id: 'more-layers',
            label: isLong ? `${parts.length - most} more` : 'Fewer',
            isOn: false,
            isSmall: true,
            isRow: true,
            high: PART,
            width,
          },
          () => look($, { isMore: isLong }),
        )}
    </Box>,
  )
}

/** Has a part of a long screen come in sight. */
const sightOf = ({ main, view, down }: Studio, piece: Piece): Partial<View> =>
  !main?.capture ||
  piece.h <= 0 ||
  placeIn(main.capture, piece, view.section, down)?.isWhole
    ? {}
    : { section: lookFor(main.capture, piece, down) }

/** Goes to a step of the job, where that is drawn. */
function goTo($: EngineInterface, { job, has }: Studio, at: number) {
  const step = job!.steps[at]!

  return has(step)
    ? look($, { step: at, section: 0 })
    : $.ui.toast(`${titleOf(step.screen, step.state)} is not drawn yet.`)
}

/** How wide each state's name is as it is chosen. */
const STATE_WIDTHS = { default: 72, empty: 56, loading: 66, error: 50 }

/** What the strip has beside the panel, whatever its screens can look like. */
const STRIP_FULL = 530
const DRAW_MORE = 100

/** What it has at the least with that and the arrows, beside the states. */
const STRIP_LEAST = 325

/** Between the arrows is room for `10 of 12`. */
const PLACE = 50

/**
 * How large the screens are, at one place in every view. Where many have to be
 * seen at once their size is given, and a press says so.
 */
function zoomed(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  room: Room,
  row: Row,
): RenderElement {
  const { Box, Text, Button } = kit
  const { view } = studio
  const { across } = windowOf(view.width)
  const now = drawnIn(room, row, studio)
  const given = view.isAll
    ? smallIn(studio, room).wide / across
    : isPicking(studio)
      ? besideIn(studio, room).scale
      : undefined
  const size = given ?? (now.least === now.most ? now.most : undefined)
  // A step is one from the size that is seen, which may not be known well.
  const larger = inHundredths(Math.min(mostZoom(room, across), now.most + 0.1))
  const smaller = inHundredths(Math.max(LEAST_ZOOM, now.least - 0.1))
  const isGiven = given !== undefined
  const why = (text: string) => () =>
    $.ui.toast(
      isGiven ? 'Here the screens are as large as there is room for.' : text,
    )

  return (
    <Box alignItems="center" gap={0}>
      {tool(
        kit,
        'zoom-out',
        'minus',
        'Smaller view',
        !isGiven && smaller < now.least,
        () => look($, { zoom: smaller }),
        undefined,
        why('The screen can’t be any smaller.'),
      )}
      <Button
        key="zoom-fit"
        plain
        label="As large as it fits"
        onPress={() =>
          void (isGiven ? why('')() : look($, { zoom: null }))
        }
      >
        <Box flexDirection="column" alignItems="center">
          {space(kit, 36, 1)}
          <Text size="footnote" dimColor tabular>
            {size !== undefined && (!isGiven || room.isMeasured)
              ? `${Math.round(size * 100)}%`
              : 'Fit'}
          </Text>
          {space(kit, 36, 1)}
        </Box>
      </Button>
      {tool(
        kit,
        'zoom-in',
        'plus',
        'Larger view',
        !isGiven && larger > now.most,
        () => look($, { zoom: larger }),
        undefined,
        why('The screen is as large as there is room for.'),
      )}
    </Box>
  )
}

/** Over the canvas: on what, in which state and how large it shows screens. */
function strip(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  room: Room,
  row: Row,
): RenderElement {
  const { Box, Text } = kit
  const { view, states, state, screens, screen, mode, isOpen } = studio
  const { hasRail, isRoomy } = room
  const between = (
    <Box alignItems="center" gap={0}>
      {space(kit, 12, 16)}
      <Box flexDirection="column" backgroundColor="promptBorder">
        {space(kit, 1, 16)}
      </Box>
      {space(kit, 12, 16)}
    </Box>
  )
  const at = screens.indexOf(screen ?? '')
  // Where there is only room for one of the two, the variants have it.
  const hasStepper =
    !hasRail &&
    screens.length > 1 &&
    mode !== 'preview' &&
    (room.isBeside || !isPicking(studio))
  const isOfThree = isPicking(studio) && isOpen
  // With many states a small window has no room for the arrows beside that:
  // to see all is a way to every other screen too.
  const hasArrows =
    hasStepper &&
    !view.isAll &&
    (!isOfThree ||
      room.sure + room.side * 2 >=
        STRIP_LEAST +
          states.reduce((wide, each) => wide + STATE_WIDTHS[each], 0))
  // Which one it is of how many gives way before the rest does.
  const hasPlace =
    !room.isBeside || room.across >= STRIP_FULL + (isOfThree ? DRAW_MORE : 0)
  const sizes = [
    [390, 'Phone', 'phone', 78],
    [1440, 'Laptop', 'laptop', 82],
  ] as const

  const looks = (
    <Box alignItems="center" gap={0}>
      {states.length > 1 &&
        states.map((each, place) => [
          place > 0 && hasRail && space(kit, 4, 1),
          tile(
            kit,
            {
              id: `state-${each}`,
              label: STATES[each],
              isOn: each === state,
              isSmall: true,
              high: 28,
              width: STATE_WIDTHS[each],
            },
            () =>
              look($, {
                state: each,
                // A step shows its own state: another is off the walk.
                ...(mode === 'preview' && { screen: screen!, step: -1 }),
              }),
          ),
        ])}
    </Box>
  )
  // A screen that has one look has nothing to choose there.
  const hasLooks = states.length > 1

  return (
    <Box key="strip" flexDirection="column">
      <Box flexWrap="wrap" gap={0}>
        <Box alignItems="center" gap={0}>
          {space(kit, room.side, STRIP - 1)}
          {sizes.map(([width, label, its, wide], place) => [
            place > 0 && space(kit, 4, 1),
            tile(
              kit,
              {
                id: `width-${width}`,
                label,
                isOn: view.width === width,
                isSmall: true,
                isBare: !isRoomy,
                sign: its,
                high: 28,
                width: isRoomy ? wide : 36,
              },
              () => look($, { width, ...pageOf(studio, room, width) }),
            ),
          ])}
          {/* Before the states, which not every screen has as many of. */}
          {isRoomy && between}
          {isRoomy && zoomed($, kit, studio, room, row)}
          {hasLooks && room.isBeside && between}
          {hasLooks && room.isBeside && looks}
        </Box>
        <Box flexGrow={1} alignItems="center" justifyContent="flex-end" gap={0}>
          {space(kit, 1, STRIP - 1)}
          {isOfThree &&
            tile(
              kit,
              {
                id: 'variants',
                label: 'Draw more',
                isOn: false,
                isSmall: true,
                isQuiet: !studio.mayCheck,
                isEdged: true,
                high: 28,
              },
              () => drawThree($, studio),
            )}
          {/* The arrow has 10 of its own round it. */}
          {isOfThree && hasStepper && space(kit, hasArrows ? 6 : 16, 1)}
          {hasArrows && (
            <Box alignItems="center" gap={0}>
              {tool(
                kit,
                'screen-before',
                'back',
                'Screen before',
                at > 0,
                () => look($, { screen: screens[at - 1]! }),
                undefined,
                () => $.ui.toast('This is the first screen.'),
              )}
              {hasPlace && (
                <Box flexDirection="column" alignItems="center">
                  {space(kit, PLACE, 1)}
                  <Text size="footnote" dimColor tabular>
                    {`${at + 1} of ${screens.length}`}
                  </Text>
                  {space(kit, PLACE, 1)}
                </Box>
              )}
              {tool(
                kit,
                'screen-next',
                'go',
                'Next screen',
                at < screens.length - 1,
                () => look($, { screen: screens[at + 1]! }),
                undefined,
                () => $.ui.toast('This is the last screen.'),
              )}
              {space(kit, 8, 1)}
            </Box>
          )}
          {/* At the right line, the way in and the way back. */}
          {hasStepper && seeAll($, kit, studio)}
          {space(kit, room.side, 1)}
        </Box>
      </Box>
      {/* A narrow window has them in a line of their own, in every mode. */}
      {hasLooks && !room.isBeside && (
        <Box alignItems="center" gap={0}>
          {space(kit, room.side, STRIP - 8)}
          {looks}
        </Box>
      )}
    </Box>
  )
}

/** Has Claude draw the screen in three other ways. */
function drawThree($: EngineInterface, studio: Studio) {
  const { screen, state, view, seen, mayCheck, notNow } = studio

  return mayCheck
    ? press($, seen.station, {
        do: 'variants',
        seen,
        look: { screen: screen!, pick: 'original', state, width: view.width },
      })
    : $.ui.toast(notNow)
}

/**
 * Approving, always at the same place and looking the same. While it can't be,
 * a press on it says why.
 */
function mainButton(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement {
  const { Box, Text, Button } = kit
  const { content, shown, isOpen, canvas: own, notNow } = studio
  const at = content.buttons.findIndex(each => each.press === 'approve')

  if (at >= 0 && own?.is !== 'checking') {
    const { undecided } = studio
    const note = undecided.length > 0 ? notChosen(undecided) : ''

    return <Box>{buttons($, kit, shown, content, at, at + 1, note)}</Box>
  }

  if (isOpen) {
    const why =
      own?.is !== 'checking' && content.why !== undefined ? content.why : notNow

    return (
      <Box>
        <Button
          key="approve"
          label="Approve the design"
          variant="primary"
          onPress={() => $.ui.toast(why)}
        />
      </Box>
    )
  }

  return (
    <Box
      borderStyle="round"
      borderColor="promptBorder"
      alignItems="center"
      gap={0}
    >
      {space(kit, 11, 28)}
      <Text dimColor>Approved</Text>
      {space(kit, 11, 28)}
    </Box>
  )
}

/** The pixels the main button has at the least. */
const SLOT = 164

function bar(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  { hasRail, side }: Room,
): RenderElement {
  const { Box, Text } = kit
  const { mode, history, mayEdit, seen } = studio
  const go = async (isBack: boolean) => {
    const place = await placeOf($)
    const came = isBack
      ? await undo($, place, seen)
      : await redo($, place, seen)

    tell($, came)
    if (came.is === 'done') await showUnsure($)
  }

  return (
    <Box key="bar" flexWrap="wrap" gap={0}>
      <Box alignItems="center" gap={0}>
        {space(kit, hasRail ? 8 : side, TOP - 1)}
        {hasRail &&
          bounded(
            kit,
            RAIL - 8,
            <Box alignItems="center" gap={0}>
              {tool(kit, 'close-studio', 'back', 'Back to the chat', true, () =>
                $.ui.close({ id: 'studio' }),
              )}
              {space(kit, 4, 1)}
              <Box flexShrink={1} minWidth={0} overflow="hidden">
                <Text weight="semibold" wrap="truncate-end">
                  {inWords(studio.shown.kept.line.name)}
                </Text>
              </Box>
            </Box>,
          )}
        {hasRail && space(kit, side, 1)}
        {MODES.map(([id, label, width], at) => [
          at > 0 && hasRail && space(kit, 4, 1),
          tile(
            kit,
            {
              id: `mode-${id}`,
              label,
              isOn: mode === id,
              width: hasRail ? width : width - 3,
            },
            () => enter($, studio, id),
          ),
        ])}
      </Box>
      {/* At the right edge, also where it has a line of its own. */}
      <Box flexGrow={1} alignItems="center" justifyContent="flex-end" gap={0}>
        {space(kit, 8, TOP - 1)}
        {tool(
          kit,
          'take-back',
          'undo',
          'Undo',
          history.canUndo && mayEdit,
          () => go(true),
        )}
        {tool(kit, 'put-back', 'redo', 'Redo', history.canRedo && mayEdit, () =>
          go(false),
        )}
        {space(kit, 4, 1)}
        {/* As wide as the longest of what it says, for the rest to stay. */}
        <Box flexDirection="column" alignItems="flex-end">
          {space(kit, SLOT, 1)}
          {mainButton($, kit, studio)}
          {space(kit, SLOT, 1)}
        </Box>
        {space(kit, 16, 1)}
      </Box>
    </Box>
  )
}

/** Goes to another mode, on the screen that is on show. */
function enter($: EngineInterface, studio: Studio, mode: Mode) {
  const { screen, jobs } = studio
  const change: Partial<View> = { mode, pick: 'original' }

  if (mode === 'preview') {
    // From where this screen is needed first.
    const job = Math.max(
      jobs.findIndex(({ steps }) => steps.some(each => each.screen === screen)),
      0,
    )
    const step =
      jobs[job]?.steps.findIndex(each => each.screen === screen) ?? -1

    return look($, { ...change, job, step })
  }

  return look($, {
    ...change,
    // A walk may have ended on another screen than it began on.
    ...hereOf(studio),
  })
}

const ASKS_AGAIN_MS = 400
const MOST_ASKS = 300

type Wish = DesignAct & { do: 'change' }

/** The one thing that waits to be asked; what is asked later takes its place. */
let waiting: Wish | undefined

/** Asks once the person's own change is checked, which can take a while. */
function askLater(
  $: EngineInterface,
  wish: Wish,
  home: string,
  tries = 1,
): void {
  waiting = wish
  $.clock.after(ASKS_AGAIN_MS, () => {
    void askNow($, wish, home, tries).catch(() => undefined)
  })
}

async function askNow(
  $: EngineInterface,
  wish: Wish,
  home: string,
  tries: number,
): Promise<void> {
  if (waiting !== wish) return

  const { value } = await $.state.get({ plugin: 'factory', key: 'canvas' })

  if (value?.is === 'checking') {
    if (tries < MOST_ASKS) askLater($, wish, home, tries + 1)
    else waiting = undefined

    return
  }

  waiting = undefined

  const place = await placeOf($)
  const kept = await readLine($, place)

  // Another project may be open by now.
  if (kept.kind !== 'line' || place.home !== home) return

  const { station, systemVersion } = kept.line

  await press($, station, { ...wish, seen: { station, systemVersion } })
}

/** Goes back to Design, for the person to change it. */
async function reopen($: EngineInterface): Promise<void> {
  $.ui.toast(await reopenDesign($, await placeOf($)))
}

/** What is in the field and not asked yet, for the button beside it. */
let typed: { of: string; text: string } | undefined

/** What Claude is asked under the canvas, about what is picked. */
function asking(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  { width, hasRail }: Room, // what it has, about
): RenderElement | false {
  const { Box, Text, Button, Input } = kit
  const { piece, screen, state, view, seen, mode, options, words, mayAsk } =
    studio

  if (screen === undefined) return false
  // Once it is approved there is nothing to ask for here but to open it again.
  if (!studio.isOpen) {
    return (
      <Box key="reopen-row" alignItems="center" gap={0}>
        {space(kit, 1, FIELD)}
        <Button
          key="reopen"
          label="Change the design again"
          onPress={() => void reopen($)}
        />
      </Box>
    )
  }

  const at = {
    screen,
    pick: 'original' as const,
    state,
    width: view.width,
  }
  // Sent twice from one drawing, as by a double click, it is asked once.
  let sent: string | undefined

  const ask = async (text: string) => {
    if (text.trim() === '' || text === sent) return
    sent = text
    // First, for them to be there still if this comes to nothing.
    await keepWords($, at, text)

    const shown = options.find(each => each.pick === view.pick)?.pick
    const wish: Wish = {
      do: 'change',
      seen,
      look: at,
      text:
        piece && view.isOne && studio.like.parts > 1
          ? `${text} (only this one)`
          : text,
      ...(shown !== undefined && shown !== 'original' && { beside: shown }),
      ...(piece && {
        piece: {
          name: piece.name,
          kind: piece.kind,
          tag: piece.tag,
          at: piece.at,
        },
      }),
    }

    if (mayAsk) return press($, seen.station, wish)
    if (studio.canvas?.is === 'checking') {
      const isInstead = waiting !== undefined

      askLater($, wish, studio.home)
      $.ui.toast(
        isInstead
          ? 'Claude gets this in place of what you asked before, once your change is checked.'
          : 'Claude gets this once your change is checked.',
      )

      return
    }
    $.ui.toast(`${studio.notNow} Your words stay in the field.`)
  }

  const isSlim = isNarrow(width)
  const isMixing = mode === 'variants' && options.length > 0
  // The part by its name, where the field has room for all of it.
  const change = piece && `Ask Claude to change ${oneLine(piece.name, 28)}`
  const isRoomy = !!change && 7.6 * change.length + 90 <= width

  return (
    <Box key="asking" alignItems="center" gap={0}>
      <Box width={0} flexShrink={0}>
        {space(kit, 1, FIELD)}
      </Box>
      {/* The field and its button are as high as each other. */}
      <Box
        alignItems="stretch"
        flexGrow={1}
        flexShrink={1}
        minWidth={0}
        gap={0}
      >
        <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
          <Input
            key={`ask-${screen}`}
            placeholder={
              isMixing
                ? width < 480
                  ? 'Ask for a mix of A and B'
                  : 'Ask for a mix, like the top of A with the list of B'
                : piece
                  ? // The panel has its name, so it may be left out here.
                    isSlim || !isRoomy
                    ? 'Change this part'
                    : change
                  : mode === 'preview'
                    ? isSlim
                      ? 'Say what happens'
                      : 'Tell Claude what should happen here'
                    : isSlim
                      ? 'Ask Claude'
                      : `Ask Claude to change ${inWords(screen)}`
            }
            submitLabel="send"
            {...(words && { value: words })}
            onInput={(text: string) => {
              typed = { of: screen, text }
            }}
            onSubmit={(text: string) => void ask(text)}
          />
        </Box>
        {hasRail && !isSlim && space(kit, 8, 1)}
        {hasRail && !isSlim && (
          <Button
            key="ask-now"
            plain
            label="Ask"
            onPress={() =>
              ask(typed?.of === screen ? typed.text : (words ?? ''))
            }
          >
            <Box
              borderStyle="round"
              borderColor="promptBorder"
              alignItems="center"
              height="100%"
              gap={0}
            >
              {space(kit, 19, 28)}
              <Text weight="medium">Ask</Text>
              {space(kit, 19, 28)}
            </Box>
          </Button>
        )}
      </Box>
    </Box>
  )
}

/** What approving comes to while variants wait. */
const notChosen = (screens: string[]) =>
  screens.length === 1
    ? `${inWords(screens[0]!)} has variants. Approving keeps the screen as it is now.`
    : `${screens.length} screens have variants. Approving keeps them as they are now.`

/** Why the variant that is picked can't be used now, and what helps. */
function notUsable(
  { Box, Text }: Kit,
  { options, view, main }: Studio,
): RenderElement | false {
  const its = options.find(each => each.pick === view.pick)
  const drawn = its?.pick === 'original' ? main : its?.drawn

  if (!its || !drawn) return false

  const name = its.pick === 'original' ? 'It' : its.pick.toUpperCase()
  const failure = drawn.failure ?? main?.failure
  const of = drawn.failure || !main ? 'it' : inWords(main.screen)
  const isSeen = [drawn, main].every(each => each?.capture && !each.isOld)

  if (isSeen && !failure) return false

  return (
    <Box key="status" flexDirection="column">
      <Text size="footnote" dimColor wrap="truncate-end">
        {failure
          ? `${name} can't be used until there is a picture of ${of}: ${plain(failure.failed)}.`
          : `${name} can be used once it is drawn.`}
      </Text>
    </Box>
  )
}

/** What goes on, what the last press came to, and what there is to do. */
function status(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  isSlim: boolean,
): RenderElement {
  const { Box, Text } = kit
  const { shown, content, canvas: own, isOpen, options, prints } = studio
  const pick = options.find(each => each.pick === studio.view.pick)?.pick
  const usePrint = prints.get(pick ?? 'original')
  const isChecking = own?.is === 'checking'
  const atWork = isChecking ? null : working(kit, shown)

  if (atWork) return <Box key="status">{atWork}</Box>
  if (isChecking) {
    return (
      <Box key="status" flexDirection="column">
        <Text size="footnote" dimColor wrap="truncate-end">
          {`${own.text}${isSlim ? '' : ' You can go on.'}`}
        </Text>
      </Box>
    )
  }

  if (isOpen && options.length > 0 && usePrint === undefined) {
    const why = notUsable(kit, studio)

    if (why) return why
  }

  const isPlain =
    !content.isTrouble &&
    (/^ready for you|^needs your|^choose a variant/.test(content.state) ||
      !isOpen)
  // There is a button for that here.
  const items = content.body.flat().filter(({ text }) => text !== TO_REOPEN)
  const isLoud = ({ isWarning, isPath }: (typeof items)[number]) =>
    isWarning === true || isPath === true
  const rest = content.buttons
    .map((each, at) => ({ each, at }))
    .filter(({ each }) => each.press !== 'approve' && each.press !== 'studio')
  // Nothing is said while all is well; what is only good to know is one line.
  const quiet = [
    !isPlain && !content.isTrouble ? content.heading : '',
    ...(isPlain
      ? []
      : items.filter(each => !isLoud(each)).map(({ text }) => text)),
  ]
    .filter(text => text !== '')
    .map(asSentence)
    .join(' ')

  return (
    <Box
      key="status"
      flexDirection="column"
      flexGrow={1}
      justifyContent="center"
      gap="xs"
    >
      {content.isTrouble && <Text weight="medium">{content.heading}</Text>}
      {items.filter(isLoud).map(each => item(kit, each))}
      {quiet !== '' && (
        <Text size="footnote" dimColor wrap="truncate-end">
          {plain(quiet)}
        </Text>
      )}
      {rest.length > 0 && (
        <Box gap="xs">
          {rest.map(({ at }) => buttons($, kit, shown, content, at, at + 1))}
        </Box>
      )}
      {(content.isTrouble || rest.length > 0) && space(kit, 1, 12)}
    </Box>
  )
}

/**
 * The studio of the desktop app: under a bar with what there is to do, a list
 * of the screens, a canvas where they stand in the order they are come to, and
 * a panel for what is picked. Lines of one pixel part them, and what is in
 * them stands on one grid, the same in every mode.
 */
export async function canvasStudio(
  $: EngineInterface,
  e: PaneInput,
  home: string,
  kept: LineKept,
  view: View,
): Promise<RenderElement> {
  const kit = $.ui.resolve(e) as Kit
  const { Box } = kit
  const { bodyColumns: columns, scroll } = e.props
  const gathered = await gather($, home, kept, view)
  const room = roomIn(columns, scroll.bodyRows, gathered)
  const row = rowIn(room, gathered)
  const studio: Studio = {
    ...gathered,
    inner: room.isBeside
      ? INNER
      : Math.max(INNER, columns * LEAST_COLUMN - EDGE * 2),
    down: row.down,
    ...(room.isBeside && { deep: panelIn(room) }),
  }
  const { hasRail, isBeside, hasPanel } = room
  const rows = scroll.bodyRows || 1
  // The field stands at the window's foot, however long the panel is: the
  // canvas has the window's height, and the bar lies over the first of it. Where
  // that can take two lines it is as high as it comes, so it stands on top.
  const isOver = isBeside && columns * (view.cell ?? LEAST_COLUMN) >= BAR_FULL
  const taken = TOP + (hasRail ? 0 : STRIP)
  const under = (children: RenderElement | RenderElement[]) => (
    <Box flexDirection="column" flexShrink={0}>
      {isOver && space(kit, 1, taken)}
      <Box flexGrow={1} alignItems="stretch" gap={0}>
        {children}
      </Box>
    </Box>
  )
  const over = (
    <Box flexDirection="column" flexShrink={0}>
      {strip($, kit, studio, room, row)}
      {rule(kit)}
    </Box>
  )
  const top = (
    <Box flexDirection="column">
      {bar($, kit, studio, room)}
      {rule(kit)}
      {!hasRail && over}
    </Box>
  )
  const aside = hasPanel && (
    <Box key="side" flexShrink={0} gap={0}>
      {inspector($, kit, studio, room, isOver)}
    </Box>
  )

  return (
    <Box flexDirection="column" minHeight={rows} position="relative">
      {isOver ? (
        <Box
          position="absolute"
          top={0}
          left={0}
          right={0}
          flexDirection="column"
        >
          {top}
        </Box>
      ) : (
        top
      )}
      <Box
        flexDirection={isBeside ? 'row' : 'column'}
        flexGrow={1}
        alignItems="stretch"
        gap={0}
      >
        {hasRail &&
          under([rail($, kit, studio, room), rule(kit, true)])}
        <Box
          key="middle"
          flexDirection="column"
          // Over the panel it is as high as it is with one, and without.
          flexGrow={isBeside ? 1 : 0}
          flexShrink={1}
          minWidth={0}
          {...(isBeside && { alignSelf: 'flex-start' as const })}
          {...(isOver && { minHeight: rows })}
        >
          {isOver && space(kit, 1, taken)}
          {hasRail && over}
          {canvas($, kit, studio, room, row)}
        </Box>
        {!isBeside && rule(kit)}
        {aside && isBeside ? under(aside) : aside}
      </Box>
    </Box>
  )
}

/** What the bar and the strip take in one line at the most without the list. */
const BAR_FULL = 574

/** What gives the panel its width beside the canvas, and tells how many columns that is. */
const measured = ({ Box, Svg, Client }: Kit, { view }: Studio) => (
  <Box position="relative" flexDirection="column">
    <Svg
      source={strut(SIDE, OVER_PANEL)}
      alt=""
      width={SIDE}
      height={OVER_PANEL}
    />
    <Box position="absolute" top={0} left={0} right={0} bottom={0}>
      <Client
        key="ruler"
        module="./ruler.tsx"
        props={{ wide: SIDE, cell: view.cell ?? 0 }}
        width="100%"
        height="100%"
      />
    </Box>
  </Box>
)

/** What stands over the panel's first line, for it to be in line with the list's. */
const OVER_PANEL = 9

/** What is free under its last line. */
const UNDER_PANEL = 16

/**
 * The panel, as far from the bar's line as the list's first name is, and at
 * its foot what stands level with the field under the canvas.
 */
function inspector(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  room: Room,
  isAtFoot: boolean, // whether the field is at the window's foot
): RenderElement {
  const { Box } = kit
  const { hasRail, isBeside, high } = room
  const its = foot($, kit, studio)
  // What the field has round its box, within the line it stands in.
  const round = (FIELD - 32) / 2
  // As high as what is over that box, and the strip where that is beside it.
  const least = isBeside
    ? (hasRail ? STRIP : 0) + OVER + NAME + UNDER_NAME + high + FOOT + round
    : 1

  return (
    <Box
      flexDirection="column"
      {...(!isBeside && { flexGrow: 1, flexShrink: 1, minWidth: 0 })}
    >
      {/* The line at its side goes on beside both, and keeps the first high. */}
      <Box flexGrow={isAtFoot ? 1 : 0} gap={0}>
        {isBeside && rule(kit, true, least)}
        <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
          {isBeside ? (
            measured(kit, studio)
          ) : room.canMeasure ? (
            <Box gap={0}>{measured(kit, studio)}</Box>
          ) : (
            space(kit, 1, OVER_PANEL)
          )}
          {within(kit, panel($, kit, studio, hasRail))}
        </Box>
      </Box>
      <Box flexGrow={isAtFoot ? 0 : 1} gap={0}>
        {isBeside && rule(kit, true)}
        <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
          {!(its && isBeside) && space(kit, 1, its ? round : UNDER_PANEL - round)}
          {its && within(kit, its)}
          {its && space(kit, 1, LAST + round)}
        </Box>
      </Box>
    </Box>
  )
}

/**
 * What was pressed on the canvas: a part to pick, a link to follow, another
 * screen or a variant to look at. It only moves what is shown.
 */
export async function pressedOn(
  $: EngineInterface,
  data: unknown,
): Promise<void> {
  const { screen, state, at, to, pick, step, mark, none, cell } = (data ??
    {}) as Record<string, unknown>

  if (typeof cell === 'number') {
    if (cell > 4 && cell < 20) await look($, { cell })
  } else if (none === true) {
    await look($, { piece: null, open: null, mark: null })
  } else if (typeof mark === 'number') {
    const { screen: before } = await viewOf($)
    const isOther =
      typeof screen === 'string' &&
      SCREEN_NAME.test(screen) &&
      screen !== before

    // What was opened in the place of the list goes, for it to be seen.
    await look($, { ...(isOther && { screen }), open: null, mark })
  } else if (typeof step === 'number') {
    await look($, { step, section: 0 })
  } else if (
    pick === 'original' ||
    pick === 'a' ||
    pick === 'b' ||
    pick === 'c'
  ) {
    const { section } = await viewOf($)

    // It stands where it stood, among those that are on show.
    await look($, { pick, section })
  } else if (typeof to === 'string' && SCREEN_NAME.test(to)) {
    await follow($, to)
  } else if (typeof screen === 'string' && SCREEN_NAME.test(screen)) {
    const { screen: before } = await viewOf($)

    await look($, {
      ...(typeof at !== 'number' || before !== screen ? { screen } : {}),
      ...(isState(state) && { state }),
      // A part is picked to be changed, from wherever it is pressed.
      ...(typeof at === 'number' && {
        mode: 'design',
        piece: at,
        open: null,
        isOne: false,
      }),
    })
  }
}

const isState = (state: unknown): state is View['state'] =>
  typeof state === 'string' && Object.hasOwn(STATES, state)

/** Goes where a link leads: on in the job that is walked, if that goes there. */
async function follow($: EngineInterface, to: string): Promise<void> {
  const place = await placeOf($)
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return

  const view = await viewOf($)
  const { job, step, has, screens } = await gather($, place.home, kept, view)

  if (!screens.includes(to)) {
    $.ui.toast(`${inWords(to)} is not drawn yet.`)

    return
  }

  const steps = job?.steps ?? []
  const leads = (at: number) => steps[at]!.screen === to && has(steps[at]!)
  const order = [...steps.keys()]
  const next =
    order.find(at => at > step && leads(at)) ?? order.find(leads) ?? -1

  await look($, { screen: to, step: next })
}
