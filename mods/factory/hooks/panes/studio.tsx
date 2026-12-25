/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { EngineInterface, RenderElement, RenderInput } from 'claude-code'

import type { Finding, TokenEdit, View } from '../../types'
import { inOneLine } from '../docs/tokens'
import type { Token } from '../docs/tokens'
import { oneLine } from '../guide/unseen'
import { isOnItsWay, withoutLine } from '../line/act'
import type { Seen } from '../line/act'
import { earlierOf, editsOf } from '../line/edit-token'
import { critiqueOf } from '../line/critique'
import { ONCE_DONE, keepWords, pickPrint, wordsFor } from '../line/design-acts'
import type { Look } from '../line/design-acts'
import { isWaiting } from '../line/going'
import { fingerprint, readLine } from '../line/keep'
import type { Sums } from '../line/keep'
import { STATIONS, TITLES, isApprovable } from '../line/moves'
import { placeOf } from '../line/place'
import { IGNORED } from '../checks/token-ask'
import { inWords } from '../canvas/names'
import { canvasStudio } from '../canvas/studio'
import { answerIn, contentOf } from './content'
import type { Content, Shown } from './content'
import { critiqueTab, isStale } from './critique-tab'
import { flowsTab } from './flows-tab'
import { rowsOf, rowsWrapped } from './fold'
import {
  BUTTON_FRAME,
  BUTTON_GAP,
  buttons,
  heading,
  item,
  working,
} from './parts'
import { isWorking, press } from './press'
import {
  WIDER,
  choices,
  chosenOf,
  hasRoomForPrev,
  isCutIn,
  onShow,
  picksRow,
  rowsOfChoices,
  rowsOfNames,
  screenRow,
  screenView,
  tabs,
  useLabel,
} from './screens-tab'
import type { OnShow, PictureKit } from './screens-tab'
import { shownOf } from './shown'
import {
  FEWEST,
  countIn,
  partsRow,
  readSystem,
  rowsOfParts,
  systemTab,
} from './system-tab'
import { showPane } from './toggle'
import { viewOf } from './view'

type PaneInput = Extract<RenderInput, { component: 'Pane' }>

export const OPENS_AT_DESIGN =
  'The studio opens at Design, once the brief is approved.'

const NO_SCREENS =
  'No screens yet. Claude makes them, and each is here as soon as it is made.'

/** With fewer rows they stand close, and what can be left out is. */
const SHORT = 16

/** How to ask for a change with no field for it, the longer where it fits. */
const ASK_CLAUDE = ['To change it, tell Claude.', 'Changes? Tell Claude.']

/** The rows a screen has at the least, whatever else there is to say. */
const LEAST_SCREEN = 2

/** The rows it has at the least where there is room beside the chat. */
const ROOMY_SCREEN = 8

/** Said beside where the button would be: in a short pane there is one row. */
const CHOOSE_FIRST = 'Choose one, then you can approve.'

const MORE_BELOW = '↓ More below'

const TO_LINE = 'Factory line'

/** Something of the pane with the rows it takes there. */
type Part = { rows: number; drawn: RenderElement }

const rowsIn = (parts: Part[]) => parts.reduce((sum, { rows }) => sum + rows, 0)

/** Where the line is, in words that say what there is to do. */
const nameOf = ({ kept: { line } }: Shown, { state }: Content) =>
  `${line.name} · ${TITLES[line.station]} ${STATIONS.indexOf(line.station) + 1}/${STATIONS.length} · ${state}`

function toLine($: EngineInterface, { Box, Button }: PictureKit) {
  return (
    <Box flexShrink={0}>
      <Button
        key="line"
        plain
        dimColor
        label={TO_LINE}
        onPress={() => showPane($, 'factory')}
      />
    </Box>
  )
}

/** A `Part` that is a text, and that text. */
type Told = Part & { text: string }

