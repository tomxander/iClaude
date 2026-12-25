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
import { NO_BROWSER, NO_REASON } from '../browser/capture'
import { outline } from '../browser/outline'
import type { Told } from '../browser/outline'
import { activeIn } from '../checks/active'
import { statesOf } from '../checks/design-checks'
import { SCREEN_NAME, parseBrief } from '../docs/brief'
import { readBrief, screenNames } from '../docs/files'
import { variantsOf } from '../line/design-acts'
import type { Look } from '../line/design-acts'
import type { Sums } from '../line/keep'
import { rowsOf, rowsWrapped } from './fold'
import { canOpen, isAtMachine, openFile } from './open-file'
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
  'Pictures need Chrome, Chromium or Edge, and there is none here.'
const NO_PICTURES = 'This terminal draws no pictures.'
export const WIDER = 'A wider window shows the whole screen beside the chat.'
const TOP_ALONE = 'The picture shows the top of this long screen.'

/** Taller than this a desktop draws words in the place of a PNG. */
const MOST_PNG_SIDE = 4096

/** A cell of a terminal that does not say how large its cells are. */
const CELL = { width: 8, height: 17 }

const MOST_CELLS = 255

/** Down to this much of its size a screen is shrunk to be seen whole. */
const LEAST_SCALE = 0.6

/** The lines of a screen in words that are shown where nothing scrolls it. */
const MOST_LINES = 40

/** Names in a row of their own, before it is only said which of how many. */
const MOST_NAMES = 12
const MOST_NAME_ROWS = 2

