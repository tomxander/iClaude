import type {
  Going,
  Judging,
  Line,
  PressAction,
  Pressed,
  Station,
  Strays,
} from '../../types'
import { inWords } from '../canvas/names'
import { plainly } from '../checks/plainly'
import { IGNORED } from '../checks/token-ask'
import { HOW_TO_LOOK } from '../guide/text'
import {
  GO_ON,
  KEEP_IT,
  LEAVE_IT,
  cantYet,
  countOf,
  howToGoOn,
  isMade,
  notFinished,
  straysTold,
} from '../line/act'
import { LAPSED, LOOK_FIRST, TO_REOPEN, WHERE_TO_LOOK } from '../line/command'
import { CHECKED } from '../line/change-design'
import { isAside, isWished } from '../line/going'
import type { Kept, Lapse } from '../line/keep'
import { STATIONS, TITLES, isApprovable } from '../line/moves'
import { markOf } from './press'

/** What the pane draws from. */
export type Shown = {
  kept: Kept & { kind: 'line' }
  screens: number
  strays: Strays
  unchecked: string | undefined
  // Which values of the person's a browser ignores, as the last check found.
  ignored?: string | undefined
  pressed: Pressed | undefined
  isRunning: boolean // whether Claude is at work
  going: Going | undefined // what Claude was last asked here
  judging: Judging | undefined // the critique that is asked for or runs
  isOwnTry: boolean // a change of the person's own has the design at work
  isElsewhere: boolean // the design may be at work by another session's doing
  undecided: string[] // the screens with variants not chosen between yet
  // Of the studio: the screen whose variant is on show, of which there is no
  // approval, and the one there is no picture of as it is now.
  picked?: string
  unseen?: string
  // Of the design files, where pictures of them are drawn: what an approval
  // there is of. `''`, which is no print, while a picture is an old one.
  print?: string
}

/** One text of the pane. */
export type Item = {
  text: string
  isWarning?: true // marked with a sign too
  isDim?: true
  isPath?: true // kept to one row
}

/** One station as its row shows it; `has` is what is there to look at. */
export type Row = {
  station: Station
  mark: '✓' | '▶' | ' '
  state: string
  has?: string
}

export type Press =
  | 'fix'
  | 'approve'
  | 'accept'
  | 'undo'
  | 'again'
  | 'check'
  | 'studio'

/** All that the pane says of a line, however much room there is. */
export type Content = {
  heading: string
  state: string // the same in the fewest words, after the station's name
  isTrouble: boolean // the heading is marked as a warning
  body: Item[][] // in parts, the first being the one to read first
  buttons: { press: Press; label: string; isMain?: true }[] // in order
  why?: string // why there is no Approve, where one is to be expected
  hint?: string // the command, for where no button can be pressed
}

/** Claude builds in its turns, and nothing sets it going by itself. */
const TO_BUILD = `To have Claude build the app, type: ${GO_ON}`

const NOT_STARTED = 'Claude did not start'

/** Of a design at work that this session had no part in. */
const IF_ALONE = 'If no other session is on it, have Claude finish it here.'
const MAYBE_ANOTHERS = 'Another session may be on it.'

const ANSWER_IT = 'If Claude asks you something, answer it.'

/**
 * Of Claude at work on what the person asked for: it may ask what they meant,
 * and Claude Code may ask whether a file may be written, and either waits for
 * them. So that is said before that they can wait.
 */
const WAITS = `${ANSWER_IT} It tells you when to look again.`

/** Parts of a change of the person's own that the factory checks by itself. */
const OWN_CHECKS: readonly PressAction[] = ['token', 'use']

/**
 * What the person waits for while Claude is at work, and how far it is. Until
 * a design was ready once, all of it is still to come, also where it was
 * stopped on the way. After that Claude changes the one there is, and may
 * first ask what: its question is not to be missed.
 */
function atWorkOn({ kept: { line }, screens }: Shown): Item[] {
  if (line.station !== 'design') return [{ text: ANSWER_IT }]
  if (line.systemVersion > 0) {
    return [
      { text: ANSWER_IT },
      {
        text: 'It changes the design, has it checked, and tells you when to look again.',
      },
    ]
  }

  return [
    {
      text: `It works until every screen is drawn, judged and mended. ${LEAVE_IT}`,
    },
    ...(screens > 0
      ? [{ text: `${screens} ${screens === 1 ? 'screen' : 'screens'} so far.` }]
      : []),
    { text: ANSWER_IT },
  ]
}

