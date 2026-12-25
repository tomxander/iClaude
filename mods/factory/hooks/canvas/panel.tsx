/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { EngineInterface, RenderElement } from 'claude-code'

import type { Fault, View } from '../../types'
import { oneLine } from '../guide/unseen'
import { press } from '../panes/press'
import { look } from '../panes/view'
import {
  EDGE,
  halves,
  heading,
  inset,
  said,
  section,
  OUT,
  openedHead,
  opener,
} from './controls'
import { lookFor, numbered, placeIn, sign } from './drawn'
import { partOf } from './gather'
import type { Studio, Trouble } from './gather'
import { lookPanel } from './look'
import { PROBLEMS, inWords, shortened, titleOf } from './names'
import { room, rule, tile, within } from './parts'
import type { Kit } from './parts'
import { pickedFoot, pickedPanel } from './picked'

const asSentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`)

/** Goes to another step of the job that is walked. */
function walkTo($: EngineInterface, { job, has }: Studio, at: number) {
  const step = job!.steps[at]!

  return has(step)
    ? look($, { step: at, section: 0 })
    : $.ui.toast(`${titleOf(step.screen, step.state)} is not drawn yet.`)
}

/** What can be pressed on a screen: what leads on, and what does nothing. */
type Presses = { leading: { name: string; to: string }[]; idle: string[] }

/** The buttons and links in the words they show, each once. */
function pressesOn({ pieces }: Studio): Presses {
  const all = pieces.flatMap(({ kind, name, words = name, to, ...piece }) =>
    piece.isHidden ||
    piece.w <= 0 ||
    (to === undefined && !/^(Button|Link)$/.test(kind))
      ? []
      : [{ name: words, to }],
  )
  const leading = all.flatMap(({ name, to }) =>
    to === undefined ? [] : [{ name, to }],
  )

  return {
    leading: leading.filter(
      ({ name, to }, at) =>
        leading.findIndex(each => each.name === name && each.to === to) === at,
    ),
    idle: [
      ...new Set(
        all.flatMap(({ name, to }) =>
          to !== undefined || leading.some(each => each.name === name)
            ? []
            : [name],
        ),
      ),
    ],
  }
}

/** So many of what does nothing are named, for the list to be read. */
const MOST_IDLE = 8

/** So much of a job is told. */
const MOST_JOB = 200

/**
 * The job that is walked and what its step shows; the jobs and steps too,
 * where no list has them.
 */
function previewPanel(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  hasList: boolean,
): RenderElement {
  const { Box, Text } = kit
  const { job, jobs, step, has, screens } = studio

  if (!job) {
    return (
      <Box flexDirection="column">
        {heading(kit, 'Preview', 'There are no jobs to try yet')}
        {pressing(kit, studio)}
      </Box>
    )
  }

  const next = job.steps.findIndex((each, at) => at > step && has(each))
  const start = job.steps.findIndex(has)
  const before = job.steps.findLastIndex((each, at) => at < step && has(each))
  const text = job.steps[step]?.text
  const onward = next < 0 ? undefined : job.steps[next]!
  const listed = (
    id: string,
    label: string,
    isOn: boolean,
    onPress: () => unknown,
    number?: number,
  ) =>
    tile(
      kit,
      {
        id,
        label,
        isOn,
        isRow: true,
        isQuiet: false,
        ...(number !== undefined && { number }),
      },
      onPress,
    )

  if (!hasList && studio.view.isMore) {
    return (
      <Box flexDirection="column">
        {openedHead(kit, 'Jobs', '', () => look($, { isMore: false }))}
        {room(kit, 1, 4)}
        {inset(
          kit,
          <Box flexDirection="column">
            {jobs.map((each, at) =>
              listed(
                `job-${at}`,
                oneLine(each.job, MOST_JOB),
                each === job,
                () => look($, { job: at, step: 0, open: null, isMore: false }),
              ),
            )}
          </Box>,
          EDGE - OUT - 1,
        )}
      </Box>
    )
  }

  return (
    <Box flexDirection="column">
      {heading(
        kit,
        'Preview',
        step < 0
          ? 'Not a step of this job'
          : `Screen ${step + 1} of ${job.steps.length}`,
      )}
      {start >= 0 &&
        halves(kit, [
          {
            id: 'before',
            label: 'Go back',
            isIdle: before < 0,
            press: () => (before < 0 ? undefined : look($, { step: before })),
          },
          {
            id: 'next',
            label: next < 0 ? 'Start again' : 'Next screen',
            press: () => look($, { step: next < 0 ? start : next }),
          },
        ])}
      {start >= 0 && room(kit, 1, 14)}
      {/* It can take two lines, and what is over it stays where it is. */}
      {section(kit, 'The job', said(kit, oneLine(job.job, MOST_JOB)))}
      {text &&
        section(
          kit,
          'What you should see',
          said(kit, asSentence(oneLine(text, 1000))),
        )}
      {pressing(kit, studio)}
      {hasList &&
        onward &&
        step >= 0 &&
        section(
          kit,
          'What comes next',
          inset(
            kit,
            <Box flexDirection="column">
              <Text>{titleOf(onward.screen, onward.state)}</Text>
              {onward.text && (
                <Text size="footnote" dimColor>
                  {asSentence(oneLine(onward.text, 1000))}
                </Text>
              )}
            </Box>,
          ),
        )}
      {!hasList &&
        section(
          kit,
          'Screens in this job',
          inset(
            kit,
            <Box flexDirection="column">
              {job.steps.map((each, at) =>
                listed(
                  `step-${at}`,
                  `${titleOf(each.screen, each.state)}${has(each) ? '' : ', not drawn yet'}`,
                  at === step,
                  () => walkTo($, studio, at),
                  at + 1,
                ),
              )}
            </Box>,
            EDGE - OUT - 1,
          ),
          jobs.length > 1 &&
            opener(kit, 'other-jobs', `All ${jobs.length} jobs`, () =>
              look($, { isMore: true }),
            ),
        )}
    </Box>
  )
}

/** What the picture answers to, and by name what it does not. */
function pressing(kit: Kit, studio: Studio): RenderElement | false {
  const { Box, Text } = kit
  const { screens } = studio
  const { leading, idle } = pressesOn(studio)
  const more = idle.length - MOST_IDLE

  if (leading.length + idle.length === 0) return false

  return section(
    kit,
    leading.length > 0
      ? 'Press any of these on the screen'
      : 'No button here goes further yet',
    inset(
      kit,
      <Box flexDirection="column">
        {leading.map(({ name, to }, at) => (
          <Box flexDirection="column">
            {at > 0 && room(kit, 1, 10)}
            <Text>{shortened(oneLine(name, 200), 60)}</Text>
            <Text size="footnote" dimColor wrap="truncate-end">
              {screens.includes(to)
                ? `Goes to ${inWords(to)}`
                : `${inWords(to)} is not drawn yet`}
            </Text>
          </Box>
        ))}
        {leading.length > 0 && idle.length > 0 && room(kit, 1, 10)}
        {idle.length > 0 && (
          <Text size="footnote" dimColor>
            {`${idle.length > 1 ? 'These do' : 'This does'} nothing yet: ${idle
              .slice(0, MOST_IDLE)
              .map(name => shortened(oneLine(name, 200), 30))
              .join(', ')}${more > 0 ? ` and ${more} more` : ''}.`.replace(
              /….$/,
              '…',
            )}
          </Text>
        )}
      </Box>,
    ),
  )
}

/** A small button that asks Claude; it says why where it can't. */
function asked(
  $: EngineInterface,
  kit: Kit,
  { mayCheck, notNow }: Studio,
  id: string,
  label: string,
  onPress: () => unknown,
): RenderElement {
  return tile(
    kit,
    {
      id,
      label,
      isOn: false,
      isSmall: true,
      high: 26,
      isEdged: true,
      isQuiet: !mayCheck,
    },
    () => (mayCheck ? onPress() : $.ui.toast(notNow)),
  )
}

/** Before there are any: with them, the canvas says it all. */
function variantsPanel(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement {
  const { Box } = kit
  const { screen, view, seen, isOpen, state, mayCheck, notNow } = studio
  const ask = () =>
    press($, seen.station, {
      do: 'variants',
      seen,
      look: { screen: screen!, pick: 'original', state, width: view.width },
    })

  if (!isOpen) return heading(kit, 'Variants', 'The design is approved')

  return (
    <Box flexDirection="column">
      {heading(kit, 'Variants', `Other ways to do ${inWords(screen ?? 'it')}`)}
      {screen !== undefined &&
        halves(kit, [
          {
            id: 'variants',
            label: 'Draw three',
            isIdle: !mayCheck,
            press: () => (mayCheck ? ask() : $.ui.toast(notNow)),
          },
        ])}
      {room(kit, 1, 14)}
      {section(
        kit,
        'What you get',
        said(
          kit,
          'Claude draws this screen in three other ways, to compare with the one you have. Nothing changes until you choose.',
        ),
      )}
    </Box>
  )
}

/** What each kind of fault is called, and what is so where there is none. */
const FAULTS: Record<Fault['is'], [name: string, none: string]> = {
  // Dots that a page ends its words in are its own wish, and not told here:
  // so what is said where there is none is of the box alone.
  cut: ['Words are cut off', 'No words run out of their box'],
  overlap: ['Things overlap', 'Nothing overlaps'],
  wide: ['Wider than the screen', 'Nothing is wider than its screen'],
  uneven: ['A row is uneven', 'Every row is even'],
}

/** What was looked at and is as it should be; nothing that was not measured. */
function inOrder({
  troubles,
  coming,
  unseen,
  looked,
  system,
  missing,
  jobs,
}: Studio): string[] {
  const isMeasured =
    looked.length > 0 &&
    coming === 0 &&
    unseen === 0 &&
    looked.every(({ capture, isOld }) => capture !== undefined && !isOld)
  const has = (is: string) =>
    troubles.some(each => each.from === 'measure' && each.fault.is === is)
  const texts = system.colours.filter(
    ({ isText, ratio }) => isText && ratio !== undefined,
  )

  return [
    ...(texts.length > 0 && !texts.some(({ fails }) => fails)
      ? ['Text colours are easy to read']
      : []),
    ...(isMeasured
      ? Object.entries(FAULTS).flatMap(([is, [, none]]) =>
          has(is) ? [] : [none],
        )
      : []),
    ...(jobs.length > 0 && missing.length === 0
      ? ['Every job has all its screens']
      : []),
  ]
}

/**
 * Has what is wrong on show: its screen as it is wrong there, and so far down
 * that its part is in sight.
 */
function showing(
  { screens, screen: here, state, looked, down }: Studio,
  trouble: Trouble,
): Partial<View> | undefined {
  const { screen } = trouble

  if (screen === undefined || !screens.includes(screen)) return undefined

  const wanted =
    trouble.from === 'measure'
      ? trouble.state
      : here === screen
        ? state
        : undefined
  const its = looked.find(
    each =>
      each.screen === screen && (wanted === undefined || each.state === wanted),
  )
  const piece = partOf(trouble, its?.capture)

  return {
    screen,
    ...(its && { state: its.state }),
    section: its?.capture && piece ? lookFor(its.capture, piece, down) : 0,
  }
}

/** Where on the canvas it is, where that is not in sight. */
function whereOf(studio: Studio, trouble: Trouble): string {
  const { screen, main, view, down } = studio
  const its = showing(studio, trouble)

  if (!its) return 'The whole app'

  const name = titleOf(its.screen!, its.state)

  if (its.screen !== screen || its.state !== studio.state) return name

  const piece = partOf(trouble, main?.capture)

  return piece &&
    main?.capture &&
    !placeIn(main.capture, piece, view.section, down)
    ? `${name}, ${its.section! > view.section ? 'further down' : 'further up'}`
    : name
}

/** What Claude was asked to fix since the critique there is, in its words. */
let asSent: { at: number | undefined; all: Set<string> } = {
  at: undefined,
  all: new Set(),
}

/** What was sent as a list or by itself names the screen before the words. */
const isIn = (sent: string, screen: string | undefined, text: string) => {
  const words = oneLine(text, 1000)

  return screen === undefined
    ? sent.includes(` finding: ${words}`) ||
        sent.includes(` the design: ${words}`)
    : sent.includes(` ${screen}: ${words}`)
}

/** So many are told in full; of more only the one that is looked at, and of
 * the others the first line. */
const MOST_TOLD = 3

/** How high the parts of the check are: one in short, and a line of it more. */
const IN_SHORT = 86
const LINE_TOLD = 20
const LETTERS_IN_LINE = 36

/** Its head with the buttons, what stands under the list, and what goes on. */
const HEAD = 124
const LIST_END = 116
const GO_ON = 34

const linesOf = (text: string) => Math.ceil(text.length / LETTERS_IN_LINE)

/**
 * How many of what was found have room in the panel, whichever of them is told
 * in full, and whether all can be: the page never grows for them.
 */
function roomFor(
  says: string[],
  deep: number | undefined, // what the panel has, where that is bounded
  others: number, // lines of what is missing
): { count: number; isAllTold: boolean } {
  if (deep === undefined) {
    return { count: says.length, isAllTold: says.length <= MOST_TOLD }
  }

  const free =
    deep - HEAD - LIST_END - (others > 0 ? 42 + others * LINE_TOLD : 0)
  const more = says.map(text => (linesOf(text) - 1) * LINE_TOLD)
  const whole = more.reduce((sum, each) => sum + IN_SHORT + each, 0)
  const left = free - Math.max(0, ...more)
  const fits = Math.floor(left / IN_SHORT)

  return says.length <= MOST_TOLD && whole <= free
    ? { count: says.length, isAllTold: true }
    : {
        count:
          fits >= says.length
            ? says.length
            : Math.max(1, Math.floor((left - GO_ON) / IN_SHORT)),
        isAllTold: false,
      }
}

/** What was found, in its own words. */
const saysOf = (trouble: Trouble): string =>
  oneLine(
    trouble.from === 'measure' ? trouble.fault.text : trouble.finding.text,
    1000,
  ).replaceAll('`', '')