/** What the line pane says too, but for where to look. */
function toldOf(
  kit: PictureKit,
  shown: Shown,
  content: Content,
  columns: number,
): { head: Told[]; body: Told[] } {
  const {
    kept: { line },
  } = shown
  const items = content.body.flat()
  const rowsOfItem = (text: string, isMarked?: boolean) =>
    rowsOf(text, isMarked ? columns - 2 : columns)
  // The header says that it waits for them, and an old approval is explained
  // right below; past Design an answer says it all.
  const isQuiet =
    !content.isTrouble &&
    (isApprovable(line.station)
      ? content.state === 'ready for you' ||
        content.state === 'needs your approval again'
      : shown.pressed?.answer !== undefined)
  const isChoice = content.why !== undefined && !content.isTrouble

  return {
    head:
      isQuiet || isChoice
        ? []
        : [
            {
              text: content.heading,
              rows: rowsOfItem(content.heading, content.isTrouble),
              drawn: heading(kit, content.heading, content.isTrouble),
            },
          ],
    body: items.map(each => ({
      text: each.text,
      rows: rowsOfItem(each.text, each.isWarning),
      drawn: item(kit, each),
    })),
  }
}

/** Keeps the words first, for them to be there still if this comes to nothing. */
async function ask(
  $: EngineInterface,
  seen: Seen,
  look: Look,
  text: string,
): Promise<void> {
  if (text.trim() === '') return

  await keepWords($, look, text)
  await press($, seen.station, { do: 'change', seen, look, text })
}

