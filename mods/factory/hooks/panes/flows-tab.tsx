/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { EngineInterface, RenderElement } from 'claude-code'

import type { StateName } from '../../types'
import { statesOf } from '../checks/design-checks'
import { parseFlows } from '../docs/flows'
import type { Step } from '../docs/flows'
import { plain } from '../guide/unseen'
import { rowsOf } from './fold'
import type { Kit } from './parts'
import { look } from './view'

const NONE = 'No flows yet. Claude writes them first, one for each job of the brief.'

const labelOf = ({ screen, state }: Step) =>
  state === 'default' ? screen : `${screen} · ${state}`

/** The states each of these screens has; none for one that is not there. */
async function statesBy(
  $: EngineInterface,
  home: string,
  screens: string[],
): Promise<Map<string, StateName[]>> {
  const states = new Map<string, StateName[]>()

  for (const screen of new Set(screens)) {
    // The names are of the form a mockup's may have: `parseFlows` sees to it.
    const html = await $.fs
      .read(`${home}/.factory/design/screens/${screen}.html`)
      .catch(() => '')

    states.set(screen, statesOf(html))
  }

  return states
}

/** Each job as the screens a person goes through, to open one from there. */
export async function flowsTab(
  $: EngineInterface,
  { Box, Text, Button }: Kit,
  home: string,
  { isShort, columns }: { isShort: boolean; columns: number },
): Promise<{ drawn: RenderElement; rows: number }> {
  const text = await $.fs
    .read(`${home}/.factory/design/flows.md`)
    .catch(() => '')
  const { flows } = parseFlows(text)

  if (flows.length === 0) return { drawn: <Text dimColor>{NONE}</Text>, rows: 2 }

  const states = await statesBy(
    $,
    home,
    flows.flatMap(({ steps }) => steps.map(({ screen }) => screen)),
  )

  const rows = flows.reduce(
    (sum, { steps }) =>
      sum +
      2 +
      steps.reduce(
        (each, step) =>
          each + rowsOf(`${step.text}  ${labelOf(step)}  missing`, columns - 4),
        0,
      ),
    0,
  )
  const drawn = (
    <Box flexDirection="column" rowGap={isShort ? 0 : 1}>
      {flows.map(({ job, steps }, of) => (
        <Box flexDirection="column">
          <Text weight="bold">{plain(job)}</Text>
          {steps.map((step, at) => (
            <Box columnGap={1}>
              <Box width={3} flexShrink={0}>
                <Text dimColor>{`${at + 1}.`}</Text>
              </Box>
              <Box columnGap={2} flexWrap="wrap" flexShrink={1}>
                {states.get(step.screen)?.includes(step.state) ? (
                  <Button
                    key={`step-${of}-${at}`}
                    plain
                    label={labelOf(step)}
                    onPress={() =>
                      look($, {
                        tab: 'screens',
                        screen: step.screen,
                        state: step.state,
                      })
                    }
                  />
                ) : (
                  <Text color="error">{`${labelOf(step)}  missing`}</Text>
                )}
                {step.text !== '' && <Text dimColor>{plain(step.text)}</Text>}
              </Box>
            </Box>
          ))}
        </Box>
      ))}
    </Box>
  )

  return { drawn, rows }
}