const TELL_CLAUDE = 'To change something, tell Claude what.'

/** Names and reasons shown before the rest are only counted. */
const MOST_SHOWN = 12

/** The stations this factory does not run yet. */
const NOT_YET: readonly Station[] = ['review', 'ship']

/** Whether files that changed too early hold the approval back. */
const isHeldBack = ({ kept: { line }, strays }: Shown) =>
  isApprovable(line.station) && !strays.isWatchOff && strays.paths.length > 0

const isReady = ({ kept: { line } }: Shown) =>
  isApprovable(line.station) && line.status[line.station] === 'ready'

/** What the last press came to, where that is still to be said. */
export function answerIn(shown: Shown): Pressed['answer'] {
  const answer = shown.pressed?.answer

  if (!answer || answer.mark !== markOf(shown.kept.line)) return undefined

  switch (answer.is) {
    case 'undoing':
      return isHeldBack(shown) ? answer : undefined
    case 'done':
      return isHeldBack(shown) ? undefined : answer
    case 'asked':
    case 'failed':
      return answer
    // Where nothing waits for an approval, there is none to be refused.
    case 'refused':
      return isReady(shown) || isHeldBack(shown) ? answer : undefined
    case 'fixing':
    case 'unfit':
      return isApprovable(shown.kept.line.station) && !isHeldBack(shown)
        ? answer
        : undefined
    case 'soon':
      return isReady(shown) && !isHeldBack(shown) ? answer : undefined
  }
}

const some = (items: Item[], what: string): Item[] =>
  items.length > MOST_SHOWN
    ? [
        ...items.slice(0, MOST_SHOWN),
        { text: `and ${items.length - MOST_SHOWN} more ${what}`, isDim: true },
      ]
    : items

const strayItems = (paths: string[]): Item[] => [
  { text: `${countOf(paths)} changed outside .factory/:` },
  ...some(
    paths.map(text => ({ text, isPath: true })),
    'files',
  ),
]

/**
 * Where the line is and what the person can do now, the first thing first.
 * `studio` is for the pane where they look at the design as they read it: with
 * a variant on show there is no approval, which would not be of it.
 */
export function contentOf(...of: Parameters<typeof contentFor>): Content {
  const content = contentFor(...of)
  const [{ picked }] = of
  const buttons = content.buttons.filter(({ press }) => press !== 'approve')

  if (picked === undefined || buttons.length === content.buttons.length) {
    return content
  }

  const { hint: _, ...rest } = content

  return {
    ...rest,
    state: 'choose a variant',
    buttons,
    why: `Choose a variant of ${inWords(picked)}, or keep the original. Then you can approve.`,
  }
}

/**
 * What was done all the same, before what it led to. In few rows of the studio
 * the list it stands in says it already, but not that a browser ignores it.
 */
function doneFirst(first: string | undefined, isFewRows: boolean): Item[][] {
  if (first === undefined) return []
  if (!isFewRows) return [[{ text: first }]]

  return first.includes(IGNORED) ? [[{ text: IGNORED, isWarning: true }]] : []
}

