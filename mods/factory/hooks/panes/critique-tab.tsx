/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { EngineInterface, RenderElement } from 'claude-code'

import type { Critique, Finding, Judging } from '../../types'
import { oneLine } from '../guide/unseen'
import { AREAS } from '../line/critique'
import { fingerprint } from '../line/keep'
import type { Sums } from '../line/keep'
import { rowsOf } from './fold'
import { marked } from './parts'
import type { Kit } from './parts'
import { look } from './view'

const ADVICE = 'Advice only: approving is up to you.'
const WHAT_IT_IS =
  'Claude looks at the design with fresh eyes: it scores seven areas from 1 to 5, from hierarchy to flow, and names what to change on which screen. It changes nothing by itself and takes a few minutes.'
const NONE_PAST = 'There is no critique here to look at.'
const JUDGING = 'Claude is judging the design. It takes a few minutes.'
const NEXT = 'Claude judges the design once it is done with what it is at.'
const SINCE = 'The design has changed since this critique.'
const BEFORE = 'Before the last change'
const HOUR = 3_600_000

/** How old it is, once that says something: `3 hours old`. */
export function ageOf({ at }: Critique, now: number): string {
  const hours = at === undefined ? 0 : Math.floor((now - at) / HOUR)

  if (hours < 1) return ''

  const [count, unit] =
    hours < 48 ? [hours, 'hour'] : [Math.floor(hours / 24), 'day']

  return `${count} ${unit}${count === 1 ? '' : 's'} old`
}

const NOTHING_FOUND = 'It found nothing to change.'

const TITLES: Record<Finding['area'], string> = {
  hierarchy: 'Hierarchy',
  spacing: 'Spacing',
  type: 'Type',
  colour: 'Colour',
  consistency: 'Consistency',
  accessibility: 'Accessibility',
  flow: 'Flow',
}

/** What each score says, in a word. */
const WORDS = ['', 'poor', 'weak', 'fair', 'good', 'excellent']

const MOST = 5

/** Up to this a score is marked: it is where to begin. */
const LOW = 2

const marksOf = (score: number) =>
  '●'.repeat(score) + '○'.repeat(MOST - score)

/** Longer than any finding is worth reading. */
const LONGEST = 1000

const WHOLE = 'the whole design'

/** The columns of the scores, and those from which both stand side by side. */
const SCORES_WIDTH = 44
const BESIDE = 110

/** With fewer rows the scores would fill them, so what was found goes first. */
const TALL = 30

/** A finding's own Fix is not to be looked for across a wide pane. */
const WIDEST = 96

type About = {
  screens: string[]
  isStale: boolean
  judging: Judging | undefined
  isRunning: boolean
  isOpen: boolean // the design is still to be approved
  isTerminal: boolean
  isShort: boolean
  columns: number
  rows: number
  now: number
}

/** Whether the design changed since it was judged, by whoever's hand. */
export async function isStale(
  $: EngineInterface,
  home: string,
  critique: Critique | undefined,
  systemVersion: number,
  sums?: Sums,
): Promise<boolean> {
  if (!critique) return false
  if (critique.print === undefined) return critique.systemVersion < systemVersion

  return critique.print !== (await fingerprint($, home, 'design', sums))
}

const counted = ({ length }: Finding[]) =>
  `${length} ${length === 1 ? 'finding' : 'findings'}`

/**
 * All the scores in one row: the lowest, which are what there is to do. `aged`
 * goes first where nothing else says it before the findings.
 */
function summedUp({ scores, findings }: Critique, aged = ''): string {
  const sorted = [...AREAS].sort((one, other) => scores[one] - scores[other])
  const low = sorted.filter(area => scores[area] <= LOW)
  const named = (low.length > 0 ? low : sorted.slice(0, 1)).slice(0, 2)
  const areas = named.map(area => `${TITLES[area]} ${scores[area]}/${MOST}`).join(', ')
  const more = low.length > named.length ? ` and ${low.length - named.length} more` : ''

  const weakest = `${low.length > 0 ? 'Weakest' : 'Lowest'}: ${areas}${more}`

  // Cut at its end, it still says of what design it is, and how much there is.
  return aged === ''
    ? `${weakest} · ${counted(findings)}`
    : `${aged} · ${counted(findings)} · ${weakest}`
}

