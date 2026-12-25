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
  RING,
  blank,
  framed,
  lookFor,
  longArrow,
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
const FOOT = 32
const LAST = 24
const FIELD = 40

/** What is free between screens, and between variants. */
const GAP = 20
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
  width: number // of the canvas in them
  sure: number // the same at the least
  high: number // of a screen
}

/** A column is 7 to 9 pixels in the app, and a row 16 to 20. */
const COLUMN = 8
const LEAST_COLUMN = 7
const ROW = 18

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
  const side = hasRail ? 20 : 16
  const taken =
    side * 2 + (hasRail ? RAIL : 0) + (hasPanel && isBeside ? SIDE + 1 : 0)
  const rest = TOP + STRIP + OVER + NAME + UNDER_NAME + FOOT + FIELD + LAST

  return {
    hasRail,
    isRoomy: columns >= ROOMY,
    isBeside,
    hasPanel,
    side,
    width: Math.max(160, columns * COLUMN - taken),
    sure: Math.max(140, columns * LEAST_COLUMN - taken),
    high: Math.min(MOST_HIGH, Math.max(LEAST_HIGH, (rows || 50) * ROW - rest)),
  }
}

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

/** How many stand in a row, and how large each is there at the most. */
type Row = {
  count: number
  scale: number
  down: number // so much of its window is on show, in the screen's pixels
}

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
  const count = Math.floor(
    ((zoom ? room.sure : room.width) + GAP) / (least + GAP),
  )

  return {
    count: Math.min(3, Math.max(1, count)),
    scale,
    // One that is larger is cut at the foot, for all else to stay.
    down: Math.min(down, room.high / scale),
  }
}

/** About how large that is, for the first step from there. */
const aboutIn = (room: Room, { count, scale }: Row, across: number) =>
  Math.min(scale, (room.width - (count - 1) * GAP) / count / across)

/** About how wide so many of them are, side by side. */
const togetherIn = (
  room: Room,
  { scale }: Row,
  across: number,
  count: number,
) => Math.min(room.width, count * across * scale + (count - 1) * GAP)

/** The name over a screen, at one height in every mode. */
function named(
  kit: Kit,
  name: string,
  isOn: boolean,
  end?: RenderElement | false,
  under = UNDER_NAME,
): RenderElement {
  const { Box, Text } = kit

  return (
    <Box flexDirection="column">
      {within(
        kit,
        <Box alignItems="center" gap={0}>
          <Box flexGrow={1} flexShrink={1} minWidth={0} overflow="hidden">
            <Text
              weight={isOn ? 'semibold' : 'medium'}
              dimColor={!isOn}
              wrap="truncate-end"
            >
              {name}
            </Text>
          </Box>
          {end}
          {space(kit, 1, NAME)}
        </Box>,
      )}
      {space(kit, 1, under)}
    </Box>
  )
}