/** The screen on show, and all there is to know of it to draw it. */
export type OnShow = {
  at: number // from 0
  of: string[] // the names of all
  picks: Letter[] // the variants there are to choose from
  states: StateName[]
  look: Look
  path: string // from the project's folder
  words: Told[] // the outline
  picture: Picture | undefined // none where the terminal draws no pictures
  canOpen: boolean // whether a press can open it in the person's browser
  isActive: boolean // it holds what a browser would run, so none is to open it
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
  const listed = parseBrief(await readBrief($, home).catch(() => ''))
    .screens.map(({ name }) => name)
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

/** The screen and the variant that a view is of, with what there is of both. */
export type Chosen = Pick<OnShow, 'at' | 'of' | 'picks'> & {
  screen: string
  pick: Look['pick']
}

/**
 * What the view is of, or undefined with no screen. Past Design there are no
 * variants to look at: what was not chosen is no part of it.
 */
export async function chosenOf(
  $: EngineInterface,
  home: string,
  view: View,
  { isOpen, isRunning }: { isOpen: boolean; isRunning: boolean },
): Promise<Chosen | undefined> {
  const of = await screensInOrder($, home)
  const at = Math.max(of.indexOf(view.screen ?? ''), 0)
  const screen = of[at]

  if (screen === undefined) return undefined

  const found = isOpen ? await variantsOf($, home, screen) : []
  // Of three that are still being made there is nothing to choose from yet.
  const picks = isRunning && found.length < 3 ? [] : found

  return {
    at,
    of,
    screen,
    picks,
    pick: picks.find(each => each === view.pick) ?? 'original',
  }
}

/** All there is to draw of what is chosen. */
export async function onShow(
  $: EngineInterface,
  { home }: Place,
  chosen: Chosen,
  view: View,
  surface: RenderSurface,
  sums: Sums,
): Promise<OnShow> {
  const { at, of, screen, picks, pick } = chosen
  const folder = pick === 'original' ? 'screens' : 'variants'
  const name = pick === 'original' ? screen : `${screen}-${pick}`
  const path = `.factory/design/${folder}/${name}.html`
  // First: what is read after it is at least as new.
  const print = await shotPrint($, { home, folder, name }, sums)
  const html = await $.fs.read(`${home}/${path}`).catch(() => undefined)

  // A variant that went as this was drawn; the screen itself is there still.
  if (html === undefined && pick !== 'original') {
    return onShow(
      $,
      { home } as Place,
      {
        ...chosen,
        picks: picks.filter(each => each !== pick),
        pick: 'original',
      },
      view,
      surface,
      sums,
    )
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
    canOpen: html !== undefined && (await canOpen($, surface)),
    isActive: activeIn(html ?? '').length > 0,
  }
}

/** A small choice; the one that is on is told by its sign too. */
export function choice(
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

const TABS: readonly { tab: View['tab']; title: string }[] = [
  { tab: 'screens', title: 'Screens' },
  { tab: 'flows', title: 'Flows' },
  { tab: 'system', title: 'System' },
  { tab: 'critique', title: 'Critique' },
]

const TAB_GAP = 2

/** What switches between tabs; all of them, or those that are `others`. */
export function tabs(
  $: EngineInterface,
  kit: Kit,
  { tab }: View,
  { isOthers = false }: { isOthers?: boolean } = {},
) {
  const { Box } = kit

  return (
    <Box columnGap={TAB_GAP} flexWrap="wrap">
      {TABS.filter(each => !isOthers || each.tab !== tab).map(each =>
        choice(kit, `tab-${each.tab}`, each.title, each.tab === tab, () =>
          look($, { tab: each.tab }),
        ),
      )}
    </Box>
  )
}

/** The columns of the tabs beside a screen, which are all but its own. */
const OTHERS = TABS.slice(1).reduce(
  (sum, { title }) => sum + title.length + 2 + TAB_GAP,
  -TAB_GAP,
)

/** The columns of a small choice, and of Prev and Next. */
const columnsOf = (label: string) => label.length + 2
const STEPS = ['‹ Prev', 'Next ›']

/**
 * The terminal names a key before its button. There one typed into the change
 * field stays in it; what the other surfaces do with it nobody has seen.
 */
const KEYED = [
  { label: 'Prev', hotkey: 'p' },
  { label: 'Next', hotkey: 'n' },
] as const

/** Prev where its word has no room: the key it was learnt by still goes back. */
const KEY_ALONE = { label: '‹', hotkey: 'p' } as const

/**
 * Whether Prev fits beside the tabs in the one row of a short pane. Next goes
 * round through all of them, so it is Prev that gives way, down to its key and
 * a sign: a key that did nothing would be typed into the chat. For every screen
 * or for none, for Next to stay where it is.
 */
export const hasRoomForPrev = ({ of }: Pick<OnShow, 'of'>, columns: number) =>
  // `p Prev  n Next`, the name, and which of how many.
  'p Prev'.length +
    'n Next'.length +
    Math.max(...of.map(({ length }) => length)) +
    `${of.length} of ${of.length}`.length +
    3 * 2 +
    2 +
    OTHERS <=
  columns

/** The rows that the names of the screens take, or 0 where they do not fit. */
export function rowsOfNames({ of }: Pick<OnShow, 'of'>, columns: number) {
  const rows = rowsWrapped(
    [...STEPS.map(({ length }) => length + 1), ...of.map(columnsOf)],
    columns,
    2,
  )

  return of.length > 1 && of.length <= MOST_NAMES && rows <= MOST_NAME_ROWS
    ? rows
    : 0
}

/** Which screen this is, and the way to the others: by name if `hasNames`. */
export function screenRow(
  $: EngineInterface,
  kit: Kit,
  { at, of, look: { screen } }: OnShow,
  {
    hasNames,
    hasKeys,
    hasPrev = true,
  }: { hasNames: boolean; hasKeys: boolean; hasPrev?: boolean },
) {
  const { Box, Text, Button } = kit
  const to = (step: number) => () =>
    look($, { screen: of[(at + step + of.length) % of.length]! })
  const steps = of.length > 1 && (
    <Box columnGap={2} flexShrink={0}>
      {(hasPrev || hasKeys) && (
        <Button
          key="prev"
          plain
          {...(!hasPrev ? KEY_ALONE : hasKeys ? KEYED[0] : { label: STEPS[0] })}
          onPress={to(-1)}
        />
      )}
      {/* The keys begin here: Enter goes through the screens. */}
      <Button
        key="next"
        plain
        autoFocus
        {...(hasKeys ? KEYED[1] : { label: STEPS[1] })}
        onPress={to(1)}
      />
    </Box>
  )

  if (hasNames) {
    return (
      <Box columnGap={2} flexWrap="wrap">
        {steps}
        {of.map(each =>
          choice(kit, `screen-${each}`, each, each === screen, () =>
            look($, { screen: each }),
          ),
        )}
      </Box>
    )
  }

  return (
    <Box columnGap={2} flexShrink={1}>
      {steps}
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

/** The rows that the width and the states take. */
export const rowsOfChoices = (
  { states }: OnShow,
  isShort: boolean,
  columns: number,
) => {
  const gap = isShort ? 1 : 2
  const widths = (labels: string[]) =>
    labels.reduce((sum, label) => sum + columnsOf(label) + gap, -gap)
  const all = states.length > 1 ? states.map(each => STATE_TITLES[each]) : []

  return rowsWrapped(
    [widths(['Phone', 'Desktop']), ...(all.length > 0 ? [widths(all)] : [])],
    columns,
    gap * 2,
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
            choice(
              kit,
              `state-${each}`,
              STATE_TITLES[each],
              each === state,
              () => look($, { state: each }),
            ),
          )}
        </Box>
      )}
    </Box>
  )
}