/** The same in a few words, for a row with more in it. */
const agedShort = (critique: Critique, isStale: boolean, now: number) =>
  isStale ? BEFORE : ageOf(critique, now)

/** That it is of an earlier design, or old; `''` where it is neither. */
function agedText(critique: Critique, isStale: boolean, now: number): string {
  const age = ageOf(critique, now)

  if (isStale) return `${SINCE}${age && ` It is ${age}.`}`

  return age && `This critique is ${age}.`
}

/**
 * What a critic made of the design, its findings in the order it gave them, the
 * worst first. `fix` is there where Claude can be asked to mend one.
 */
export function critiqueTab(
  $: EngineInterface,
  { Box, Text, Button }: Kit,
  critique: Critique | undefined,
  about: About,
  fix?: (finding: Finding) => Promise<unknown>,
): { drawn: RenderElement; rows: number } {
  const { screens, judging, isRunning, isOpen, isShort, columns } = about
  const kit = { Box, Text, Button } as Kit
  const air = isShort ? 0 : 1
  const running =
    judging && (judging.is === 'asked' && isRunning ? NEXT : JUDGING)

  if (!critique) {
    const text = running ?? (isOpen ? WHAT_IT_IS : NONE_PAST)

    return {
      rows: rowsOf(text, columns) + (isOpen ? 1 + air : 0),
      drawn: (
        <Box flexDirection="column" rowGap={air}>
          <Text>{text}</Text>
          {isOpen && <Text dimColor>{ADVICE}</Text>}
        </Box>
      ),
    }
  }

  const { scores, findings } = critique
  const isBeside = columns >= BESIDE
  const isFoundFirst = !isBeside && about.rows < TALL
  const width = Math.min(
    isBeside ? columns - SCORES_WIDTH - 4 : columns,
    WIDEST,
  )
  const board = (
    <Box flexDirection="column" flexShrink={0}>
      {AREAS.map(area => {
        const isLow = scores[area] <= LOW
        const look = isLow ? { color: 'warning' as const } : {}

        return (
          <Box columnGap={2}>
            <Box width={1} flexShrink={0}>
              <Text weight="bold" {...look}>
                {isLow ? '!' : ' '}
              </Text>
            </Box>
            <Box width={13} flexShrink={0}>
              <Text weight={isLow ? 'bold' : 'regular'}>{TITLES[area]}</Text>
            </Box>
            {/* Where letters differ in width a mark takes more than a cell. */}
            <Box width={about.isTerminal ? 5 : 7} flexShrink={0}>
              <Text {...look}>{marksOf(scores[area])}</Text>
            </Box>
            <Box width={6} flexShrink={0}>
              <Text>{`${scores[area]} of ${MOST}`}</Text>
            </Box>
            <Box flexShrink={1}>
              <Text dimColor={!isLow} weight={isLow ? 'bold' : 'regular'} wrap="end">
                {WORDS[scores[area]]}
              </Text>
            </Box>
          </Box>
        )
      })}
    </Box>
  )

  let found = 0
  const list = findings.map((finding, at) => {
    const { screen, area } = finding
    const text = oneLine(finding.text, LONGEST).replaceAll('`', '')
    const isGone = screen !== undefined && !screens.includes(screen)

    found += 1 + rowsOf(text, width) + air

    return (
      <Box flexDirection="column">
        <Box justifyContent="space-between" columnGap={2} alignItems="center">
          <Box columnGap={1} flexShrink={1}>
            {screen === undefined || isGone ? (
              <Text weight="bold" wrap="end">
                {screen === undefined ? WHOLE : `${oneLine(screen, 40)} is gone`}
              </Text>
            ) : (
              <Button
                key={`at-${at}`}
                plain
                label={`${screen} ›`}
                onPress={() => look($, { tab: 'screens', screen })}
              />
            )}
            <Text dimColor wrap="end">{`· ${TITLES[area]}`}</Text>
          </Box>
          {fix && !isGone && (
            <Box flexShrink={0}>
              <Button key={`fix-${at}`} label="Fix" onPress={() => fix(finding)} />
            </Box>
          )}
        </Box>
        <Text>{text}</Text>
      </Box>
    )
  })
  const findingsDrawn = (
    <Box
      flexDirection="column"
      rowGap={air}
      flexShrink={1}
      {...(columns > WIDEST && { width })}
    >
      {list.length > 0 ? list : <Text>{NOTHING_FOUND}</Text>}
    </Box>
  )
  const aged = agedText(critique, about.isStale, about.now)
  // In the fewest rows it would take the place of the first finding.
  const isAgedBelow = isFoundFirst && isShort && !running
  const agedDrawn =
    aged !== '' &&
    !running &&
    (about.isStale ? (
      marked(kit, <Text wrap={isShort ? 'end' : 'wrap'}>{aged}</Text>)
    ) : (
      <Text dimColor>{aged}</Text>
    ))

  return {
    rows:
      (running ? rowsOf(running, columns) + air : 0) +
      (agedDrawn ? (isShort ? 1 : rowsOf(aged, columns - 2)) + air : 0) +
      (isOpen ? 1 + air : 0) +
      (isBeside
        ? Math.max(AREAS.length, found)
        : AREAS.length + air + Math.max(1, found) + (isFoundFirst ? 1 + air : 0)),
    drawn: (
      <Box flexDirection="column" rowGap={air}>
        {running !== undefined && <Text>{running}</Text>}
        {isFoundFirst && (
          <Text weight="bold" wrap="end">
            {summedUp(
              critique,
              isAgedBelow
                ? agedShort(critique, about.isStale, about.now)
                : undefined,
            )}
          </Text>
        )}
        {!isAgedBelow && agedDrawn}
        {!isFoundFirst && isOpen && <Text dimColor>{ADVICE}</Text>}
        {isBeside ? (
          <Box columnGap={4}>
            <Box width={SCORES_WIDTH} flexShrink={0}>
              {board}
            </Box>
            {findingsDrawn}
          </Box>
        ) : isFoundFirst ? (
          findingsDrawn
        ) : (
          board
        )}
        {isAgedBelow && agedDrawn}
        {!isBeside && (isFoundFirst ? board : findingsDrawn)}
        {isFoundFirst && isOpen && <Text dimColor>{ADVICE}</Text>}
      </Box>
    ),
  }
}

/** The same in words, for where no pane can be shown. */
export function critiqueInText(
  critique: Critique | undefined,
  { isStale, isOpen, now }: Pick<About, 'isStale' | 'isOpen' | 'now'>,
): string {
  if (!critique) {
    return isOpen
      ? `There is no critique here yet. To have one, tell Claude: run a critique of the design. ${ADVICE}`
      : NONE_PAST
  }

  return [
    ...[agedText(critique, isStale, now)].filter(Boolean),
    ...AREAS.map(
      area =>
        `${TITLES[area]}: ${critique.scores[area]} of ${MOST}, ${WORDS[critique.scores[area]]}`,
    ),
    '',
    ...critique.findings.map(
      ({ area, screen, text }) =>
        `${TITLES[area]}, ${screen === undefined ? WHOLE : oneLine(screen, 40)}: ${oneLine(text, LONGEST)}`,
    ),
    ...(critique.findings.length === 0 ? [NOTHING_FOUND] : []),
    ...(isOpen ? ['', ADVICE] : []),
  ].join('\n')
}