function contentFor(
  shown: Shown,
  isShort: boolean,
  // The first of a wish; `isTyping` is of a value, which has the few rows, but
  // for what the check came to that it waited for.
  studio?: { hasField: boolean; isTyping?: boolean },
): Content {
  const { kept, strays, unchecked, isRunning, going } = shown
  const { line, lapse } = kept
  const { station } = line
  const answer = answerIn(shown)
  const isFewRows = studio !== undefined && isShort
  const done =
    isFewRows && answer?.text.endsWith(`. ${CHECKED}`)
      ? `${answer.text.slice(0, -CHECKED.length - 2)}, and checked.`
      : answer?.text ?? ''
  const said: Item[][] =
    answer?.is === 'done'
      ? isFewRows && studio.isTyping
        ? []
        : [[{ text: done, ...(answer.isWarning && { isWarning: true }) }]]
      : answer?.is === 'failed'
        ? [[{ text: answer.text, isWarning: true }]]
        : []
  const plain = { isTrouble: false, buttons: [] }

  if (answer?.note !== undefined) {
    said.push([{ text: answer.note, isWarning: true }])
  }

  // That no browser is got, or nothing judged, is told of and holds up nothing.
  const missed =
    going?.is === 'missed' && !isAside(going.what) ? going.what : undefined

  if (going?.is === 'missed' && isAside(going.what)) {
    said.push([{ text: `${NOT_STARTED}. Type: ${going.typed}`, isWarning: true }])
  }

  const isStudio = studio !== undefined
  // The design can be looked through for as long as there is one.
  const open =
    !isStudio && station !== 'brief' && shown.screens > 0
      ? [{ press: 'studio' as const, label: 'Open studio' }]
      : []
  const missedItem: Item[] =
    going && missed
      ? [{ text: `${NOT_STARTED}. Type: ${going.typed}`, isWarning: true }]
      : []

  if (missed === 'station' && !isReady(shown) && !isHeldBack(shown)) {
    return {
      heading: NOT_STARTED,
      state: NOT_STARTED,
      isTrouble: true,
      body: [],
      buttons: [{ press: 'again', label: 'Have Claude go on', isMain: true }],
      hint: `Or type: ${GO_ON}`,
    }
  }

  if (!isApprovable(station)) {
    const isNext = station === 'build' && !isRunning && going?.is !== 'asked'

    // Claude Code asks about the files of an app as it does about any.
    const isAtIt = station === 'build' && (isRunning || going?.is === 'asked')

    return {
      ...plain,
      // In little room, how to go on is what there has to be room for.
      buttons: isShort ? [] : open,
      state: 'the design is approved',
      heading:
        station !== 'build'
          ? `The line is at ${TITLES[station]}`
          : going?.is === 'asked'
            ? 'The design is approved. The app is next.'
            : isRunning
              ? 'Claude is building the app'
              : 'The design is approved. Building comes next.',
      body: [
        ...said,
        ...(isAtIt ? [[{ text: ANSWER_IT }]] : []),
        ...(isNext
          ? [[{ text: isShort ? `Type: ${GO_ON}` : TO_BUILD }]]
          : []),
        [{ text: TO_REOPEN }],
      ],
    }
  }

  // One that was ready before may only have been reopened.
  const wasReady = isMade(line)
  const goOn = [...howToGoOn(station), ...(wasReady ? [KEEP_IT] : [])].map(
    text => ({ text }),
  )

  if (isHeldBack(shown)) {
    const isUndoing = answer?.is === 'undoing' && missed !== 'undo'

    return {
      heading: isUndoing
        ? 'Claude is undoing its changes'
        : 'App files changed too early',
      state: isUndoing ? 'Claude is undoing its changes' : 'held back, see below',
      isTrouble: !isUndoing,
      body: [
        ...(missed === undefined || missed === 'fix' ? [] : [missedItem]),
        strayItems(strays.paths),
        ...(answer?.is === 'refused'
          ? [[{ text: answer.text, isWarning: true as const }]]
          : []),
        ...(isUndoing || (isRunning && !isReady(shown))
          ? [[{ text: ANSWER_IT }]]
          : isReady(shown)
            ? []
            : [goOn]),
      ],
      buttons: isUndoing
        ? []
        : [
            { press: 'accept', label: 'Accept these files', isMain: true },
            { press: 'undo', label: 'Have Claude undo them' },
          ],
      ...(!isUndoing && {
        hint: 'They hold your approval back. To keep them you can also type /factory accept.',
      }),
    }
  }

  if (isWished(going, isRunning)) {
    return {
      ...plain,
      heading: going.wish.doing,
      state: going.wish.doing,
      body: [[{ text: WAITS }], ...said],
      buttons: open,
    }
  }

  const tooMany: Item[][] = strays.isWatchOff
    ? [[{ text: straysTold(strays), isWarning: true }]]
    : []

  const approve = { press: 'approve' as const, label: `Approve the ${station}` }
  // An answer that says so of the value just typed says it already.
  const dropped =
    answer?.text.includes(IGNORED) || answer?.first?.includes(IGNORED)
      ? undefined
      : shown.ignored
  const notes: Item[][] = [
    ...tooMany,
    ...[dropped, unchecked].flatMap(text =>
      text === undefined ? [] : [[{ text, isWarning: true as const }]],
    ),
  ]

  // The reasons stand again where Claude did not start on them.
  switch (answer?.is === 'fixing' && missed === 'fix' ? 'unfit' : answer?.is) {
    case 'fixing':
      return {
        ...plain,
        heading: `Claude is fixing the ${station}`,
        state: `Claude is fixing the ${station}`,
        body: [[{ text: WAITS }]],
        buttons: open,
      }
    case 'unfit':
      return {
        heading: cantYet(`The ${station}`),
        state: 'not approved, see below',
        isTrouble: true,
        body: [
          ...(missed === 'fix' ? [missedItem] : []),
          ...doneFirst(answer?.first, isFewRows),
          // One cause can show in every text of the design, which is one
          // thing to the person; Claude is told of each.
          some(
            plainly(answer?.problems ?? [], answer?.first !== undefined).map(
              (problem, at) => ({ text: `${at + 1}. ${problem}` }),
            ),
            'to fix',
          ),
          ...(answer?.note === undefined ? [] : said),
          ...notes,
        ],
        buttons: [
          {
            press: 'fix',
            // Shorter, for Put back to have its name beside it in one row.
            label: isFewRows ? 'Have Claude fix it' : 'Have Claude fix this',
            isMain: true,
          },
          ...(isReady(shown) ? [approve] : []),
          ...open,
        ],
      }
    case 'soon':
    case 'refused':
      return {
        heading: `The ${station} is not approved yet`,
        state: 'not approved, see below',
        isTrouble: true,
        body: [[{ text: answer!.text }], ...notes],
        buttons: [approve, ...open],
      }
  }

  if (!isReady(shown)) {
    const isAsked = answer?.is === 'asked' && missed === undefined
    // Claude stopped with the design unfinished, or never began.
    const isLeft = !isRunning && !isAsked && going?.is !== 'asked'
    const isAnothers = isLeft && shown.isElsewhere
    const anothers = isAnothers ? [[{ text: MAYBE_ANOTHERS }]] : []
    // The factory itself is at it, and says so below: nothing is unfinished.
    const working = shown.pressed?.working
    const isChecked =
      working !== undefined && OWN_CHECKS.includes(working.action) && !isRunning
    const finish = {
      press: 'check' as const,
      label: isAnothers ? 'Have Claude finish it here' : 'Have Claude finish it',
    }

    if (isChecked) {
      return {
        ...plain,
        heading: `The ${station} is being checked`,
        state: 'checking your change',
        body: [...said, ...tooMany],
      }
    }

    return {
      ...plain,
      heading: isAsked
        ? answer.text
        : missedItem.length > 0
          ? NOT_STARTED
          : isRunning
            ? `Claude is at work on the ${station}`
            : notFinished(station),
      state: isAsked
        ? answer.text
        : missedItem.length > 0
          ? NOT_STARTED
          : isRunning
            ? 'Claude is at work'
            : 'not finished yet',
      isTrouble: missedItem.length > 0,
      body: isAsked
        ? [[{ text: WAITS }], ...tooMany]
        : isStudio
          ? [
              ...(isRunning ? [[{ text: ANSWER_IT }]] : []),
              ...said,
              ...(isAnothers ? [[{ text: IF_ALONE }]] : []),
              ...(going && missed ? [[{ text: `Or type: ${going.typed}` }]] : []),
              ...tooMany,
            ]
          : isShort
            ? [isRunning ? [{ text: ANSWER_IT }] : goOn, ...anothers, ...said, ...tooMany]
            : isRunning
              ? [...said, atWorkOn(shown), ...tooMany]
              : [...said, ...anothers, goOn, ...tooMany],
      buttons:
        isStudio && isLeft
          ? [finish]
          : wasReady && isLeft
            ? [finish, ...open]
            : open,
      ...(studio && !studio.hasField && { hint: TELL_CLAUDE }),
    }
  }

  // In few rows of the studio the screen needs what a longer line would take.
  const why: Item[] = lapse
    ? [
        {
          text:
            studio && isShort && lapse === 'changed'
              ? 'It changed after you approved it.'
              : LAPSED[lapse],
        },
      ]
    : []
  const look: Item[] = isStudio
    ? []
    : isShort
      ? [{ text: LOOK_FIRST[station] }]
      : [
          { text: WHERE_TO_LOOK[station] },
          ...(station === 'design'
            ? [{ text: HOW_TO_LOOK, isDim: true as const }]
            : []),
        ]

  const { picked, unseen, undecided } = shown

  if (going?.is === 'missed' && going.wish) {
    said.push([
      {
        text: `${NOT_STARTED} on ${going.wish.what}. Ask again, or approve the design as it is.`,
        isWarning: true,
      },
    ])
  }
  if (picked === undefined && undecided.length > 0) {
    notes.push([
      {
        text:
          studio && isShort
            ? 'Approving takes the original screens.'
            : originalsOnly(undecided),
      },
    ])
  }
  if (picked === undefined && unseen !== undefined) {
    notes.push([{ text: `There is no picture of ${unseen} as it is now.` }])
  }

  return {
    ...plain,
    heading: lapse
      ? `The ${station} needs your approval again`
      : `The ${station} is ready for you`,
    state: lapse ? 'needs your approval again' : 'ready for you',
    body: isShort
      ? [look, ...notes, why, ...said]
      : [...said, ...notes, [...why, ...look]],
    buttons: [{ ...approve, isMain: true }, ...open],
    hint: studio?.hasField
      ? 'Or type /factory approve.'
      : `Or type /factory approve. ${TELL_CLAUDE}`,
  }
}