/** What leads on from a screen, at the end of its name. */
function leading(kit: Kit, { isLeading, words }: Stop): RenderElement | false {
  const { Box, Text, Svg } = kit

  return (
    isLeading &&
    words !== undefined && (
      <Box alignItems="center" flexShrink={1} minWidth={0} gap={0}>
        {space(kit, 8, 16)}
        <Box flexShrink={1} minWidth={0} overflow="hidden">
          <Text size="footnote" dimColor wrap="truncate-end">
            {words}
          </Text>
        </Box>
        {space(kit, 4, 16)}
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
  isWalk?: boolean
  spots: Spot[]
}

/** Has what stands over and under a screen begin and end where that does. */
const inRing = (kit: Kit, children: RenderElement): RenderElement => (
  <kit.Box gap={0}>
    {space(kit, RING, 1)}
    <kit.Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
      {children}
    </kit.Box>
    {space(kit, RING, 1)}
  </kit.Box>
)

/** One screen on the canvas under its name, with what can be pressed on it. */
function board(
  $: EngineInterface,
  kit: Kit,
  { key, name, drawn, page, isOn, end, foot, isWalk = false, spots }: Board,
  lying: Lying,
): RenderElement {
  const { Box, Text, Button, Svg, Client } = kit
  const window = windowOf(page)
  const { across, round } = window
  const { scale, picked, down = window.down, isRinged = false } = lying
  const { capture, failure } = drawn ?? {}
  const free = isRinged ? RING * 2 : 0
  const source = capture
    ? screenOf(capture, lying).source
    : blank(
        Math.round(across * scale) + free,
        Math.round(down * scale) + free,
        round * scale,
        free / 2,
      )
  const at = picked
    ? spots.findIndex(({ post }) => (post as { at?: number }).at === picked.at)
    : -1
  const says =
    isOn && drawn?.isOld && drawn.isComing ? ', drawing it again' : ''
  const over = named(kit, `${name}${says}`, isOn, end, UNDER_NAME - free / 2)

  return (
    <Box
      key={`board-${key}`}
      flexDirection="column"
      flexShrink={1}
      minWidth={0}
    >
      {isRinged ? inRing(kit, over) : over}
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
      {foot && isRinged ? inRing(kit, foot) : foot}
    </Box>
  )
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
const pinsOf = ({ troubles }: Studio, drawn: Drawn | undefined): Pin[] =>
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

  return badges.map(({ number, x, y }) => ({
    post: { mark: number - 1, screen: drawn.screen },
    box: [(x - 12) / width, (y - 12) / height, 24 / width, 24 / height],
  }))
}

/** Goes on to see a long screen, in the air under it. */
function lookOn(
  $: EngineInterface,
  kit: Kit,
  { main, view, down }: Studio,
): RenderElement | false {
  const { Box, Text, Button } = kit
  const looks = main?.capture ? looksAt(main.capture, down) : 1
  const at = Math.min(view.section, looks - 1)
  const word = (id: string, label: string, to: number) => (
    <Button
      key={id}
      plain
      label={label}
      onPress={() => void look($, { section: to })}
    >
      <Box alignItems="center" gap={0}>
        {space(kit, 1, FOOT)}
        <Text size="footnote" dimColor>
          {label}
        </Text>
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
  const from = Math.max(
    0,
    Math.min(here - Math.floor((count - 1) / 2), stops.length - count),
  )

  return stops.map((_, at) => at).slice(from, from + count)
}

/** The screen on show between those that are come from and gone on to. */
function flow(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  { count, scale, down }: Row,
): RenderElement {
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
    const lying: Lying = {
      scale,
      down,
      ...(isMain && { look: view.section }),
      ...(isMain && piece && { picked: piece }),
      ...(mark &&
        isFirst &&
        drawn?.screen === mark.screen && {
          picked: partOf(mark, drawn?.capture),
        }),
      isDim: isPreview && !isMain,
      ...(isCheck && isFirst && { pins: pinsOf(studio, drawn) }),
    }
    const spots =
      !drawn || (isMain && drawn.isOld)
        ? // While a new picture comes, the old one's parts may have moved.
          []
        : [
            ...(isMain
              ? spotsOf(drawn, lying, ({ at: its, to }) =>
                  isPreview
                    ? to === undefined
                      ? undefined
                      : { to }
                    : { at: its },
                )
              : whole(
                  isPreview && stop.step !== undefined
                    ? { step: stop.step }
                    : { screen: stop.screen, state: stop.state },
                )),
            ...pinSpots(drawn, lying),
          ]

    return board(
      $,
      kit,
      {
        // One screen can be there twice, at two of its states.
        key: isFirst ? stop.screen : `${stop.screen}-${at}`,
        name: titleOf(stop.screen, isMain ? state : stop.state),
        drawn,
        page: view.width,
        isOn: isMain,
        end: leading(kit, stop),
        foot: isMain && lookOn($, kit, studio),
        isWalk: isPreview,
        spots,
      },
      lying,
    )
  })

  return row(kit, boards, GAP)
}

/** Side by side, so far apart whatever is free beside them. */
const row = (kit: Kit, all: RenderElement[], gap: number): RenderElement => (
  <kit.Box alignItems="flex-start" gap={0}>
    {all.flatMap((each, at) =>
      at === 0 ? [each] : [space(kit, gap, 1), each],
    )}
  </kit.Box>
)

/** What a small letter takes, about. */
const LETTER = 6.4

/** What is said of a variant under it. */
const saidOf = ({ pick, bets, why }: Option): string =>
  pick === 'original' ? 'The screen as it is.' : (why ?? bets ?? '')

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

/** The variants side by side, each with what it bets on under it. */
function variants(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  room: Room,
): RenderElement {
  const { Box, Text, Button } = kit
  const { options, view, prints, seen, screen, state, isOpen } = studio
  const { across, down } = windowOf(view.width)
  const isPhone = view.width === 390
  const least = isPhone ? 192 : 360
  const fits = Math.floor((room.width + GAP) / (least + GAP))
  const count =
    fits >= options.length ? options.length : Math.min(2, Math.max(1, fits))
  const gap =
    (room.width - (count - 1) * WIDE_GAP) / count >= least ? WIDE_GAP : GAP
  const wide = (room.width - (count - 1) * gap) / count
  const lines = Math.max(
    2,
    ...options.map(option =>
      Math.ceil((`Recommended. ${saidOf(option)}`.length * LETTER) / wide),
    ),
  )
  const scale = (room.high - lines * 18) / down
  const picked =
    options.find(each => each.pick === view.pick)?.pick ?? 'original'
  const use = (pick: Option['pick']) => {
    const print = prints.get(pick)
    const label =
      pick === 'original' ? 'Drop the others' : `Use ${pick.toUpperCase()}`

    return (
      <Button
        key={`use-${pick}`}
        plain
        label={label}
        onPress={() =>
          print === undefined
            ? look($, { pick })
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
        end: isOpen && use(pick),
        foot: (
          <Box flexDirection="column">
            {space(kit, 1, 12 - RING)}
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
      { scale, isPicked: isOn, isRinged: true },
    )
  })
  const rows = Array.from(
    { length: Math.ceil(boards.length / count) },
    (_, at) => boards.slice(at * count, (at + 1) * count),
  )

  return (
    <Box flexDirection="column">
      {rows.map((each, at) => (
        <Box flexDirection="column">
          {at > 0 && space(kit, 1, OVER)}
          {row(
            kit,
            [
              ...each,
              ...Array.from({ length: count - each.length }, () => (
                <Box flexDirection="column" flexShrink={1} minWidth={0}>
                  <kit.Svg
                    source={strut(Math.round(across * scale) + RING * 2, 1)}
                    alt=""
                  />
                </Box>
              )),
            ],
            gap - RING * 2,
          )}
        </Box>
      ))}
    </Box>
  )
}

/** How the screens stand where all are seen. */
type Small = {
  count: number // side by side
  wide: number
  between: number
  isWhole: boolean // they are all in sight at once
}

/** The least and the most a small screen is wide, and what is between them. */
const SMALL = {
  390: { least: 104, most: 152, between: 72 },
  1440: { least: 200, most: 300, between: 72 },
} as const

/**
 * As large as all of them have room at once, where that is enough to tell
 * them by; otherwise larger, and the page goes on.
 */
function smallIn({ stops, view }: Studio, room: Room): Small {
  const { across, down } = windowOf(view.width)
  const { least, most, between } = SMALL[view.width]
  const wideFor = (count: number) =>
    (room.width - (count - 1) * between) / count

  for (let rows = 1; rows <= 4; rows++) {
    const count = Math.ceil(stops.length / rows)
    const over = rows * (NAME + UNDER_NAME) + (rows - 1) * OVER
    const tall = (NAME + UNDER_NAME + room.high - over) / rows
    const wide = Math.floor(
      Math.min(most, wideFor(count), (tall * across) / down),
    )

    if (wide >= least) return { count, wide, between, isWhole: true }
  }

  const wide = most - 24

  return {
    count: Math.max(2, Math.floor((room.width + between) / (wide + between))),
    ...{ wide, between, isWhole: false },
  }
}

/** Every screen there is, small, in the order they are come to. */
function everything(
  kit: Kit,
  { stops, here, view }: Studio,
  { count, wide, between }: Small,
): RenderElement {
  const { Box, Text, Svg, Client } = kit
  const { across, down, round } = windowOf(view.width)
  const tall = Math.round((wide * down) / across)
  // Each takes the width there is for it, up to its own.
  const place = (key: string, children: RenderElement) => (
    <Box key={key} flexDirection="column" flexShrink={1} minWidth={0}>
      {children}
    </Box>
  )
  const small = ({ screen, state, drawn }: Stop, at: number) =>
    place(
      `board-all-${at}`,
      <Box flexDirection="column" minWidth={0}>
        {named(kit, titleOf(screen, state), at === here)}
        <Box position="relative" flexDirection="column" minWidth={0}>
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
      </Box>,
    )
  // Between two of them, what leads from the one to the other.
  const on = (stop: Stop | undefined) => (
    <Box flexDirection="column" flexShrink={0}>
      {space(kit, between, 1)}
      {stop?.isLeading &&
        stop.words !== undefined &&
        within(
          kit,
          <Box flexDirection="column" alignItems="center">
            {space(kit, 1, NAME + UNDER_NAME + Math.round(tall / 2) - 44)}
            <Box alignItems="flex-end" justifyContent="center" gap={0}>
              {space(kit, 6, 34)}
              <Box flexShrink={1} minWidth={0}>
                <Text size="footnote" dimColor maxLines={2}>
                  {stop.words}
                </Text>
              </Box>
              {space(kit, 6, 1)}
            </Box>
            {space(kit, 1, 4)}
            <Svg source={longArrow()} alt="leads on" width={44} height={12} />
          </Box>,
        )}
    </Box>
  )

  return (
    <Box flexDirection="column">
      {Array.from({ length: Math.ceil(stops.length / count) }, (_, line) => (
        <Box flexDirection="column">
          {line > 0 && space(kit, 1, OVER)}
          <Box alignItems="flex-start" gap={0}>
            {Array.from({ length: count }, (_, spot) => {
              const at = line * count + spot
              const stop = stops[at]

              return [
                stop
                  ? small(stop, at)
                  : place(
                      `empty-${at}`,
                      <Svg source={strut(wide, 1)} alt="" />,
                    ),
                spot < count - 1 && on(stop),
              ]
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

/** What the canvas shows, on the quiet ground, and the field under it. */
function canvas(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  room: Room,
  row: Row,
): RenderElement {
  const { Box } = kit
  const { high } = room
  const { view, stops } = studio
  const message = instead($, kit, studio)
  const small = view.isAll ? smallIn(studio, room) : undefined
  // Round those to pick there is room for a ring, inside what is free.
  const isRinged = !small && isPicking(studio)
  const side = room.side - (isRinged ? RING : 0)
  const wide =
    small || isRinged || message
      ? room.width
      : togetherIn(
          room,
          row,
          windowOf(view.width).across,
          Math.min(row.count, stops.length),
        )
  const asked = asking($, kit, studio, wide, room.hasRail)
  const field = asked && (isRinged ? inRing(kit, asked) : asked)
  // The field stands at one height, whatever is over it.
  const least = NAME + UNDER_NAME + high + FOOT
  // Of more screens than are in sight at once it stands over them.
  const isOver = small !== undefined && !small.isWhole
  const content = small
    ? everything(kit, studio, small)
    : isRinged
      ? variants($, kit, studio, room)
      : flow($, kit, studio, row)

  return (
    <Box
      key="canvas"
      flexDirection="column"
      flexGrow={1}
      backgroundColor="userMessageBackground"
    >
      {space(kit, 1, OVER)}
      <Box gap={0}>
        {space(kit, side, message ? least : 1)}
        <Box
          flexGrow={1}
          flexShrink={1}
          minWidth={0}
          alignItems={message ? 'center' : 'flex-start'}
          justifyContent="center"
          gap={0}
        >
          {message ? (
            message
          ) : (
            // What is over the field and the field share their edges.
            <Box flexDirection="column" flexShrink={1} minWidth={0}>
              {isOver && field && within(kit, field)}
              {isOver && space(kit, 1, OVER)}
              <Box gap={0}>
                <Box width={0} flexShrink={0}>
                  {space(kit, 1, least)}
                </Box>
                <Box flexDirection="column" flexShrink={1} minWidth={0}>
                  {content}
                  {isRinged && !room.hasRail && space(kit, 1, FOOT / 2)}
                </Box>
              </Box>
              {!isOver && field && within(kit, field)}
            </Box>
          )}
        </Box>
        {space(kit, side, 1)}
      </Box>
      {message && field && (
        <Box gap={0}>
          {space(kit, side, 1)}
          <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
            {field}
          </Box>
          {space(kit, side, 1)}
        </Box>
      )}
      <Box gap={0}>
        {space(kit, room.side, LAST)}
        <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
          {within(kit, status($, kit, studio, isNarrow(room.width)))}
        </Box>
        {space(kit, room.side, 1)}
      </Box>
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

/** What a part is called in the list: a mere box by the first words in it. */
function partName(pieces: Piece[], piece: Piece): string {
  if (piece.name !== piece.kind) return piece.name

  const holds = new Set([pieces.indexOf(piece)])
  const first = pieces.find((each, at) => {
    if (!holds.has(each.in)) return false
    holds.add(at)

    return each.name !== each.kind
  })

  return first ? `${piece.kind}: ${first.name}` : piece.name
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
  label: string,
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
            {label}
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
              label: shortened(oneLine(each.job, 80), MOST_NAME),
              whole: oneLine(each.job, 80),
              isOn: each === job,
              isQuiet: false,
              isRow: true,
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
          seeAll($, kit, studio, view.isAll ? 'Back' : 'See all'),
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

/** Over the canvas: on what, in which state and how large it shows screens. */
function strip(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  room: Room,
  row: Row,
): RenderElement {
  const { Box, Text, Button } = kit
  const { view, states, state, screens, screen, mode, isOpen } = studio
  const { hasRail, isRoomy } = room
  const { across } = windowOf(view.width)
  // Where all are to be seen beside each other their size is given.
  const hasZoom = isRoomy && !isPicking(studio) && view.isAll !== true
  const now = view.zoom ? row.scale : aboutIn(room, row, across)
  const most = mostZoom(room, across)
  const zoomTo = (step: number) =>
    look($, {
      zoom: Math.min(
        most,
        Math.max(LEAST_ZOOM, Math.round((now + step) * 100) / 100),
      ),
    })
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
              () => look($, { width }),
            ),
          ])}
          {hasLooks && room.isBeside && between}
          {hasLooks && room.isBeside && looks}
          {hasZoom && between}
          {hasZoom && (
            <Box alignItems="center" gap={0}>
              {tool(
                kit,
                'zoom-out',
                'minus',
                'Smaller view',
                now > LEAST_ZOOM,
                () => zoomTo(-0.1),
              )}
              <Button
                key="zoom-fit"
                plain
                label="As large as it fits"
                onPress={() => void look($, { zoom: null })}
              >
                <Box flexDirection="column" alignItems="center">
                  {space(kit, 36, 1)}
                  <Text size="footnote" dimColor tabular>
                    {`${Math.round(now * 100)}%`}
                  </Text>
                  {space(kit, 36, 1)}
                </Box>
              </Button>
              {tool(kit, 'zoom-in', 'plus', 'Larger view', now < most, () =>
                zoomTo(0.1),
              )}
            </Box>
          )}
        </Box>
        <Box flexGrow={1} alignItems="center" justifyContent="flex-end" gap={0}>
          {space(kit, 1, STRIP - 1)}
          {isPicking(studio) &&
            isOpen &&
            tile(
              kit,
              {
                id: 'variants',
                label: hasRail ? 'Draw three more' : 'Three more',
                isOn: false,
                isSmall: true,
                isQuiet: !studio.mayCheck,
                isEdged: true,
                high: 28,
              },
              () => drawThree($, studio),
            )}
          {hasStepper && (
            <Box alignItems="center" gap={0}>
              {tool(kit, 'screen-before', 'back', 'Screen before', at > 0, () =>
                look($, { screen: screens[at - 1]! }),
              )}
              {seeAll($, kit, studio, `${at + 1} of ${screens.length}`)}
              {tool(
                kit,
                'screen-next',
                'go',
                'Next screen',
                at < screens.length - 1,
                () => look($, { screen: screens[at + 1]! }),
              )}
            </Box>
          )}
          {space(kit, room.side - (hasRail ? 0 : 4), 1)}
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

/** Approving, always at the same place, and said there while it can't be. */
function mainButton(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement {
  const { Box, Text } = kit
  const { content, shown, isOpen } = studio
  const at = content.buttons.findIndex(each => each.press === 'approve')

  if (at >= 0 && studio.canvas?.is !== 'checking') {
    const { undecided } = studio
    const note = undecided.length > 0 ? notChosen(undecided) : ''

    return <Box>{buttons($, kit, shown, content, at, at + 1, note)}</Box>
  }

  return (
    <Box
      borderStyle="round"
      borderColor="promptBorder"
      alignItems="center"
      gap={0}
    >
      {space(kit, 11, 28)}
      <Text dimColor>{isOpen ? 'Approve the design' : 'Approved'}</Text>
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
  width: number, // that it has, about
  hasRail: boolean,
): RenderElement | false {
  const { Box, Button, Input } = kit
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

  return (
    <Box key="asking" alignItems="center" gap={0}>
      {space(kit, 1, FIELD)}
      <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
        <Input
          key={`ask-${screen}`}
          placeholder={
            isMixing
              ? width < 480
                ? 'Ask for a mix of A and B'
                : 'Ask for a mix, like the top of A with the list of B'
              : piece
                ? // The panel has its name; there is no room for it here.
                  isSlim
                  ? 'Ask to change this part'
                  : `Ask Claude to change ${oneLine(piece.name, 28)}`
                : mode === 'preview'
                  ? isSlim
                    ? 'Say what should happen'
                    : 'Tell Claude what should happen here'
                  : `${isSlim ? 'Ask to change' : 'Ask Claude to change'} ${inWords(screen)}`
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
          label="Ask"
          onPress={() => ask(typed?.of === screen ? typed.text : (words ?? ''))}
        />
      )}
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
  }
  const { hasRail, isBeside, hasPanel } = room
  const over = (
    <Box flexDirection="column" flexShrink={0}>
      {strip($, kit, studio, room, row)}
      {rule(kit)}
    </Box>
  )
  const aside = hasPanel && (
    <Box key="side" flexShrink={0} gap={0}>
      {inspector($, kit, studio, room)}
    </Box>
  )

  return (
    <Box flexDirection="column" minHeight={scroll.bodyRows || 1}>
      {bar($, kit, studio, room)}
      {rule(kit)}
      {!hasRail && over}
      <Box
        flexDirection={isBeside ? 'row' : 'column'}
        flexGrow={1}
        alignItems="stretch"
        gap={0}
      >
        {hasRail && rail($, kit, studio, room)}
        {hasRail && rule(kit, true)}
        <Box
          key="middle"
          flexDirection="column"
          flexGrow={1}
          flexShrink={1}
          minWidth={0}
        >
          {hasRail && over}
          {canvas($, kit, studio, room, row)}
        </Box>
        {!isBeside && rule(kit)}
        {aside}
      </Box>
    </Box>
  )
}

/** What stands over the panel's first line, for it to be in line with the list's. */
const OVER_PANEL = 9

/**
 * The panel, as far from the bar's line as the list's first name is, and at
 * its foot what stands level with the field under the canvas.
 */
function inspector(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  room: Room,
): RenderElement {
  const { Box } = kit
  const { hasRail, isBeside, high } = room
  const its = foot($, kit, studio)
  // As high as what is over the field, and the strip where that is beside it.
  const least = isBeside
    ? (hasRail ? STRIP : 0) + OVER + NAME + UNDER_NAME + high + FOOT
    : 1

  return (
    <Box
      flexDirection="column"
      {...(!isBeside && { flexGrow: 1, flexShrink: 1, minWidth: 0 })}
    >
      {/* The line at its side goes on beside both, and keeps the first high. */}
      <Box gap={0}>
        {isBeside && rule(kit, true, least)}
        <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
          {space(kit, isBeside ? SIDE : 1, OVER_PANEL)}
          {within(kit, panel($, kit, studio, hasRail))}
        </Box>
      </Box>
      <Box flexGrow={1} gap={0}>
        {isBeside && rule(kit, true)}
        <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
          {space(kit, 1, its ? (FIELD - 32) / 2 : 16)}
          {its && within(kit, its)}
          {its && space(kit, 1, LAST)}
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
  const { screen, state, at, to, pick, step, mark, none } = (data ??
    {}) as Record<string, unknown>

  if (none === true) {
    await look($, { piece: null, open: null, mark: null })
  } else if (typeof mark === 'number') {
    const { screen: before } = await viewOf($)
    const isOther =
      typeof screen === 'string' &&
      SCREEN_NAME.test(screen) &&
      screen !== before

    await look($, { ...(isOther && { screen }), mark })
  } else if (typeof step === 'number') {
    await look($, { step, section: 0 })
  } else if (
    pick === 'original' ||
    pick === 'a' ||
    pick === 'b' ||
    pick === 'c'
  ) {
    await look($, { pick })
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
