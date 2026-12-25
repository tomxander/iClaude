/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { EngineInterface, RenderElement, RenderInput } from 'claude-code'

import type { Piece, View } from '../../types'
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
  EDGE,
  blank,
  boardOf,
  framed,
  ground,
  heightOn,
  isCut,
  strut,
  windowOf,
} from './drawn'
import { gather, showUnsure } from './gather'
import type { Drawn, Mode, Option, Studio } from './gather'
import { inWords, titleOf } from './names'
import { panel, tell } from './panel'
import { RAIL, SIDE, choice, fillOf, tool } from './parts'
import type { Kit } from './parts'
import type { Spot } from './pointer'

type PaneInput = Extract<RenderInput, { component: 'Pane' }>

const MODES: [Mode, string][] = [
  ['design', 'Design'],
  ['preview', 'Preview'],
  ['variants', 'Variants'],
  ['check', 'Check'],
]

/** What the canvas keeps free over and under a screen, its name included. */
const AIR = 58

/** The room there is, in columns and pixels. */
type Room = {
  columns: number
  isWide: boolean // the rail has a place
  isBeside: boolean // the panel has one
  middle: number // the columns of the canvas
  width: number // and its pixels, at the least
  height: number
}

function roomIn(columns: number, rows: number): Room {
  const isWide = columns >= 110
  const isBeside = columns >= 62
  const middle =
    columns - (isBeside ? SIDE + 2 : 0) - (isWide ? RAIL + 2 : 0)

  return {
    columns,
    isWide,
    isBeside,
    middle,
    // A column is 7 to 9 pixels in the app: counted small, so nothing is cut.
    width: Math.max(240, middle * 7),
    // Over the panel, it leaves room for the start of that to be in sight.
    height: isBeside
      ? Math.min(620, Math.max(500, (rows || 44) * 17 - 170))
      : 460,
  }
}

/** How large the screen on show is drawn: whole, as far as the room goes. */
function scaleIn(room: Room, { view, mode, options }: Studio): number {
  if (mode === 'variants' && options.length > 0) {
    return besideIn(room, view.width, options.length).scale
  }

  const { across: w, down: tall } = windowOf(view.width)
  const fit = Math.min((room.height - AIR - EDGE * 2) / tall, widest(room, w))

  // Zoomed in a wide pane, it is whole again in one with no zoom to undo it.
  return hasZoom(room) && view.zoom
    ? Math.min(view.zoom, mostZoom(room, w))
    : Math.floor(fit * 100) / 100
}

const LEAST_ZOOM = 0.25
const MOST_ZOOM = 1.2

const hasZoom = ({ columns }: Room) => columns >= 92

/** What a screen can be drawn at with both its sides in sight. */
const widest = ({ width }: Room, page: number) =>
  Math.floor(((width - EDGE * 2 - 8) / page) * 100) / 100

const mostZoom = (room: Room, page: number) =>
  Math.min(MOST_ZOOM, widest(room, page))

/** How the variants stand beside each other, and how large each is. */
function besideIn(room: Room, page: 390 | 1440, count: number) {
  const { across: w, down: tall } = windowOf(page)
  const across = room.width >= 560 && page === 390 ? count : 2
  const down = Math.ceil(count / across)
  // Two rows are as high as it takes to tell the screens apart.
  const height = down > 1 ? Math.max(room.height, 620) : room.height
  const scale =
    Math.floor(
      Math.min(
        ((room.width - 40 - (across - 1) * 20) / across - EDGE * 2) / w,
        ((height - 44) / down - 40 - EDGE * 2) / tall,
      ) * 100,
    ) / 100

  return { across, down, scale }
}

/** A name over what is on the canvas, clear of the dots of the ground. */
function caption(
  { Box, Text, Svg }: Kit,
  name: string,
  isOn: boolean,
  inset: number,
  note = '',
): RenderElement {
  return (
    <Box alignItems="center">
      {inset > 0 && (
        <Svg source={strut(inset, 20)} alt="" width={inset} height={20} />
      )}
      <Box backgroundColor="userMessageBackground">
        <Text size="footnote" dimColor={!isOn} wrap="truncate-end">
          {name}
        </Text>
      </Box>
      {note !== '' && (
        <Box backgroundColor="userMessageBackground">
          <Text size="footnote" dimColor wrap="truncate-end">
            {`, ${note}`}
          </Text>
        </Box>
      )}
    </Box>
  )
}