/** The label of the button that chooses what is looked at. */
export const useLabel = (pick: Look['pick']) =>
  pick === 'original' ? 'Keep the original' : `Use ${PICK_TITLES[pick]}`

/** The screen as it is, and its variants, one of which is looked at. */
export function picksRow(
  $: EngineInterface,
  kit: Kit,
  { picks, look: { pick } }: OnShow,
  gap: number,
) {
  const { Box, Text } = kit

  return (
    <Box columnGap={gap} flexWrap="wrap" alignItems="center">
      <Text>Variants:</Text>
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
    const { sysname } = await $.session.machine()

    return (
      /^(Darwin|Windows)/.test(sysname) && (await isAtMachine($, 'desktop'))
    )
  } catch {
    return false
  }
}

export type Room = { columns: number; rows: number }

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

/**
 * Whether a picture that is there can't be seen whole at a size to read it by
 * in so much room.
 */
export async function isCutIn(
  $: EngineInterface,
  { picture }: OnShow,
  room: Room,
): Promise<boolean> {
  const size = sizeOf(picture?.capture?.png)

  if (!size) return false

  const { value: cell } = await $.state.get({
    plugin: 'engine',
    key: 'cellPixels',
  })

  return cellsFor(size, room, cell).rows > room.rows
}

/** The outline as one text, for what stands in a picture's place. */
const asText = (words: Told[]) => words.map(({ text }) => text).join('\n')

/**
 * The last line that stands whole in the rows there are, where more follow it
 * out of sight: nothing else in few rows says that there is more to scroll to.
 */
function lastInSight(words: Told[], { columns, rows }: Room): number | undefined {
  const rowsFor = ({ text }: Told) => rowsOf(text, Math.max(columns - 2, 1))
  let used = 0

  for (const [at, line] of words.entries()) {
    const next = words[at + 1]

    used += rowsFor(line)
    if (next === undefined) return undefined
    if (used + rowsFor(next) > rows) return at
  }

  return undefined
}

/**
 * The screen in words, to be read and not only glanced at. Its buttons stand
 * behind a rule, for no one to take them for the pane's own.
 */
function inWords(
  { Box, Text }: Kit,
  { words }: OnShow,
  most = Infinity,
  fold?: Room,
) {
  const more = words.length - most
  const last = fold ? lastInSight(words, fold) : undefined

  return (
    <Box flexDirection="column">
      {words.length === 0 && <Text dimColor>This state is empty.</Text>}
      {(more > 1 ? words.slice(0, most) : words).map(({ is, text }, at) => (
        <Box columnGap={1}>
          <Box flexShrink={0}>
            <Text dimColor>│</Text>
          </Box>
          <Box flexShrink={1} flexGrow={1}>
            <Text
              weight={is === 'heading' ? 'bold' : 'regular'}
              {...(is === 'control' && { dimColor: true })}
            >
              {text}
            </Text>
          </Box>
          {at === last && (
            <Box flexShrink={0}>
              <Text dimColor>{`↓ ${words.length - at - 1} more`}</Text>
            </Box>
          )}
        </Box>
      ))}
      {more > 1 && <Text dimColor>{`and ${more} more lines`}</Text>}
    </Box>
  )
}

const ALL_STATES = 'The page shows all states, one below the other.'

/** Said in place of the way to a page that would run code in their browser. */
const HOLDS_CODE =
  'This page holds something the factory does not allow in a mockup, so it is not opened there. Ask Claude to take it out.'

