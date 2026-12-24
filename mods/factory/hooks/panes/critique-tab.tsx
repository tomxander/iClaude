/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { EngineInterface, RenderElement } from 'claude-code'

import type { Critique, Finding } from '../../types'
import { oneLine } from '../guide/unseen'
import { AREAS } from '../line/hand-off'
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
const SINCE = 'The design has changed since this critique.'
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
const WORDS = ['', 'fails', 'weak', 'fair', 'good', 'excellent']

const MOST = 5

const marksOf = (score: number) =>
  '●'.repeat(score) + '○'.repeat(MOST - score)

/** Longer than any finding is worth reading. */
const LONGEST = 1000

const WHOLE = 'the whole design'

/** The columns of the scores, and those from which both stand side by side. */
const SCORES_WIDTH = 42
const BESIDE = 110

type About = {
  screens: string[]
  isStale: boolean
  isJudging: boolean
  isOpen: boolean // the design is still to be approved
  isShort: boolean
  columns: number
}

/** Whether the design changed since it was judged, by whoever's hand. */
export async function isStale(
  $: EngineInterface,
  home: string,
  critique: Critique | null | undefined,
  systemVersion: number,
  sums?: Sums,
): Promise<boolean> {
  if (!critique) return false
  if (critique.print === undefined) return critique.systemVersion < systemVersion

  return critique.print !== (await fingerprint($, home, 'design', sums))
}

/** The findings by area, the one named first being the first. */
const byArea = (findings: Finding[]) =>
  [...new Set(findings.map(({ area }) => area))].map(area => ({
    area,
    of: findings.flatMap((finding, at) =>
      finding.area === area ? [{ finding, at }] : [],
    ),
  }))

/**
 * What a critic made of the design. `fix` is there where Claude can be asked
 * to mend what it found.
 */
export function critiqueTab(
  $: EngineInterface,
  { Box, Text, Button }: Kit,
  critique: Critique | null | undefined,
  { screens, isStale, isJudging, isOpen, isShort, columns }: About,
  fix?: (finding: Finding) => Promise<unknown>,
): { drawn: RenderElement; rows: number } {
  const kit = { Box, Text, Button } as Kit
  const air = isShort ? 0 : 1
  const judging = isJudging && <Text>{JUDGING}</Text>

  if (!critique) {
    const text = isOpen ? WHAT_IT_IS : NONE_PAST

    return {
      rows: rowsOf(isJudging ? JUDGING : text, columns) + (isOpen ? 1 + air : 0),
      drawn: (
        <Box flexDirection="column" rowGap={air}>
          {judging || <Text>{text}</Text>}
          {isOpen && <Text dimColor>{ADVICE}</Text>}
        </Box>
      ),
    }
  }

  const { scores, findings } = critique
  const isBeside = columns >= BESIDE
  const width = isBeside ? columns - SCORES_WIDTH - 4 : columns
  const board = (
    <Box flexDirection="column" flexShrink={0}>
      {AREAS.map(area => (
        <Box columnGap={2}>
          <Box width={13} flexShrink={0}>
            <Text>{TITLES[area]}</Text>
          </Box>
          <Box width={8} flexShrink={0}>
            <Text>{marksOf(scores[area])}</Text>
          </Box>
          <Box width={6} flexShrink={0}>
            <Text>{`${scores[area]} of ${MOST}`}</Text>
          </Box>
          <Box flexShrink={1}>
            <Text dimColor wrap="end">
              {WORDS[scores[area]]}
            </Text>
          </Box>
        </Box>
      ))}
    </Box>
  )

  let found = 0
  const list = byArea(findings).map(({ area, of }) => {
    found += 1 + air

    return (
      <Box flexDirection="column" rowGap={air}>
        <Text weight="bold">{TITLES[area]}</Text>
        {of.map(({ finding, at }) => {
          const { screen } = finding
          const text = oneLine(finding.text, LONGEST).replaceAll('`', '')
          const isGone = screen !== undefined && !screens.includes(screen)

          found += 1 + rowsOf(text, width - 2) + air

          return (
            <Box flexDirection="column" paddingLeft={2}>
              <Box justifyContent="space-between" columnGap={2} alignItems="center">
                {screen === undefined || isGone ? (
                  <Text dimColor wrap="end">
                    {screen === undefined
                      ? WHOLE
                      : `${oneLine(screen, 40)} is gone`}
                  </Text>
                ) : (
                  <Button
                    key={`at-${at}`}
                    plain
                    label={`${screen} ›`}
                    onPress={() => look($, { tab: 'screens', screen })}
                  />
                )}
                {fix && !isGone && (
                  <Box flexShrink={0}>
                    <Button
                      key={`fix-${at}`}
                      label="Fix"
                      onPress={() => fix(finding)}
                    />
                  </Box>
                )}
              </Box>
              <Text>{text}</Text>
            </Box>
          )
        })}
      </Box>
    )
  })
  const findingsDrawn = (
    <Box flexDirection="column" rowGap={air} flexShrink={1}>
      {list.length > 0 ? list : <Text>{NOTHING_FOUND}</Text>}
    </Box>
  )

  return {
    rows:
      (isJudging ? 1 + air : 0) +
      (isStale ? 1 + air : 0) +
      1 +
      air +
      (isBeside
        ? Math.max(AREAS.length, found)
        : AREAS.length + air + Math.max(1, found)),
    drawn: (
      <Box flexDirection="column" rowGap={air}>
        {judging}
        {isStale && !isJudging && marked(kit, <Text>{SINCE}</Text>)}
        <Text dimColor>{ADVICE}</Text>
        {isBeside ? (
          <Box columnGap={4}>
            <Box width={SCORES_WIDTH} flexShrink={0}>
              {board}
            </Box>
            {findingsDrawn}
          </Box>
        ) : (
          board
        )}
        {!isBeside && findingsDrawn}
      </Box>
    ),
  }
}

/** The same in words, for where no pane can be shown. */
export function critiqueInText(
  critique: Critique | null | undefined,
  { isStale, isOpen }: Pick<About, 'isStale' | 'isOpen'>,
): string {
  if (!critique) {
    return isOpen
      ? `There is no critique here yet. To have one, tell Claude: run a critique of the design. ${ADVICE}`
      : NONE_PAST
  }

  return [
    ...(isStale ? [SINCE] : []),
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
    '',
    ADVICE,
  ].join('\n')
}