/** What the person can do with the screen on show, right below it. */
function field(
  $: EngineInterface,
  { Input }: PictureKit,
  seen: Seen,
  look: Look,
  words: string | undefined,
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

/** The variants to look through, and the choice of one where there is one. */
function picking(
  $: EngineInterface,
  kit: PictureKit,
  seen: Seen,
  onShown: OnShow,
  print: string | undefined,
  { isShort, columns }: { isShort: boolean; columns: number },
): Part {
  const { Box, Text, Button } = kit
  const { look, picks } = onShown
  const label = useLabel(look.pick)
  // Close together, all of it stands in one row above the prompt.
  const gap = isShort ? 1 : 2
  const all =
    'Variants:● Original'.length + gap + picks.length * ('○ A'.length + gap)

  return {
    rows: rowsWrapped(
      [
        all,
        print === undefined ? ONCE_DONE.length : label.length + BUTTON_FRAME,
      ],
      columns,
      gap + 1,
    ),
    drawn: (
      <Box columnGap={gap + 1} flexWrap="wrap" alignItems="center">
        {picksRow($, kit, onShown, gap)}
        {print === undefined ? (
          <Text dimColor>{ONCE_DONE}</Text>
        ) : (
          <Button
            key="use"
            label={label}
            onPress={() =>
              press($, seen.station, { do: 'use', seen, look, print })
            }
          />
        )}
      </Box>
    ),
  }
}

/** A glance: a press may not reach what is drawn as a widget. */
function widget(kit: PictureKit, shown: Shown): RenderElement {
  const { Box, Text } = kit
  const content = contentOf(shown, true, { hasField: false })

  return (
    <Box flexDirection="column">
      <Text dimColor wrap="end">
        {nameOf(shown, content)}
      </Text>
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
  content: Content,
  view: View,
  onShown: OnShow | undefined,
  {
    isShort,
    isTerminal,
    columns,
  }: { isShort: boolean; isTerminal: boolean; columns: number },
): Part[] {
  const { Box, Text } = kit

  if (isShort) {
    return [
      {
        rows: 1,
        // To the right on every tab, for each to stay where it is.
        drawn: (
          <Box
            justifyContent={onShown ? 'space-between' : 'flex-end'}
            columnGap={2}
          >
            {onShown &&
              screenRow($, kit, onShown, {
                hasNames: false,
                hasKeys: true,
                hasPrev: hasRoomForPrev(onShown, columns),
              })}
            <Box flexShrink={0}>
              {tabs($, kit, view, { isOthers: onShown !== undefined })}
            </Box>
          </Box>
        ),
      },
    ]
  }

  const rowsNamed = onShown ? rowsOfNames(onShown, columns) : 0

  return [
    {
      rows: 1,
      drawn: (
        <Text dimColor wrap="end">
          {nameOf(shown, content)}
        </Text>
      ),
    },
    // And a row of air under the tabs.
    {
      rows: onShown ? 2 : 1,
      drawn: <Box marginBottom={onShown ? 1 : 0}>{tabs($, kit, view)}</Box>,
    },
    ...(onShown
      ? [
          {
            rows: Math.max(1, rowsNamed),
            drawn: screenRow($, kit, onShown, {
              hasNames: rowsNamed > 0,
              hasKeys: isTerminal,
            }),
          },
        ]
      : []),
  ]
}

/** What there is to offer beside the buttons of the line. */
type Offers = {
  look: Look | undefined // of the screen to have variants of
  missing: string[]
  critique: string | undefined // how the button is called
  mend: { problems: string[]; isAtWork: boolean } | undefined
  back: TokenEdit | undefined // the change to be taken back
  says: Says // of that change, on its button
}

/** Its token and what that goes back to, its token alone, or neither. */
type Says = 'all' | 'name' | 'nothing'

const shortName = (name: string) => name.replace(/^--(color-)?/, '')

/** Buttons that only the studio has, beside those of the line. */
function more(
  $: EngineInterface,
  { Button }: PictureKit,
  seen: Seen,
  { look, missing, critique, mend, back, says }: Offers,
) {
  const variants = 'Try 3 variants'
  const add = 'Have Claude add what is missing'
  const mended = 'Have Claude fix this'
  const earlier = !back
    ? ''
    : [
        'Put back',
        ...(says === 'nothing' ? [] : [oneLine(shortName(back.name), 14)]),
        ...(says === 'all' ? [oneLine(inOneLine(back.from), 12)] : []),
      ].join(' ')

  return {
    widths: [
      ...(back ? [earlier] : []),
      ...(look ? [variants] : []),
      ...(missing.length > 0 ? [add] : []),
      ...(critique ? [critique] : []),
      ...(mend ? [mended] : []),
    ].map(({ length }) => length + BUTTON_FRAME),
    drawn: [
      back && (
        <Button
          key="putback"
          label={earlier}
          onPress={() =>
            press($, seen.station, {
              do: 'token',
              seen,
              name: back.name,
              from: back.to,
              to: back.from,
              isBack: true,
            })
          }
        />
      ),
      look && (
        <Button
          key="variants"
          label={variants}
          onPress={() => press($, seen.station, { do: 'variants', seen, look })}
        />
      ),
      missing.length > 0 && (
        <Button
          key="missing"
          label={add}
          onPress={() =>
            press($, seen.station, { do: 'missing', seen, missing })
          }
        />
      ),
      critique !== undefined && (
        <Button
          key="critique"
          label={critique}
          onPress={() => press($, seen.station, { do: 'critique', seen })}
        />
      ),
      mend && (
        <Button
          key="mend"
          label={mended}
          onPress={() => press($, seen.station, { do: 'fix', seen, ...mend })}
        />
      ),
    ],
  }
}

/** The tokens, on another tab, where a change of one may be what is wrong. */
async function tokensOf($: EngineInterface, home: string, { pressed }: Shown) {
  return pressed?.answer?.is === 'unfit'
    ? (await readSystem($, home)).tokens
    : undefined
}

/**
 * The design studio: the app's screens as pictures and the jobs they serve,
 * with what the person can ask for and their approval. It reads the files as
 * it is drawn, so it is drawn again after whatever may have changed them; the
 * pictures come beside it, for they take seconds.
 *
 * The screen has the room that the rest leaves. In few rows the rest gives
 * way: the change field first, the words for it being typed in the chat too.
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
  // Drawn again as the words are sent.
  await $.state.get({ plugin: 'factory', key: 'words' })

  const view = await viewOf($)
  const place = await placeOf($)
  const { home } = place
  const kept = await readLine($, place)

  if (kept.kind !== 'line') return <Text>{withoutLine(kept)}</Text>
  if (kept.line.station === 'brief') {
    return (
      <Box flexDirection="column">
        <Text>{OPENS_AT_DESIGN}</Text>
        {toLine($, kit)}
      </Box>
    )
  }

  if (
    surface === 'desktop' &&
    placement !== 'widget' &&
    'Client' in kit &&
    kit.Svg &&
    kit.Input
  ) {
    return canvasStudio($, e, home, kept, view)
  }

  const said = await shownOf($, place, kept)

  if (placement === 'widget') return widget(kit, said)

  const { line } = kept
  const rows = scroll.bodyRows
  const isTerminal = surface === 'terminal'
  const isShort = isTerminal && rows < SHORT
  const isOpen = isApprovable(line.station)
  const isReady = line.status.design === 'ready'
  // Each file is read once for all that is drawn from it now.
  const sums: Sums = new Map()
  // First: what is shown was read with it or after, and is at least as new.
  const now = isOpen ? await fingerprint($, home, 'design', sums) : undefined
  const chosen = await chosenOf($, home, view, {
    isOpen,
    isRunning: said.isRunning,
  })
  const onShown =
    view.tab === 'screens' && chosen
      ? await onShow($, place, chosen, view, surface, sums)
      : undefined
  const flows =
    view.tab === 'flows'
      ? await flowsTab($, kit, home, { isShort, columns })
      : undefined
  const system =
    view.tab === 'system' ? await readSystem($, home) : undefined
  const critique =
    view.tab === 'critique'
      ? await critiqueOf($, home)
      : undefined
  const picture = onShown?.picture
  const isOld = picture?.isOld === true
  // Another tab shows no picture, and the choice there is as it was left.
  const pick = onShown?.look.pick ?? chosen?.pick ?? 'original'
  const shown: Shown = {
    ...said,
    ...(now !== undefined && { print: isOld ? '' : now }),
    ...(chosen && pick !== 'original' && { picked: chosen.screen }),
    // In few rows the variants' row says it, as `Keep the original`; what an
    // approval took is told after it. So nothing jumps from one to the other.
    ...(isShort && onShown && onShown.picks.length > 0 && { undecided: [] }),
    // Nor this: why there is none is told in its place.
    ...(!isShort &&
      onShown &&
      picture?.failure && { unseen: onShown.look.screen }),
  }
  const seen: Seen = {
    station: line.station,
    systemVersion: line.systemVersion,
  }
  // One thing at a time: what was asked last may still be on its way.
  const isFree =
    !isWorking(shown.pressed) &&
    !isOnItsWay(shown.going) &&
    !isWaiting(shown.going)
  const mayAsk = isOpen && isFree
  // Claude has the design, so nothing is chosen under its hands.
  const isClaudes =
    isOnItsWay(shown.going) ||
    isWaiting(shown.going) ||
    (!isReady && shown.isRunning && !shown.isOwnTry)
  const isBusy = isWorking(shown.pressed) || isClaudes
  const hadTokens = system?.tokens ?? (await tokensOf($, home, shown))
  const back =
    isOpen && !isBusy && hadTokens
      ? earlierOf(await editsOf($), hadTokens)
      : undefined
  // What is said of the last press, where that is still so.
  const answered = answerIn(shown)
  const systemIn = (rows: number) =>
    system &&
    systemTab(
      $,
      kit,
      system,
      view,
      {
        isOpen,
        isTerminal,
        isShort,
        columns,
        rows,
        isChecking: isWorking(shown.pressed),
        // One that ended in a warning was not called checked, nor is it here.
        isChecked:
          (answered?.is === 'done' && !answered.isWarning) ||
          (answered?.is === 'unfit' && !answered.first?.includes(IGNORED)),
      },
      // While a value is checked too: one typed then waits in its field.
      isOpen && !isClaudes
        ? (token: Token, to: string) =>
            press($, seen.station, {
              do: 'token',
              seen,
              name: token.name,
              from: token.value,
              to,
            })
        : undefined,
    )
  const other =
    view.tab === 'critique'
      ? critiqueTab(
          $,
          kit,
          critique,
          {
            screens: chosen?.of ?? [],
            isStale: await isStale(
              $,
              home,
              critique,
              line.systemVersion,
              sums,
            ),
            judging: shown.judging,
            isRunning: shown.isRunning,
            isOpen,
            isTerminal,
            isShort,
            columns,
            rows,
            now: await $.clock.now(),
          },
          mayAsk && !shown.isRunning && !shown.isElsewhere
            ? (finding: Finding) =>
                press($, seen.station, { do: 'finding', seen, finding })
            : undefined,
        )
      : flows
  const isTyping =
    view.tab === 'system' && view.editing != null && !view.editing.isHeld
  const hasField = mayAsk && onShown !== undefined && kit.Input !== undefined
  const content = contentOf(shown, isShort, { hasField, isTyping })
  const atWork = working(kit, shown)

  const air = isShort ? 0 : 1
  const head = above($, kit, shown, content, view, onShown, {
    isShort,
    isTerminal,
    columns,
  })
  const choosing: Part[] = onShown
    ? [
        {
          rows: rowsOfChoices(onShown, isShort, columns),
          drawn: choices($, kit, onShown, isShort),
        },
      ]
    : system
      ? [{ rows: rowsOfParts(columns), drawn: partsRow($, kit, view) }]
      : []
  const picks: Part[] =
    onShown && onShown.picks.length > 0
      ? [
          picking(
            $,
            kit,
            seen,
            onShown,
            isBusy
              ? undefined
              : isOld && pick !== 'original'
                ? ''
                : await pickPrint($, home, onShown.look, sums),
            { isShort, columns },
          ),
        ]
      : []
  const asking: Part[] = hasField
    ? [
        {
          rows: 1,
          drawn: field(
            $,
            kit,
            seen,
            onShown.look,
            await wordsFor($, onShown.look),
          ) as RenderElement,
        },
      ]
    : []

  // While a press is worked on, what it is about is said by its progress.
  const told = atWork
    ? { head: [], body: [] }
    : toldOf(kit, shown, content, columns)
  const isDropped = shown.going?.is === 'missed'
  const mayVary =
    mayAsk &&
    !shown.isRunning &&
    picks.length === 0 &&
    !shown.isElsewhere &&
    (shown.pressed?.answer?.is !== 'asked' || (isReady && isDropped)) &&
    // In few rows what is unfinished comes first.
    (isReady || !isShort)
  const offers: Offers = {
    says: 'all',
    look: mayVary ? onShown?.look : undefined,
    missing: mayAsk && !shown.isRunning ? (flows?.missing ?? []) : [],
    critique:
      view.tab === 'critique' &&
      mayAsk &&
      !shown.isRunning &&
      shown.judging === undefined &&
      // As with the variants: it would take a row from what was found.
      !(isShort && answered?.is === 'unfit')
        ? critique
          ? 'Run it again'
          : 'Run a critique'
        : undefined,
    mend:
      system &&
      system.problems.length > 0 &&
      mayAsk &&
      !shown.isRunning &&
      !content.buttons.some(each => each.press === 'fix')
        ? { problems: system.problems, isAtWork: !isReady }
        : undefined,
    // Wherever it is what keeps the design from being ready, too.
    back:
      system || content.buttons.some(each => each.press === 'fix')
        ? back
        : undefined,
  }
  const rowsOfButtons = ({ widths }: { widths: number[] }) =>
    rowsWrapped(
      [
        ...content.buttons.map(({ label }) => label.length + BUTTON_FRAME),
        ...widths,
      ],
      columns - TO_LINE.length - BUTTON_GAP,
      BUTTON_GAP,
    )
  // One beside an answer about another token would seem to be of that one, and
  // what comes before the reasons is not in sight in every terminal.
  const isBackTold =
    back !== undefined &&
    (answered?.first === undefined || !isTerminal) &&
    !(isShort && isTyping) &&
    (answered?.first ?? answered?.text)?.startsWith(`${back.name} is `) === true
  // Beside the button of the line, and not under it, with all that fits there.
  const saying: Says[] =
    offers.back === undefined
      ? ['all']
      : ['all', 'name', ...(isBackTold ? ['nothing' as const] : [])]
  const tries = saying.map(says => more($, kit, seen, { ...offers, says }))
  const own = tries.find(each => rowsOfButtons(each) <= 1) ?? tries.at(-1)!
  const hasButtons = content.buttons.length > 0 || own.widths.length > 0
  const why = content.why
  const notes = isShort
    ? []
    : [why, content.hint].filter(text => text !== undefined)
  // Where the field for a change has no room: that one can be asked for all
  // the same, in the words that fit beside the buttons, or not at all.
  const toldHow = (isFieldGone: boolean) =>
    isFieldGone && !atWork
      ? ASK_CLAUDE.find(
          text => rowsOfButtons({ widths: [...own.widths, text.length] }) <= 1,
        )
      : undefined
  const ended = (how: string | undefined) => (
      <Box flexDirection="column">
        {!atWork && why !== undefined && !isShort && <Text>{why}</Text>}
        <Box justifyContent="space-between" columnGap={BUTTON_GAP}>
          {atWork ??
            (hasButtons ? (
              <Box
                columnGap={BUTTON_GAP}
                flexWrap="wrap"
                flexShrink={1}
                rowGap={isTerminal ? 0 : 1}
              >
                {buttons($, kit, shown, content, 0, content.buttons.length)}
                {own.drawn}
                {how !== undefined && <Text dimColor>{how}</Text>}
              </Box>
            ) : (
              <Text wrap="end" dimColor={how !== undefined}>
                {isShort && why !== undefined && isFree
                  ? onShown
                    ? CHOOSE_FIRST
                    : `Choose a variant of ${inWords(shown.picked!)} first.`
                  : (how ?? '')}
              </Text>
            ))}
          {toLine($, kit)}
        </Box>
        {!atWork && !isShort && content.hint && (
          <Text dimColor>{content.hint}</Text>
        )}
      </Box>
  )
  const ending: Part = {
    rows:
      (atWork
        ? 1
        : hasButtons
          ? rowsOfButtons(own)
          : 0) +
      (atWork
        ? 0
        : notes.reduce((sum, text) => sum + rowsOf(text, columns), 0)),
    drawn: ended(undefined),
  }
  // A row with nothing but the way to the line is one too.
  ending.rows = Math.max(1, ending.rows)

  const toldRows = rowsIn(told.head) + rowsIn(told.body)
  const fixed = rowsIn(head) + rowsIn(picks) + ending.rows
  // What is left for the screen with these in place, gaps and all.
  const leaves = (...parts: Part[][]) =>
    rows -
    fixed -
    parts.reduce(
      (sum, part) => sum + (part.length > 0 ? rowsIn(part) + air : 0),
      2 * air,
    )
  const all = [...told.head, ...told.body]
  const least = isShort ? LEAST_SCREEN : ROOMY_SCREEN
  const isBeside = !isTerminal || leaves(all, isShort ? [] : choosing) >= least
  // Too long to stand by the buttons: its heading does, and points to the rest,
  // unless the screen needs even that row.
  const hasHeading = isShort && all.length > 0 && leaves([], []) > least
  // Two rows of it, where the list still has room to be looked through.
  const answer = system && !isBeside && hasHeading ? all.slice(0, 2) : []
  const isTwo =
    answer.length > 0 && leaves([], choosing) - 2 - air >= least
  const beside: Part[] = isBeside
    ? all
    : isTwo && rowsIn(all.slice(0, 1)) === 2 && all.length === 1
      ? all
    : hasHeading
      ? [
          {
            rows: 1,
            drawn: (
              <Box columnGap={2}>
                <Box flexShrink={1}>
                  {all[0]!.rows === 1 ? (
                    all[0]!.drawn
                  ) : (
                    <Text wrap="end">{all[0]!.text}</Text>
                  )}
                </Box>
                {toldRows > 1 && (
                  <Box flexShrink={0}>
                    <Text dimColor>{MORE_BELOW}</Text>
                  </Box>
                )}
              </Box>
            ),
          },
          ...(isTwo && all[1]
            ? [{ rows: 1, drawn: <Text wrap="end">{all[1].text}</Text> }]
            : []),
        ]
      : []
  // What went wrong is not to be looked for.
  const isToldFirst =
    !isBeside && (!isShort || (!hasHeading && content.isTrouble))
  // The parts of the system stay: a row that comes and goes is looked for.
  const chosenFrom =
    !isShort || leaves(beside, choosing) >= (system ? 1 : least)
      ? choosing
      : []
  const isCut =
    isShort &&
    placement === 'inline' &&
    onShown !== undefined &&
    (await isCutIn($, onShown, {
      columns,
      rows: Math.max(1, leaves(beside, chosenFrom)),
    }))
  const wider: Part[] =
    isCut && leaves(beside, chosenFrom) > least
      ? [{ rows: 1, drawn: <Text dimColor>{WIDER}</Text> }]
      : []
  const asked =
    !isShort || leaves(beside, chosenFrom, wider, asking) >= least ? asking : []
  const left = Math.max(1, leaves(beside, chosenFrom, wider, asked))

  const tab = systemIn(left) ?? other
  const count = system && countIn(system, view)

  // Nothing else would say that there is more to scroll to.
  if (
    count !== undefined &&
    isShort &&
    left <= FEWEST &&
    tab!.rows > left &&
    rowsOfParts(columns, count) === 1
  ) {
    choosing[0] = { rows: 1, drawn: partsRow($, kit, view, count) }
  }

  // Words that leave room have what can be done with them right below.
  const isLow =
    isTerminal &&
    !isShort &&
    isBeside &&
    picture === undefined &&
    (onShown
      ? onShown.words.reduce(
          (sum, { text }) => sum + rowsOf(text, columns - 2),
          0,
        ) + 5
      : (tab?.rows ?? 1)) < left

  const main = tab ? (
    tab.drawn
  ) : onShown ? (
    await screenView($, kit, onShown, {
      home,
      surface,
      view,
      room: { columns, rows: left },
      isShort,
      getBrowser: () => press($, seen.station, { do: 'browser', seen }),
    })
  ) : (
    <Text dimColor>{NO_SCREENS}</Text>
  )
  const block = (parts: Part[]) =>
    parts.length > 0 && (
      <Box flexDirection="column" flexShrink={0}>
        {parts.map(({ drawn }) => drawn)}
      </Box>
    )

  return (
    <Box flexDirection="column" rowGap={air}>
      {block([...head, ...chosenFrom, ...picks, ...wider])}
      <Box
        flexDirection="column"
        rowGap={air}
        {...(!isLow && { overflowY: 'scroll' as const })}
      >
        {isToldFirst && block(all)}
        {main}
        {!isBeside &&
          !isToldFirst &&
          (!hasHeading || toldRows > 1) &&
          block(all)}
      </Box>
      {block(asked)}
      {block(beside)}
      {block([
        asking.length > asked.length
          ? { ...ending, drawn: ended(toldHow(true)) }
          : ending,
      ])}
    </Box>
  )
}