/** The way to the screen in the person's own browser: a press, or its path. */
function elsewhere(
  $: EngineInterface,
  { Box, Text, Button }: Kit,
  { path, states, canOpen: isOpenable, isActive }: OnShow,
  home: string,
  isShort: boolean,
) {
  if (isActive) return <Text color="warning">{HOLDS_CODE}</Text>

  const way = (
    <Box columnGap={2} flexWrap="wrap">
      {isOpenable ? (
        <Button
          key="open"
          label="Open in the browser"
          onPress={() => openFile($, home, path.slice('.factory/'.length))}
        />
      ) : (
        <Text dimColor>In a browser:</Text>
      )}
      <Box flexShrink={1}>
        <Text dimColor wrap="middle">
          {path}
        </Text>
      </Box>
    </Box>
  )

  return isOpenable && !isShort && states.length > 1 ? (
    <Box flexDirection="column">
      {way}
      <Text dimColor>{ALL_STATES}</Text>
    </Box>
  ) : (
    way
  )
}

/** Why there is no picture, and what can be done about it. */
function failure(
  $: EngineInterface,
  { Box, Text, Button }: Kit,
  { look: { screen }, picture }: OnShow,
  getBrowser: () => Promise<unknown>,
) {
  const why = picture?.failure?.failed

  return (
    <Box flexDirection="column">
      <Text>
        {why === NO_BROWSER
          ? NO_BROWSER_HERE
          : why === NO_REASON
            ? `The picture of ${screen} did not come out.`
            : `No picture of ${screen}: ${why}.`}
      </Text>
      <Box columnGap={2} flexWrap="wrap">
        {why === NO_BROWSER && (
          <Button
            key="browser"
            label="Have Claude get a browser"
            onPress={getBrowser}
          />
        )}
        <Button key="try-again" label="Try again" onPress={() => tryAgain($)} />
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
  const { Box, Text, Button, Image, Svg } = kit
  const { capture } = shown.picture!
  const alt = asText(shown.words) || shown.look.screen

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
            choice(
              kit,
              `section-${at + 1}`,
              `Part ${at + 1}`,
              at === section,
              () => look($, { section: at }),
            ),
          )}
        </Box>
      )}
      {/* An edge, for a screen of the pane's own colour to end somewhere. */}
      <Box alignSelf="flex-start" borderStyle="single" borderDimColor>
        <Svg source={svg} alt={alt} />
      </Box>
      {section < sections - 1 && (
        <Box>
          <Button
            key="next-part"
            label="Next part"
            onPress={() => look($, { section: section + 1 })}
          />
        </Box>
      )}
      <Text dimColor>{simplified(drawing)}</Text>
    </Box>
  )
}

/** What the screen is shown with. */
export type Showing = {
  home: string
  surface: RenderSurface
  view: View
  room: Room
  isShort: boolean
  getBrowser: () => Promise<unknown>
}

/** All that is seen of the screen: a picture, or its words and why. */
export async function screenView(
  $: EngineInterface,
  kit: PictureKit,
  shown: OnShow,
  { home, surface, view, room, isShort, getBrowser }: Showing,
): Promise<RenderElement> {
  const { Box, Text, Progress } = kit
  const {
    picture,
    look: { screen },
  } = shown
  // The terminal scrolls it; elsewhere it would push all else down.
  const most = surface === 'terminal' ? undefined : MOST_LINES

  if (!picture) {
    return (
      <Box flexDirection="column" rowGap={isShort ? 0 : 1}>
        {inWords(kit, shown, most, isShort && surface === 'terminal' ? room : undefined)}
        <Box flexDirection="column">
          {!isShort && <Text dimColor>{NO_PICTURES}</Text>}
          {elsewhere($, kit, shown, home, isShort)}
        </Box>
      </Box>
    )
  }

  const image = await drawn($, kit, surface, shown, view, room)

  return (
    <Box flexDirection="column" rowGap={isShort ? 0 : 1}>
      {picture.isComing && (
        <Progress
          label={
            picture.isOld
              ? `Drawing ${screen} again. This is from before the last change…`
              : `Drawing ${screen}…`
          }
        />
      )}
      {picture.failure && failure($, kit, shown, getBrowser)}
      {image ??
        (picture.failure || surface === 'terminal'
          ? inWords(kit, shown, most)
          : null)}
      {picture.failure && elsewhere($, kit, shown, home, isShort)}
    </Box>
  )
}
