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

/** A job in a few words, for a line that has no more room. */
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
        {heading(kit, 'Preview', 'There are no jobs to walk through yet')}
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
        oneLine(job.job, MOST_JOB),
        step < 0
          ? 'Off the way of this job'
          : `Screen ${step + 1} of ${job.steps.length}`,
        undefined,
        true,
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
      : 'Nothing on this screen leads on',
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
            {`${leading.length > 0 ? 'These do' : 'In the picture these do'} nothing yet: ${idle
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
  // Dots that a page ends its words in are its own wish, and not told here.
  cut: ['Words are cut off', 'No words run out of their box'],
  overlap: ['One lies on another', 'Nothing lies on something else'],
  wide: ['Wider than the screen', 'Every screen fits its width'],
  uneven: ['A row is uneven', 'What is in a row is even'],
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

/** So many are told in full; of more only the one that is looked at. */
const MOST_TOLD = 3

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
        const shown = showing(studio, trouble)
        const isOn = view.mark === at
        const isTold =
          troubles.length <= MOST_TOLD ||
          at === (troubles[view.mark ?? 0] ? (view.mark ?? 0) : 0)
        const name =
          trouble.from === 'measure'
            ? FAULTS[trouble.fault.is][0]
            : (trouble.finding.title ?? PROBLEMS[trouble.finding.area])
        const says = oneLine(
          trouble.from === 'measure'
            ? trouble.fault.text
            : trouble.finding.text,
          1000,
        ).replaceAll('`', '')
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
                    onPress={() =>
                      void look($, { ...shown, piece: null, mark: at })
                    }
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
                      <Box flexDirection="column">
                        {isTold && <Text size="footnote">{says}</Text>}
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
      {troubles.length > 0 && room(kit, 1, 12)}
      {missing.length > 0 &&
        section(
          kit,
          'Missing',
          said(kit, asSentence(oneLine(missing.map(inWords).join(', '), 300))),
          isOpen &&
            asked($, kit, studio, 'missing', 'Add', () =>
              press($, seen.station, { do: 'missing', seen, missing }),
            ),
        )}
      {good.length > 0 &&
        section(
          kit,
          'In order',
          inset(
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
          ),
        )}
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