/** One screen on the canvas under its name, with what can be pressed on it. */
function board(
  kit: Kit,
  {
    key,
    name,
    drawn,
    scale,
    isOn,
    isWhole,
    picked,
    isPicked = false,
    isWalk = false,
    hasNote = true,
    spots,
    width: page,
  }: {
    key: string
    name: string
    drawn: Drawn
    scale: number
    isOn: boolean
    isWhole: boolean
    picked?: Piece | undefined
    isPicked?: boolean
    isWalk?: boolean
    hasNote?: boolean // what is wrong with its picture is said after its name
    spots: Spot[]
    width: 390 | 1440
  },
): RenderElement {
  const { Box, Svg, Client } = kit
  const { capture } = drawn
  const { across: w, down: tall, round } = windowOf(page)
  const wide = Math.round(w * scale) + EDGE * 2
  const stretches = capture
    ? boardOf(capture, scale, { isWhole, picked, isPicked })
    : [
        {
          source: blank(wide, Math.round(tall * scale) + EDGE * 2, round * scale, EDGE),
          width: wide,
          height: Math.round(tall * scale) + EDGE * 2,
        },
      ]
  const at = picked
    ? spots.findIndex(({ post }) => (post as { at?: number }).at === picked.at)
    : -1

  return (
    <Box key={`board-${key}`} flexDirection="column" flexShrink={0}>
      {caption(
        kit,
        name,
        isOn,
        EDGE,
        !hasNote
          ? ''
          : drawn.failure
            ? 'no picture'
            : isOn && drawn.isOld && drawn.isComing
              ? 'drawing it again'
              : '',
      )}
      <Box position="relative" flexDirection="column">
        {stretches.map(({ source, width, height }, index) => (
          <Svg
            source={source}
            alt={index === 0 ? `${name}, on the canvas` : ''}
            width={width}
            height={height}
          />
        ))}
        {spots.length > 0 && (
          <Box position="absolute" top={0} left={0} right={0} bottom={0}>
            <Client
              key={`canvas-${key}`}
              module="./pointer.tsx"
              props={{ spots, picked: at, isWalk }}
              width="100%"
              height="100%"
            />
          </Box>
        )}
      </Box>
    </Box>
  )
}

/** The parts of a screen that can be pressed, as shares of its drawing. */
function spotsOf(
  { capture, screen }: Drawn,
  scale: number,
  isWhole: boolean,
  postOf: (piece: Piece) => unknown,
): Spot[] {
  if (!capture) return []

  const wide = Math.round(capture.w * scale) + EDGE * 2
  const tall = Math.round(heightOn(capture, isWhole) * scale) + EDGE * 2

  return (capture.pieces ?? []).flatMap(piece => {
    const post = piece.w > 0 && piece.h > 0 ? postOf(piece) : undefined

    return post === undefined
      ? []
      : [
          {
            post: { screen, ...(post as object) },
            box: [
              (EDGE + piece.x * scale) / wide,
              (EDGE + piece.y * scale) / tall,
              (piece.w * scale) / wide,
              (piece.h * scale) / tall,
            ] as Spot['box'],
          },
        ]
  })
}

/** The whole of a drawing as one thing to press. */
const whole = (post: unknown): Spot[] => [{ box: [0, 0, 1, 1], post }]

