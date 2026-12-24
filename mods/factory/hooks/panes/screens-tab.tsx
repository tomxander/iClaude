/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type {
  ElementTable,
  EngineInterface,
  RenderElement,
  RenderSurface,
} from 'claude-code'

import type { Letter, Place, StateName, View } from '../../types'
import { NO_BROWSER } from '../browser/capture'
import { outline } from '../browser/outline'
import { statesOf } from '../checks/design-checks'
import { SCREEN_NAME, parseBrief } from '../docs/brief'
import { readBrief, screenNames } from '../docs/files'
import { variantsOf } from '../line/design-acts'
import type { Look } from '../line/design-acts'
import { drawingOf, pictureOf, shotPrint, sizeOf, tryAgain } from './pictures'
import type { Drawing, Picture } from './pictures'
import type { Kit } from './parts'
import { PICK_TITLES, STATE_TITLES, look } from './view'

/** What not every surface has, and the terminal has no `Svg`. */
export type PictureKit = Kit &
  Partial<Pick<ElementTable<'desktop'>, 'Image' | 'Svg' | 'Input'>>

/** What a drawing is not, beside the picture of a browser. */
const simplified = ({ leftOut, isRough }: Drawing) =>
  `Simplified drawing: ${leftOut ? 'shadows, photos and the smallest details' : 'shadows and photos'} are left out${isRough ? ', and a tilted shape is not quite right' : ''}.`
const NO_BROWSER_HERE =
  'Install Chrome, or ask Claude to download Chromium, to see pictures.'
const TOP_ALONE = 'The picture shows the top of this long screen.'

/** Taller than this a desktop draws words in the place of a PNG. */
const MOST_PNG_SIDE = 4096

/** A cell of a terminal that does not say how large its cells are. */
const CELL = { width: 8, height: 17 }

const MOST_CELLS = 255

/** Down to this much of its size a screen is shrunk to be seen whole. */
const LEAST_SCALE = 0.6

/** The screen on show, and all there is to know of it to draw it. */
export type OnShow = {
  at: number // from 0
  of: string[] // the names of all
  picks: Letter[] // the variants there are to choose from
  states: StateName[]
  look: Look
  path: string // from the project's folder
  words: string[] // the outline
  picture: Picture | undefined // none where the terminal draws no pictures
}

/** The screens there are, those of the brief first and in its order. */
export async function screensInOrder(
  $: EngineInterface,
  home: string,
): Promise<string[]> {
  // Another name is no path to be followed; the check tells Claude of it.
  const names = (await screenNames($, home)).filter(name =>
    SCREEN_NAME.test(name),
  )
  const listed = parseBrief(await readBrief($, home).catch(() => '')).screens
    .map(({ name }) => name)
    .filter(name => names.includes(name))

  return [...new Set([...listed, ...names])]
}

/** Whether this terminal is known to draw no pictures, whatever it is sent. */
async function isWithoutPictures(
  $: EngineInterface,
  surface: RenderSurface,
): Promise<boolean> {
  if (surface !== 'terminal') return false

  const program = (await $.env.get('TERM_PROGRAM')) ?? ''
  const term = (await $.env.get('TERM')) ?? ''

  return (
    (await $.env.get('TMUX')) !== undefined ||
    /^(Apple_Terminal|vscode|tmux)$/.test(program) ||
    /^(screen|tmux|linux|dumb)/.test(term)
  )
}

/** What the view shows of the design as it is, or undefined with no screen. */
export async function onShow(
  $: EngineInterface,
  place: Place,
  view: View,
  surface: RenderSurface,
  isRunning: boolean,
): Promise<OnShow | undefined> {
  const { home } = place
  const of = await screensInOrder($, home)
  const at = Math.max(of.indexOf(view.screen ?? ''), 0)
  const screen = of[at]

  if (screen === undefined) return undefined

  const found = await variantsOf($, home, screen)
  // Of three that are still being made there is nothing to choose from yet.
  const picks = isRunning && found.length < 3 ? [] : found
  const pick = picks.find(each => each === view.pick) ?? 'original'
  const folder = pick === 'original' ? 'screens' : 'variants'
  const name = pick === 'original' ? screen : `${screen}-${pick}`
  const path = `.factory/design/${folder}/${name}.html`
  // First: what is read after it is at least as new.
  const print = await shotPrint($, { home, folder, name })
  const html = await $.fs.read(`${home}/${path}`).catch(() => undefined)

  // A variant that went as this was drawn; the screen itself is there still.
  if (html === undefined && pick !== 'original') {
    return onShow($, place, { ...view, pick: 'original' }, surface, isRunning)
  }

  const states = statesOf(html ?? '')
  const state = states.includes(view.state)
    ? view.state
    : (states[0] ?? 'default')
  const { width } = view

  return {
    at,
    of,
    picks,
    states,
    look: { screen, pick, state, width },
    path,
    words: outline(html ?? '', state),
    picture:
      print === undefined || (await isWithoutPictures($, surface))
        ? undefined
        : pictureOf($, { home, folder, name, width, state }, print),
  }
}

