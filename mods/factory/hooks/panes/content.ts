import type { Going, Line, Outcome, Pressed, Station, Strays } from '../../types'
import { HOW_TO_LOOK } from '../guide/text'
import {
  GO_ON,
  cantYet,
  countOf,
  howToGoOn,
  notFinished,
  straysTold,
} from '../line/act'
import { LAPSED, LOOK_FIRST, TO_REOPEN, WHERE_TO_LOOK } from '../line/command'
import type { Kept, Lapse } from '../line/keep'
import { STATIONS, TITLES, isApprovable } from '../line/moves'
import { markOf } from './press'

/** What the pane draws from. */
export type Shown = {
  kept: Kept & { kind: 'line' }
  screens: number
  strays: Strays
  unchecked: string | undefined
  pressed: Pressed | undefined
  isRunning: boolean // whether Claude is at work
  going: Going | undefined // what Claude was last asked here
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
  isTrouble: boolean // the heading is marked as a warning
  body: Item[][] // in parts, the first being the one to read first
  buttons: { press: Press; label: string; isMain?: true }[] // in order
  hint?: string // the command, for where no button can be pressed
}

/** Claude builds in its turns, and nothing sets it going by itself. */
const TO_BUILD = `To have Claude build the app, type: ${GO_ON}`

const NOT_STARTED = 'Claude did not start'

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
function answerIn(shown: Shown): Omit<Outcome, 'short'> | undefined {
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
    default:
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
 * `isStudio` is for the pane where they look at the design as they read it.
 */
export function contentOf(
  shown: Shown,
  isShort: boolean,
  isStudio = false,
): Content {
  const { kept, strays, unchecked, isRunning, going } = shown
  const { line, lapse } = kept
  const { station } = line
  const answer = answerIn(shown)
  const said: Item[][] =
    answer?.is === 'done'
      ? [[{ text: answer.text }]]
      : answer?.is === 'failed'
        ? [[{ text: answer.text, isWarning: true }]]
        : []
  const plain = { isTrouble: false, buttons: [] }
  const missed = going?.is === 'missed' ? going.what : undefined
  const studio =
    !isStudio && station === 'design' && shown.screens > 0
      ? [{ press: 'studio' as const, label: 'Open studio' }]
      : []
  const missedItem: Item[] =
    going && missed
      ? [{ text: `${NOT_STARTED}. Type: ${going.typed}`, isWarning: true }]
      : []

  if (missed === 'station' && !isReady(shown) && !isHeldBack(shown)) {
    return {
      heading: NOT_STARTED,
      isTrouble: true,
      body: [],
      buttons: [{ press: 'again', label: 'Have Claude go on', isMain: true }],
      hint: `Or type: ${GO_ON}`,
    }
  }

  if (!isApprovable(station)) {
    const isNext = station === 'build' && !isRunning && going?.is !== 'asked'

    return {
      ...plain,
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
        ...(isNext
          ? [[{ text: isShort ? `Type: ${GO_ON}` : TO_BUILD }]]
          : []),
        [{ text: TO_REOPEN }],
      ],
    }
  }

  const goOn = howToGoOn(station).map(text => ({ text }))

  if (isHeldBack(shown)) {
    const isUndoing = answer?.is === 'undoing' && missed !== 'undo'

    return {
      heading: isUndoing
        ? 'Claude is undoing its changes'
        : 'App files changed too early',
      isTrouble: !isUndoing,
      body: [
        ...(missed === undefined || missed === 'fix' ? [] : [missedItem]),
        strayItems(strays.paths),
        ...(answer?.is === 'refused'
          ? [[{ text: answer.text, isWarning: true as const }]]
          : []),
        ...(isReady(shown) ? [] : [goOn]),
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

  const tooMany: Item[][] = strays.isWatchOff
    ? [[{ text: straysTold(strays), isWarning: true }]]
    : []

  const approve = { press: 'approve' as const, label: `Approve the ${station}` }
  const notes: Item[][] = [
    ...tooMany,
    ...(unchecked === undefined ? [] : [[{ text: unchecked, isWarning: true as const }]]),
  ]

  // The reasons stand again where Claude did not start on them.
  switch (answer?.is === 'fixing' && missed === 'fix' ? 'unfit' : answer?.is) {
    case 'fixing':
      return {
        ...plain,
        heading: `Claude is fixing the ${station}`,
        body: [[{ text: 'It tells you when to look again.' }]],
        buttons: studio,
      }
    case 'unfit':
      return {
        heading: cantYet(`The ${station}`),
        isTrouble: true,
        body: [
          ...(missed === 'fix' ? [missedItem] : []),
          some(
            (answer?.problems ?? []).map((problem, at) => ({
              text: `${at + 1}. ${problem}`,
            })),
            'to fix',
          ),
          ...notes,
        ],
        buttons: [
          { press: 'fix', label: 'Have Claude fix this', isMain: true },
          ...(isReady(shown) ? [approve] : []),
          ...studio,
        ],
      }
    case 'soon':
    case 'refused':
      return {
        heading: `The ${station} is not approved yet`,
        isTrouble: true,
        body: [[{ text: answer!.text }], ...notes],
        buttons: [approve, ...studio],
      }
  }

  if (!isReady(shown)) {
    const isAsked = answer?.is === 'asked' && missed === undefined
    // Claude stopped with the design unfinished, or never began.
    const isLeft = !isRunning && !isAsked && going?.is !== 'asked'

    return {
      ...plain,
      heading: isAsked
        ? answer.text
        : missedItem.length > 0
          ? NOT_STARTED
          : isRunning && isStudio
            ? `Claude is at work on the ${station}`
            : notFinished(station),
      isTrouble: missedItem.length > 0,
      body: isAsked
        ? [[{ text: 'It tells you when to look again.' }], ...tooMany]
        : isStudio
          ? [
              ...said,
              ...(going && missed ? [[{ text: `Or type: ${going.typed}` }]] : []),
              ...tooMany,
            ]
          : isShort
            ? [goOn, ...said, ...tooMany]
            : [...said, goOn, ...tooMany],
      buttons:
        isStudio && isLeft
          ? [{ press: 'check', label: 'Have Claude finish it' }]
          : studio,
      ...(isStudio && { hint: 'To change something, tell Claude what.' }),
    }
  }

  const why: Item[] = lapse ? [{ text: LAPSED[lapse] }] : []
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

  return {
    ...plain,
    heading: lapse
      ? `The ${station} needs your approval again`
      : `The ${station} is ready for you`,
    body: isShort
      ? [look, ...notes, why, ...said]
      : [...said, ...notes, [...why, ...look]],
    buttons: [{ ...approve, isMain: true }, ...studio],
    hint: 'Or type /factory approve. To change something, tell Claude what.',
  }
}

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
  switch (working?.action) {
    case 'accept':
      return 'Keeping these files…'
    case 'fix':
    case 'undo':
    case 'again':
    case 'change':
    case 'variants':
    case 'check':
      return 'Asking Claude…'
    case 'use':
      return 'Changing the screen and checking the design…'
    default:
      // Its screens are looked at in a browser.
      return working?.station === 'design'
        ? 'Checking the design. This can take a while…'
        : 'Checking the brief…'
  }
}

function stateOf(
  { status, station: current }: Line,
  station: Station,
  lapse: Lapse | undefined,
): string {
  switch (status[station]) {
    case 'approved':
      return 'approved'
    case 'done':
      return 'done'
    case 'ready':
      return lapse ? 'ready, approve again' : 'ready'
    case 'working':
      return 'in progress'
    case 'waiting':
      return NOT_YET.includes(station) && station !== current
        ? 'not available yet'
        : 'waiting'
  }
}

export function rowsOfLine({ kept: { line, lapse }, screens }: Shown): Row[] {
  const at = STATIONS.indexOf(line.station)

  return STATIONS.map((station, index) => {
    const isReached = ['ready', 'approved'].includes(line.status[station])

    return {
      station,
      mark: index < at ? '✓' : index === at ? '▶' : ' ',
      state: stateOf(line, station, lapse),
      ...(station === 'design' &&
        isReached && {
          has: `${screens} ${screens === 1 ? 'screen' : 'screens'} · system v${line.systemVersion}`,
        }),
    }
  })
}