/** What the canvas shows, laid out in the room it has. */
function boards(kit: Kit, studio: Studio, room: Room, scale: number) {
  const { mode, main, all, piece, screen, view, options } = studio

  if (!main || screen === undefined) return []

  if (mode === 'variants' && options.length > 0) {
    const { across, down } = besideIn(room, view.width, options.length)
    const pick =
      options.find(each => each.pick === view.pick)?.pick ?? 'original'
    // A name wider than its screen would push the ones beside it.
    const isRoomy = windowOf(view.width).across * scale >= 96
    const nameOf = ({ pick: its, why, drawn: { failure } }: Option) => {
      const says = failure
        ? ', no picture'
        : why === undefined
          ? ''
          : ', recommended'

      return its === 'original'
        ? 'Now'
        : `${its.toUpperCase()}${isRoomy ? says : ''}`
    }
    const drawn = options.map(option =>
      board(kit, {
        key: `pick-${option.pick}`,
        name: nameOf(option),
        hasNote: false,
        drawn: option.drawn,
        scale,
        isOn: option.pick === pick,
        // Over the panel, whole ones would push what is said of them away.
        isWhole: room.isBeside,
        isPicked: option.pick === pick,
        spots: whole({ pick: option.pick }),
        width: view.width,
      }),
    )

    return Array.from({ length: down }, (_, at) =>
      drawn.slice(at * across, (at + 1) * across),
    )
  }

  const { across: w } = windowOf(view.width)
  const isPreview = mode === 'preview'
  const large = board(kit, {
    key: screen,
    name: titleOf(screen, studio.state),
    drawn: main,
    scale,
    isOn: true,
    isWhole: true,
    picked: piece,
    isWalk: isPreview,
    // While a new picture comes, the old one's parts may have moved.
    spots: main.isOld
      ? []
      : spotsOf(main, scale, true, ({ at, to }) =>
          isPreview ? (to === undefined ? undefined : { to }) : { at },
        ),
    width: view.width,
  })
  const spare = (room.width - w * scale - EDGE * 2 - 56) / 2
  const lesser =
    Math.floor(Math.min(scale * 0.7, (spare - EDGE * 2) / w) * 100) / 100
  const here = all.findIndex(each => each.screen === screen)

  if (isPreview || lesser * w < 100 || all.length < 3) return [[large]]

  const beside = (step: number) => {
    const drawn = all[(here + step + all.length) % all.length]!

    return board(kit, {
      key: drawn.screen,
      name: inWords(drawn.screen),
      drawn,
      scale: lesser,
      isOn: false,
      isWhole: false,
      spots: whole({ screen: drawn.screen }),
      width: view.width,
    })
  }

  return [[beside(-1), large, beside(1)]]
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
  if (!main?.failure) return false

  const { failed } = main.failure

  return (
    <Box flexDirection="column" gap="sm" alignItems="center">
      <Text>
        {failed === NO_BROWSER
          ? 'The studio draws with Chrome, Chromium or Edge, and there is none here.'
          : `There is no picture of ${inWords(screen)}: ${failed}.`}
      </Text>
      <Box gap="xs">
        {failed === NO_BROWSER && mayCheck && (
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

/** How high the canvas is: for whole screens, with no more than room to spare. */
function highOf(studio: Studio, room: Room, scale: number): number {
  const { main, mode, options, view } = studio
  const { down } = windowOf(view.width)
  const isWhole = mode !== 'variants' || room.isBeside
  const high = ({ capture }: Drawn) =>
    Math.round((capture ? heightOn(capture, isWhole) : down) * scale) + EDGE * 2
  let all = 0

  if (mode === 'variants' && options.length > 0) {
    const { across } = besideIn(room, view.width, options.length)

    for (let at = 0; at < options.length; at += across) {
      const row = options.slice(at, at + across).map(each => high(each.drawn))

      all += Math.max(...row) + 36
    }
    all += AIR - 36
  } else if (main) {
    all = high(main) + AIR
  }

  // A laptop's screen is low where the canvas is narrow.
  const least =
    view.width === 1440 && !room.isWide && main?.failure === undefined
      ? 320
      : room.height

  return Math.max(least, all)
}

function canvas(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  room: Room,
  scale: number,
): RenderElement {
  const { Box, Svg } = kit
  const { mode } = studio
  const height = highOf(studio, room, scale)
  const rows = instead($, kit, studio) || boards(kit, studio, room, scale)
  const isMessage = !Array.isArray(rows)

  return (
    <Box
      key="canvas"
      position="relative"
      overflow="hidden"
      borderStyle="round"
      borderColor="userMessageBackground"
      backgroundColor="userMessageBackground"
    >
      <Svg source={strut(1, height)} alt="" width={1} height={height} />
      <Box position="absolute" top={0} left={0} right={0} justifyContent="center">
        <Svg source={ground(room.middle * 8, height * 2)} alt="Canvas" />
      </Box>
      <Box
        position="absolute"
        top={0}
        left={0}
        right={0}
        bottom={0}
        flexDirection="column"
        alignItems="center"
        justifyContent={isMessage ? 'center' : 'flex-start'}
      >
        {/* Names in one line, at one height in every mode, between two rows of
            the ground's dots. */}
        {isMessage
          ? rows
          : rows.map((row, at) => [
              <Svg
                source={strut(1, at === 0 ? 18 : 16)}
                alt=""
                width={1}
                height={at === 0 ? 18 : 16}
              />,
              <Box
                gap={mode === 'variants' ? 'lg' : 'md'}
                alignItems="flex-start"
                justifyContent="center"
              >
                {row}
              </Box>,
            ])}
      </Box>
    </Box>
  )
}

/** A screen's small picture, as large while it is still to come. */
function small({ Svg }: Kit, drawn: Drawn, page: 390 | 1440, high: number) {
  const { across: w, down: tall } = windowOf(page)
  const width = Math.round((high * w) / tall)

  return (
    <Svg
      source={
        drawn.capture
          ? framed(thumbOf(drawn.capture, width), width, high, page === 390 ? 3 : 2)
          : blank(width, high, page === 390 ? 3 : 2)
      }
      alt=""
      width={width}
      height={high}
    />
  )
}

/** One of the rail's list; the picked one is filled. */
function entry(
  { Box, Text, Button, Svg }: Kit,
  id: string,
  label: string,
  isOn: boolean,
  { lead, inset = 0 }: { lead?: RenderElement; inset?: number },
  onPress: () => unknown,
): RenderElement {
  return (
    <Button
      key={id}
      plain
      label={`${label}${isOn ? ', chosen' : ''}`}
      onPress={() => void onPress()}
    >
      <Box
        width={RAIL}
        height={lead ? 3.4 : 1.6}
        gap={lead ? 'sm' : 0}
        paddingX={1}
        alignItems="center"
        {...fillOf(isOn)}
      >
        {inset > 0 && (
          <Svg source={strut(inset, 16)} alt="" width={inset} height={16} />
        )}
        {lead}
        <Box flexShrink={1} overflow="hidden">
          <Text dimColor={!isOn} wrap="truncate-end">
            {label}
          </Text>
        </Box>
      </Box>
    </Button>
  )
}

/** The parts there are to see in the list: those round the picked one. */
export function layersOf(
  pieces: Piece[],
  picked: Piece | undefined,
): { piece: Piece; depth: number }[] {
  const at = picked ? pieces.findIndex(each => each.at === picked.at) : -1
  const open = new Set<number>([-1])

  for (let up = at; up >= 0; up = pieces[up]!.in) open.add(up)

  const depths = new Map<number, number>([[-1, -1]])

  return pieces.flatMap((piece, index) => {
    const depth = (depths.get(piece.in) ?? -1) + 1

    depths.set(index, depth)

    return open.has(piece.in) ? [{ piece, depth }] : []
  })
}

/** What a part is called in the list: a mere box by the first words in it. */
function layerName(pieces: Piece[], piece: Piece): string {
  if (piece.name !== piece.kind) return piece.name

  const within = new Set([pieces.indexOf(piece)])
  const first = pieces.find((each, at) => {
    if (!within.has(each.in)) return false
    within.add(at)

    return each.name !== each.kind
  })

  return first ? `${piece.kind}: ${first.name}` : piece.name
}

/** What brings another screen or state along, where a walk has led to one. */
const hereOf = ({ screen, state, view }: Studio): Partial<View> => ({
  ...(screen !== undefined && screen !== view.screen && { screen }),
  ...(state !== view.state && { state }),
})

function rail(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  height: number,
): RenderElement {
  const { Box, Text, Button } = kit
  const { view, all, screen, pieces, piece } = studio
  const isLayers = view.rail === 'layers'
  const layers = isLayers ? layersOf(pieces, piece) : []
  const most = view.isMore
    ? layers.length
    : Math.max(12, Math.floor((height + 40) / 30))
  // The picked one is in sight, however long the list.
  const at = layers.findIndex(each => each.piece.at === piece?.at)
  const from = Math.max(0, Math.min(at - 6, layers.length - most))
  const rest = layers.length - most

  return (
    <Box flexDirection="column" gap="xs">
      <Box gap="xs">
        {choice(kit, 'rail-screens', 'Screens', !isLayers, () =>
          look($, { rail: 'screens' }),
        )}
        {choice(kit, 'rail-layers', 'Layers', isLayers, () =>
          look($, { rail: 'layers' }),
        )}
      </Box>
      <Box flexDirection="column">
        {isLayers
          ? layers
              .slice(from, from + most)
              .map(({ piece: each, depth }) =>
                entry(
                  kit,
                  `layer-${each.at}`,
                  `${layerName(pieces, each)}${each.isHidden ? ', hidden' : ''}`,
                  each.at === piece?.at,
                  { inset: Math.min(depth, 4) * 10 },
                  () =>
                    look($, {
                      ...hereOf(studio),
                      mode: 'design',
                      piece: each.at,
                    }),
                ),
              )
          : all.map(each =>
              entry(
                kit,
                `screen-${each.screen}`,
                inWords(each.screen),
                each.screen === screen,
                { lead: small(kit, each, view.width, view.width === 390 ? 52 : 28) },
                () => showScreen($, studio, each.screen),
              ),
            )}
        {isLayers && rest > 0 && (
          <Button
            key="more-layers"
            plain
            label={`${rest} more parts`}
            onPress={() => void look($, { isMore: true })}
          >
            <Box paddingX={1} height={1.6} alignItems="center" {...fillOf(false)}>
              <Text dimColor>{`${rest} more`}</Text>
            </Box>
          </Button>
        )}
      </Box>
    </Box>
  )
}

/** Shows a screen by itself: a walk through a job is left with it. */
function showScreen($: EngineInterface, { mode }: Studio, screen: string) {
  return look($, { screen, ...(mode === 'preview' && { step: -1 }) })
}

/** The screens in a row over the canvas, where the rail has no place. */
function strip(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement {
  const { Box } = kit
  const { all, screen } = studio

  return (
    <Box key="strip" flexWrap="wrap">
      {all.map(each =>
        choice(
          kit,
          `screen-${each.screen}`,
          oneLine(inWords(each.screen), 20),
          each.screen === screen,
          () => showScreen($, studio, each.screen),
        ),
      )}
    </Box>
  )
}

/** The one main thing to do, always at the same place. */
function mainButton(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement {
  const { Box, Text, Button } = kit
  const { content, shown, usePrint, seen, screen, state, isOpen } = studio
  const isPicking = studio.mode === 'variants' && studio.options.length > 0
  const pick =
    studio.options.find(each => each.pick === studio.view.pick)?.pick ??
    'original'
  const use = pick === 'original' ? 'Keep this one' : `Use ${pick.toUpperCase()}`

  if (isPicking && usePrint !== undefined) {
    return (
      <Button
        key="use"
        variant="primary"
        label={use}
        onPress={() =>
          press($, seen.station, {
            do: 'use',
            seen,
            look: { screen: screen!, pick, state, width: studio.view.width },
            print: usePrint,
          })
        }
      />
    )
  }

  const at = content.buttons.findIndex(each => each.press === 'approve')

  if (!isPicking && at >= 0 && studio.canvas?.is !== 'checking') {
    return (
      <Box>{buttons($, kit, shown, content, at, at + 1)}</Box>
    )
  }

  // Said where the button is, while it can't be pressed.
  return (
    <Box height={1.7} paddingX={1} alignItems="center">
      <Text dimColor>{isPicking ? use : isOpen ? 'Approve the design' : 'Approved'}</Text>
    </Box>
  )
}

/** The pixels the main button has at the least. */
const SLOT = 156

function bar(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  room: Room,
  scale: number,
): RenderElement {
  const { Box, Text, Button, Svg } = kit
  const { mode, history, mayEdit, seen, view } = studio
  const { isBeside, isWide } = room
  const isFixed = mode === 'variants' && studio.options.length > 0
  const most = mostZoom(room, windowOf(view.width).across)
  const zoomTo = (step: number) =>
    look($, {
      zoom: Math.min(
        most,
        Math.max(LEAST_ZOOM, Math.round((scale + step) * 100) / 100),
      ),
    })
  const go = async (isBack: boolean) => {
    const place = await placeOf($)
    const came = isBack ? await undo($, place, seen) : await redo($, place, seen)

    tell($, came)
    if (came.is === 'done') await showUnsure($)
  }

  return (
    <Box
      key="bar"
      flexDirection={isBeside ? 'row' : 'column'}
      alignItems={isBeside ? 'center' : 'stretch'}
      justifyContent="space-between"
      gap={isBeside ? 'md' : 'xs'}
    >
      <Box gap={isBeside ? 'xs' : 0} alignItems="center">
        {MODES.map(([id, label]) =>
          choice(kit, `mode-${id}`, label, mode === id, () => enter($, studio, id)),
        )}
      </Box>
      <Box
        gap={isWide ? 'md' : 'sm'}
        alignItems="center"
        justifyContent="space-between"
      >
        {hasZoom(room) && (
          <Box alignItems="center">
            {tool(kit, 'zoom-out', 'minus', 'Smaller view', !isFixed && scale > LEAST_ZOOM, () =>
              zoomTo(-0.1),
            )}
            <Button
              key="zoom-fit"
              plain
              label="Whole screen"
              onPress={() => void look($, { zoom: null })}
            >
              <Box width={5} height={1.7} alignItems="center" justifyContent="center">
                <Text size="footnote" dimColor tabular>
                  {`${Math.round(scale * 100)}%`}
                </Text>
              </Box>
            </Button>
            {tool(kit, 'zoom-in', 'plus', 'Larger view', !isFixed && scale < most, () =>
              zoomTo(0.1),
            )}
          </Box>
        )}
        <Box alignItems="center">
          {/* Under the first of the modes, where they stand over it. */}
          {!isBeside && (
            <Svg source={strut(3, 28)} alt="" width={3} height={28} />
          )}
          {tool(kit, 'take-back', 'undo', 'Undo', history.canUndo && mayEdit, () =>
            go(true),
          )}
          {tool(kit, 'put-back', 'redo', 'Redo', history.canRedo && mayEdit, () =>
            go(false),
          )}
        </Box>
        {/* As wide as the longest of what it says, for the rest to stay. */}
        <Box flexDirection="column" alignItems="flex-end">
          <Svg source={strut(SLOT, 1)} alt="" width={SLOT} height={1} />
          {mainButton($, kit, studio)}
        </Box>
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
    const step = jobs[job]?.steps.findIndex(each => each.screen === screen) ?? -1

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

/** What Claude is asked under the canvas, about what is picked. */
function asking(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  isNarrow: boolean,
): RenderElement | false {
  const { Box, Button, Input } = kit
  const { piece, screen, state, view, seen, mode, options, words, mayAsk } =
    studio

  if (screen === undefined) return false
  // Once it is approved there is nothing to ask for here but to open it again.
  if (!studio.isOpen) {
    return (
      <Box key="reopen-row" width="100%">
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

  return (
    <Input
      key={`ask-${screen}`}
      placeholder={
        mode === 'variants' && options.length > 0
            ? isNarrow
              ? 'Ask for a mix of A and B'
              : 'Ask for a mix, like the top of A with the list of B'
            : piece
              ? `Ask Claude to change this ${piece.kind.toLowerCase()}`
              : `Ask Claude to change ${inWords(screen)}`
      }
      submitLabel="send"
      {...(words && { value: words })}
      onSubmit={(text: string) => void ask(text)}
    />
  )
}

/** What approving comes to while variants wait. */
const notChosen = (screens: string[]) =>
  screens.length === 1
    ? `${inWords(screens[0]!)} has variants. Approving keeps the screen as it is now.`
    : `${screens.length} screens have variants. Approving keeps them as they are now.`

/** Why the variant that is picked can't be used now, and what helps. */
function notUsable(
  $: EngineInterface,
  { Box, Text, Button }: Kit,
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
    <Box key="status" flexDirection="column" gap="xs">
      <Text size="footnote" dimColor>
        {failure
          ? `${name} can't be used until there is a picture of ${of}: ${plain(failure.failed)}.`
          : `${name} can be used once it is drawn.`}
      </Text>
      {/* Without the screen's own picture the canvas has that button. */}
      {drawn.failure && !main?.failure && (
        <Box>
          <Button key="again" label="Try again" onPress={() => tryAgain($)} />
        </Box>
      )}
    </Box>
  )
}

/** What goes on, what the last press came to, and what there is to do. */
function status(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  isBeside: boolean,
): RenderElement {
  const { Box, Text } = kit
  const { shown, content, canvas: own, isOpen, usePrint, main, options } = studio
  const isChecking = own?.is === 'checking'
  const atWork = isChecking ? null : working(kit, shown)

  if (atWork) return <Box key="status">{atWork}</Box>
  if (isChecking) {
    return (
      <Box key="status" flexDirection="column">
        <Text size="footnote" dimColor wrap="truncate-end">
          {`${own.text} You can go on.`}
        </Text>
      </Box>
    )
  }

  if (isOpen && options.length > 0 && usePrint === undefined) {
    const why = notUsable($, kit, studio)

    if (why) return why
  }

  const quiet = (text: string) => (
    <Text size="footnote" dimColor>
      {plain(text)}
    </Text>
  )
  const isPlain =
    !content.isTrouble &&
    (/^ready for you|^needs your|^choose a variant/.test(content.state) || !isOpen)
  // There is a button for that here.
  const items = content.body.flat().filter(({ text }) => text !== TO_REOPEN)
  const rest = content.buttons
    .map((each, at) => ({ each, at }))
    .filter(({ each }) => each.press !== 'approve' && each.press !== 'studio')

  return (
    <Box key="status" flexDirection="column" gap="xs">
      {(!isPlain || items.length === 0) && (
        <Text
          size={content.isTrouble ? 'body' : 'footnote'}
          dimColor={!content.isTrouble}
          weight={content.isTrouble ? 'medium' : 'regular'}
        >
          {usePrint !== undefined
            ? studio.view.pick === 'original'
              ? 'Keeping this one takes the others away.'
              : 'Nothing changes until you use it.'
            : isPlain && isOpen
              ? 'Ready for your approval.'
              : content.heading}
        </Text>
      )}
      {items.map(each => (each.isWarning || each.isPath ? item(kit, each) : quiet(each.text)))}
      {usePrint === undefined &&
        studio.undecided.length > 0 &&
        quiet(notChosen(studio.undecided))}
      {(options.length > 0 ? options.map(({ drawn }) => drawn) : [main]).some(
        each =>
          each?.capture &&
          (isCut(each.capture) ||
            (options.length > 0 &&
              !isBeside &&
              each.capture.h > windowOf(studio.view.width).down)),
      ) &&
        quiet('The rest of this long screen is not shown.')}
      {studio.isSimpler &&
        main?.capture &&
        quiet('Shadows and photos are not drawn here.')}
      {rest.length > 0 && (
        <Box gap="xs">
          {rest.map(({ at }) => buttons($, kit, shown, content, at, at + 1))}
        </Box>
      )}
    </Box>
  )
}

/**
 * The studio of the desktop app: a canvas with the real screens, whose parts
 * can be pressed, between a list of them and a panel for what is picked. One
 * grid holds it: every column begins at one top and ends at one edge.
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
  const studio = await gather($, home, kept, view)
  const room = roomIn(columns, scroll.bodyRows)
  const scale = scaleIn(room, studio)
  const { isWide, isBeside } = room

  return (
    <Box flexDirection="column" gap="md">
      {bar($, kit, studio, room, scale)}
      {!isWide && studio.all.length > 0 && strip($, kit, studio)}
      <Box
        flexDirection={isBeside ? 'row' : 'column'}
        gap="lg"
        alignItems="stretch"
      >
        {isWide && (
          <Box key="rail" flexDirection="column" width={RAIL} flexShrink={0}>
            {rail($, kit, studio, room.height)}
          </Box>
        )}
        <Box
          key="middle"
          flexDirection="column"
          gap="sm"
          flexGrow={1}
          flexShrink={1}
          minWidth={0}
        >
          {canvas($, kit, studio, room, scale)}
          {asking($, kit, studio, room.middle < 60)}
          {status($, kit, studio, isBeside)}
        </Box>
        <Box key="side" flexDirection="column" width={isBeside ? SIDE : columns} flexShrink={0}>
          {panel($, kit, studio)}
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
  const { screen, at, to, pick, none } = (data ?? {}) as Record<string, unknown>

  if (none === true) {
    await look($, { piece: null, open: null })
  } else if (pick === 'original' || pick === 'a' || pick === 'b' || pick === 'c') {
    await look($, { pick })
  } else if (typeof to === 'string' && SCREEN_NAME.test(to)) {
    await follow($, to)
  } else if (typeof screen === 'string' && SCREEN_NAME.test(screen)) {
    const { screen: before } = await viewOf($)

    await look($, {
      ...(typeof at !== 'number' || before !== screen ? { screen } : {}),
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