/** What an approval is of while variants wait to be chosen between. */
const originalsOnly = (screens: string[]) =>
  `${screens.length > 2 ? `${screens.length} screens` : screens.join(' and ')} ${screens.length === 1 ? 'has' : 'have'} variants you did not choose. Approving takes the original screens.`

/** What to type for what the first button does; none where Claude is to fix. */
export function commandFor({ buttons: [first] }: Content): string | undefined {
  switch (first?.press) {
    case 'approve':
    case 'accept':
      return `/factory ${first.press}`
    case 'again':
      return `Type: ${GO_ON}`
    default:
      return undefined
  }
}

/** What the pane says while a press is carried out, of what was pressed. */
export function workingOn({ working }: Pressed): string {
  if (!working) return ''

  const { action, station, isPressedMore } = working

  return isPressedMore && AT_IT[action] !== ASKING
    ? STILL_CHECKING
    : AT_IT[action](station)
}

/** Of another press meanwhile, for it not to seem taken. */
const STILL_CHECKING = 'Still checking. Press again when done.'

const ASKING = () => 'Asking Claude…'

/** Each is named, for a new one not to pass as another. */
const AT_IT: Record<PressAction, (station: Station) => string> = {
  // Its screens are looked at in a browser.
  approve: station =>
    station === 'design'
      ? 'Checking the design. This can take a while…'
      : 'Checking the brief…',
  accept: () => 'Keeping these files…',
  fix: ASKING,
  undo: ASKING,
  again: ASKING,
  change: ASKING,
  variants: ASKING,
  check: ASKING,
  missing: ASKING,
  browser: ASKING,
  use: () => 'Putting your choice in place and checking the design…',
  token: () => 'Checking the design with the new value…',
  finding: ASKING,
  findings: ASKING,
  critique: ASKING,
}