/** A small choice; the one that is on is told by its sign too. */
function choice(
  { Button }: Kit,
  key: string,
  label: string,
  isOn: boolean,
  onPress: () => Promise<unknown>,
) {
  return (
    <Button
      key={key}
      plain
      dimColor={!isOn}
      label={`${isOn ? '●' : '○'} ${label}`}
      onPress={onPress}
    />
  )
}

/** The two that switch between tabs. */
export function tabs($: EngineInterface, kit: Kit, { tab }: View) {
  const { Box } = kit

  return (
    <Box columnGap={2} flexWrap="wrap">
      {choice(kit, 'tab-screens', 'Screens', tab === 'screens', () =>
        look($, { tab: 'screens' }),
      )}
      {choice(kit, 'tab-flows', 'Flows', tab === 'flows', () =>
        look($, { tab: 'flows' }),
      )}
      {/* Task 9: System goes here, and Critique after it. */}
    </Box>
  )
}

/** Which screen this is, of how many, and the way to the others. */
export function screenRow(
  $: EngineInterface,
  { Box, Text, Button }: Kit,
  { at, of, look: { screen } }: OnShow,
) {
  const to = (step: number) => () =>
    look($, { screen: of[(at + step + of.length) % of.length]! })

  return (
    <Box columnGap={2} flexShrink={1}>
      {of.length > 1 && (
        <Box columnGap={2} flexShrink={0}>
          <Button key="prev" plain label="‹ Prev" onPress={to(-1)} />
          <Button key="next" plain label="Next ›" onPress={to(1)} />
        </Box>
      )}
      <Box flexShrink={1}>
        <Text weight="bold" wrap="end">
          {screen}
        </Text>
      </Box>
      <Box flexShrink={0}>
        <Text dimColor>{`${at + 1} of ${of.length}`}</Text>
      </Box>
    </Box>
  )
}

/** The width and the state it is looked at in. */
export function choices(
  $: EngineInterface,
  kit: Kit,
  { states, look: { width, state } }: OnShow,
  isShort: boolean,
) {
  const { Box } = kit
  // All of them on one row of the narrowest pane that stands over the prompt.
  const gap = isShort ? 1 : 2

  return (
    <Box columnGap={gap * 2} flexWrap="wrap">
      <Box columnGap={gap} flexShrink={0}>
        {choice(kit, 'width-390', 'Phone', width === 390, () =>
          look($, { width: 390 }),
        )}
        {choice(kit, 'width-1440', 'Desktop', width === 1440, () =>
          look($, { width: 1440 }),
        )}
      </Box>
      {/* One state is no choice. */}
      {states.length > 1 && (
        <Box columnGap={gap} flexWrap="wrap">
          {states.map(each =>
            choice(kit, `state-${each}`, STATE_TITLES[each], each === state, () =>
              look($, { state: each }),
            ),
          )}
        </Box>
      )}
    </Box>
  )
}

/** The screen as it is, and its variants, one of which is looked at. */
export function picksRow($: EngineInterface, kit: Kit, { picks, look: { pick } }: OnShow) {
  const { Box } = kit

  return (
    <Box columnGap={2} flexWrap="wrap">
      {(['original', ...picks] as const).map(each =>
        choice(kit, `look-${each}`, PICK_TITLES[each], each === pick, () =>
          look($, { pick: each }),
        ),
      )}
    </Box>
  )
}

/**
 * Whether a desktop that draws this is the machine the screens are on, which
 * alone gets to see a PNG. The app runs on a person's own computer, and a
 * terminal among the surfaces means that this one looks on from elsewhere.
 * Whatever does not settle it reads as no.
 */
async function isSameMachine($: EngineInterface): Promise<boolean> {
  try {
    const surfaces = await $.session.surfaces()
    const { sysname } = await $.session.machine()
    const { isHosted, isWorkspaceRemote } = await $.session.info()

    return (
      !isHosted &&
      !isWorkspaceRemote &&
      surfaces.length === 1 &&
      surfaces[0] === 'desktop' &&
      /^(Darwin|Windows)/.test(sysname)
    )
  } catch {
    return false
  }
}

type Room = { columns: number; rows: number }

/** The cells a picture takes: seen whole where that leaves it readable. */
export function cellsFor(
  size: { width: number; height: number },
  { columns, rows }: Room,
  cell = CELL,
): Room {
  const widest = Math.min(columns * cell.width, MOST_CELLS * cell.width)
  const natural = Math.min(1, widest / size.width)
  const whole = (rows * cell.height) / size.height
  const tallest = (MOST_CELLS * cell.height) / size.height
  const scale = Math.min(
    natural,
    tallest,
    whole >= natural * LEAST_SCALE ? whole : natural,
  )

  return {
    columns: Math.max(1, Math.round((size.width * scale) / cell.width)),
    rows: Math.max(1, Math.round((size.height * scale) / cell.height)),
  }
}