/** What is as it should be, each with a tick. */
const ticked = (kit: Kit, good: string[]): RenderElement => {
  const { Box, Text, Svg } = kit

  return inset(
    kit,
    <Box flexDirection="column">
      {good.map(text => (
        <Box alignItems="center" gap={0}>
          {/* In line with the words beside the numbers. */}
          {room(kit, 4, 24)}
          <Svg source={sign('tick')} alt="" width={16} height={16} />
          {room(kit, 10, 24)}
          <Text size="footnote">{text}</Text>
        </Box>
      ))}
    </Box>,
  )
}

function checkPanel(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement {
  const { Box, Text, Button, Svg } = kit
  const { all: first, looked, view, mayCheck, notNow } = studio
  const {
    troubles,
    critique,
    isStale,
    isJudging,
    seen,
    isOpen,
    missing,
    coming,
    unseen,
  } = studio
  const count = troubles.length + (missing.length > 0 ? 1 : 0)
  const title =
    count === 0
      ? critique && !isStale
        ? 'Nothing to fix'
        : 'Check'
      : `${count} ${count === 1 ? 'thing' : 'things'} to look at`
  const hint = isJudging
    ? 'Claude is looking through every screen'
    : coming > 0
      ? 'Still measuring the screens'
      : !critique
        ? 'Claude has not looked yet'
        : isStale
          ? 'Changed since Claude looked'
          : unseen > 0
            ? `${unseen} ${unseen === 1 ? 'screen' : 'screens'} could not be measured`
            : first.length === 1
              ? 'The screen was looked at'
              : `All ${first.length} screens were looked at`
  const { going, isRunning } = studio.shown
  const sent = going?.wish?.sent

  if (asSent.at !== critique?.at) asSent = { at: critique?.at, all: new Set() }
  // One that Claude never got is as if it was not asked.
  if (sent !== undefined && going?.is === 'missed') asSent.all.delete(sent)
  else if (sent !== undefined) asSent.all.add(sent)

  const isAtIt = going?.is === 'asked' || (going?.is === 'begun' && isRunning)
  const wasSent = (trouble: Trouble) => {
    const text =
      trouble.from === 'critic' ? trouble.finding.text : trouble.fault.text

    return [...asSent.all].some(each => isIn(each, trouble.screen, text))
  }
  const all = () =>
    press($, seen.station, {
      do: 'findings',
      seen,
      findings: troubles.flatMap(each =>
        each.from === 'critic' ? [each.finding] : [],
      ),
      faults: troubles.flatMap(each =>
        each.from === 'measure' ? [`${each.screen}: ${each.fault.text}`] : [],
      ),
    })

  const good = inOrder(studio)
  const again = critique ? 'Look again' : 'Look it all through'
  const missed = asSentence(oneLine(missing.map(inWords).join(', '), 300))
  const { count: fits, isAllTold } = roomFor(
    troubles.map(saysOf),
    studio.deep,
    missing.length > 0 ? linesOf(missed) : 0,
  )
  const marked = troubles[view.mark ?? 0] ? (view.mark ?? 0) : 0
  // Those on show are the ones round the one that is looked at.
  const from = marked - (marked % fits)
  const to = Math.min(from + fits, troubles.length)
  const goTo = (at: number) =>
    void look($, { ...showing(studio, troubles[at]!), piece: null, mark: at })

  if (view.open === 'good' && good.length > 0 && troubles.length > 0) {
    return (
      <Box flexDirection="column">
        {heading(kit, title, hint)}
        {openedHead(kit, 'All good', '', () => look($, { open: null }))}
        {room(kit, 1, 4)}
        {ticked(kit, good)}
      </Box>
    )
  }

  return (
    <Box flexDirection="column">
      {heading(kit, title, hint)}
      {isOpen &&
        halves(kit, [
          ...(troubles.length > 0
            ? [
                {
                  id: 'fix-all',
                  label:
                    troubles.length > 1
                      ? `Fix all ${troubles.length}`
                      : 'Fix it',
                  isIdle: !mayCheck,
                  press: () => (mayCheck ? all() : $.ui.toast(notNow)),
                },
              ]
            : []),
          {
            id: 'critique',
            label: again,
            isIdle: !mayCheck,
            press: () =>
              mayCheck
                ? press($, seen.station, { do: 'critique', seen })
                : $.ui.toast(notNow),
          },
        ])}
      {isOpen && room(kit, 1, 14)}
      {troubles.length > 0 && rule(kit)}
      {troubles.length > 0 && room(kit, 1, 7)}
      {troubles.map((trouble, at) => {
        if (at < from || at >= to) return null

        const shown = showing(studio, trouble)
        const isOn = view.mark === at
        const isTold = isAllTold || at === marked
        const name =
          trouble.from === 'measure'
            ? FAULTS[trouble.fault.is][0]
            : (trouble.finding.title ?? PROBLEMS[trouble.finding.area])
        const says = saysOf(trouble)
        const named = (
          <Box alignItems="center" gap={0}>
            <Svg source={numbered(at + 1)} alt="" width={24} height={24} />
            {room(kit, 6, 28)}
            <Box
              flexDirection="column"
              flexShrink={1}
              minWidth={0}
              overflow="hidden"
            >
              <Text weight="semibold" wrap="truncate-end">
                {name}
              </Text>
            </Box>
          </Box>
        )
        const end =
          isOpen &&
          (wasSent(trouble) && isAtIt ? (
            <Text size="footnote" dimColor>
              Sent
            </Text>
          ) : (
            asked(
              $,
              kit,
              studio,
              `fix-${at}`,
              wasSent(trouble) ? 'Fix again' : 'Fix',
              () =>
                trouble.from === 'critic'
                  ? press($, seen.station, {
                      do: 'finding',
                      seen,
                      finding: trouble.finding,
                    })
                  : press($, seen.station, {
                      do: 'findings',
                      seen,
                      findings: [],
                      faults: [`${trouble.screen}: ${trouble.fault.text}`],
                    }),
            )
          ))

        return inset(
          kit,
          <Box
            flexDirection="column"
            borderStyle="round"
            borderColor={isOn ? 'promptBorder' : 'transparent'}
            {...(isOn && { backgroundColor: 'userMessageBackground' as const })}
          >
            {room(kit, 1, 7)}
            {inset(
              kit,
              <Box flexDirection="column">
                <Box alignItems="center" justifyContent="space-between" gap={0}>
                  <Button
                    key={`at-${at}`}
                    plain
                    label={
                      shown
                        ? `${name}, show ${inWords(shown.screen!)}`
                        : `${name}, read it`
                    }
                    onPress={() => goTo(at)}
                  >
                    {named}
                  </Button>
                  {end}
                </Box>
                <Box gap={0}>
                  {room(kit, 30, 1)}
                  <Box
                    flexDirection="column"
                    flexGrow={1}
                    flexShrink={1}
                    minWidth={0}
                  >
                    {within(
                      kit,
                      <Box
                        key={`${isTold ? 'told' : 'first-line'}-${at}`}
                        flexDirection="column"
                      >
                        <Text
                          size="footnote"
                          {...(!isTold && { wrap: 'truncate-end' as const })}
                        >
                          {says}
                        </Text>
                        <Text size="footnote" dimColor>
                          {whereOf(studio, trouble)}
                        </Text>
                      </Box>,
                    )}
                  </Box>
                </Box>
              </Box>,
              OUT - 1,
            )}
            {room(kit, 1, 9)}
          </Box>,
          EDGE - OUT,
        )
      })}
      {troubles.length > fits &&
        inset(
          kit,
          tile(
            kit,
            {
              id: 'more-troubles',
              label:
                to < troubles.length
                  ? `${troubles.length - to} more`
                  : 'The first ones',
              isOn: false,
              isSmall: true,
              isRow: true,
              high: 28,
            },
            () => goTo(to < troubles.length ? to : 0),
          ),
          EDGE - OUT - 1,
        )}
      {troubles.length > 0 && room(kit, 1, 12)}
      {missing.length > 0 &&
        section(
          kit,
          'Missing',
          said(kit, missed),
          isOpen &&
            asked($, kit, studio, 'missing', 'Add', () =>
              press($, seen.station, { do: 'missing', seen, missing }),
            ),
        )}
      {/* Beside what is to be mended it is a line, and there on a press. */}
      {good.length > 0 &&
        (troubles.length > 0
          ? section(
              kit,
              'All good',
              room(kit, 1, 1),
              opener(
                kit,
                'all-good',
                `${good.length} ${good.length === 1 ? 'thing' : 'things'}`,
                () => look($, { open: 'good' }),
              ),
              3,
            )
          : section(kit, 'All good', ticked(kit, good)))}
      {studio.isSimpler &&
        looked.length > 0 &&
        section(
          kit,
          'Not in the pictures',
          said(kit, 'Shadows and photos are not drawn here.', true),
        )}
    </Box>
  )
}

/** The panel at the right, about what is picked or what is being done. */
export function panel(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
  hasList: boolean, // of the screens or of the jobs, beside the canvas
): RenderElement {
  switch (studio.mode) {
    case 'preview':
      return previewPanel($, kit, studio, hasList)
    case 'variants':
      return variantsPanel($, kit, studio)
    case 'check':
      return checkPanel($, kit, studio)
    case 'design':
      return studio.piece
        ? pickedPanel($, kit, studio)
        : lookPanel($, kit, studio)
  }
}

/** What the panel has at its foot, which is there while a part is picked. */
export function foot(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement | false {
  return (
    studio.mode === 'design' &&
    studio.piece !== undefined &&
    pickedFoot($, kit, studio)
  )
}