function stateOf(
  { status, station: current }: Line,
  station: Station,
  lapse: Lapse | undefined,
  isAtIt: boolean,
): string {
  switch (status[station]) {
    case 'approved':
      return 'approved'
    case 'done':
      return 'done'
    case 'ready':
      return lapse ? 'ready, approve again' : 'ready'
    case 'working':
      // The app is built in Claude's turns, and nothing is until one runs.
      return station === 'build' && !isAtIt ? 'next' : 'in progress'
    case 'waiting':
      return NOT_YET.includes(station) && station !== current
        ? 'not available yet'
        : 'waiting'
  }
}

export function rowsOfLine({
  kept: { line, lapse },
  screens,
  isRunning,
  going,
}: Shown): Row[] {
  const at = STATIONS.indexOf(line.station)
  const isAtIt = isRunning && going?.is !== 'asked'

  return STATIONS.map((station, index) => {
    const isReached = ['ready', 'approved'].includes(line.status[station])

    return {
      station,
      mark: index < at ? '✓' : index === at ? '▶' : ' ',
      state: stateOf(line, station, lapse, isAtIt),
      ...(station === 'design' &&
        isReached && {
          has: `${screens} ${screens === 1 ? 'screen' : 'screens'} · system v${line.systemVersion}`,
        }),
    }
  })
}