/** The screen in words, to be read and not only glanced at. */
function inWords({ Box, Text }: Kit, { words }: OnShow) {
  return (
    <Box flexDirection="column">
      {words.length === 0 && <Text dimColor>This state is empty.</Text>}
      {words.map(line => (
        <Text weight={line.startsWith('#') ? 'bold' : 'regular'}>{line}</Text>
      ))}
    </Box>
  )
}

/** Why there is no picture, with a way to try again. */
function failure(
  $: EngineInterface,
  { Box, Text, Button }: Kit,
  { look: { screen }, picture }: OnShow,
) {
  const why = picture?.failure?.failed

  return (
    <Box flexDirection="column">
      <Text>
        {why === NO_BROWSER
          ? NO_BROWSER_HERE
          : `No picture of ${screen}: ${why}.`}
      </Text>
      <Box>
        <Button
          key="try-again"
          label="Try again"
          onPress={() => tryAgain($)}
        />
      </Box>
    </Box>
  )
}

/** The picture itself, as this surface can draw it, and what it leaves out. */
async function drawn(
  $: EngineInterface,
  kit: PictureKit,
  surface: RenderSurface,
  shown: OnShow,
  view: View,
  room: Room,
) {
  const { Box, Text, Image, Svg } = kit
  const { capture } = shown.picture!
  const alt = shown.words.join('\n') || shown.look.screen

  if (!capture) return null

  const size = sizeOf(capture.png)
  const isWhole = size !== undefined && size.height >= capture.h
  const isPng =
    size !== undefined &&
    Image !== undefined &&
    (surface === 'terminal' ||
      (surface === 'desktop' &&
        isWhole &&
        size.height <= MOST_PNG_SIDE &&
        (await isSameMachine($))))

  if (isPng) {
    const { value: cell } = await $.state.get({
      plugin: 'engine',
      key: 'cellPixels',
    })

    return (
      <Box flexDirection="column">
        <Box
          alignSelf="flex-start"
          {...(surface !== 'terminal' && {
            borderStyle: 'single',
            borderDimColor: true,
          })}
        >
          <Image
            source={{ png: capture.png! }}
            alt={alt}
            {...cellsFor(size, room, cell)}
          />
        </Box>
        {!isWhole && <Text dimColor>{TOP_ALONE}</Text>}
      </Box>
    )
  }
  if (Svg === undefined) return inWords(kit, shown)

  const drawing = drawingOf(capture, view.section)
  const { svg, sections } = drawing
  const section = Math.min(view.section, sections - 1)

  return (
    <Box flexDirection="column" rowGap={1}>
      {sections > 1 && (
        <Box columnGap={2} flexWrap="wrap">
          {Array.from({ length: sections }, (_, at) =>
            choice(kit, `section-${at + 1}`, `Part ${at + 1}`, at === section, () =>
              look($, { section: at }),
            ),
          )}
        </Box>
      )}
      {/* An edge, for a screen of the pane's own colour to end somewhere. */}
      <Box alignSelf="flex-start" borderStyle="single" borderDimColor>
        <Svg source={svg} alt={alt} />
      </Box>
      <Text dimColor>{simplified(drawing)}</Text>
    </Box>
  )
}

/** All that is seen of the screen: a picture, or its words and why. */
export async function screenView(
  $: EngineInterface,
  kit: PictureKit,
  surface: RenderSurface,
  shown: OnShow,
  view: View,
  room: Room,
): Promise<RenderElement> {
  const { Box, Text, Progress } = kit
  const { picture, look: { screen }, path } = shown

  if (!picture) {
    return (
      <Box flexDirection="column" rowGap={room.rows > 10 ? 1 : 0}>
        {inWords(kit, shown)}
        <Box flexDirection="column">
          {room.rows > 10 && (
            <Text dimColor>
              This terminal draws no pictures. To see one, open this in a
              browser:
            </Text>
          )}
          <Text dimColor wrap="middle">
            {path}
          </Text>
        </Box>
      </Box>
    )
  }

  const image = await drawn($, kit, surface, shown, view, room)

  return (
    <Box flexDirection="column" rowGap={1}>
      {picture.isComing && (
        <Progress
          label={
            picture.isOld
              ? `Drawing ${screen} again. This is from before the last change…`
              : `Drawing ${screen}…`
          }
        />
      )}
      {picture.failure && failure($, kit, shown)}
      {picture.failure && picture.isOld && (
        <Text dimColor>This picture is from before the last change.</Text>
      )}
      {image ??
        (picture.failure || surface === 'terminal' ? inWords(kit, shown) : null)}
    </Box>
  )
}
