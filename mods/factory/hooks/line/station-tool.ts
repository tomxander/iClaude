import type { EngineInterface } from 'claude-code'

import { TOOL_DESCRIPTION } from '../guide/text'
import { AREAS, MOST_FINDINGS } from './critique'

export const ACTIONS = ['ready', 'revise', 'critique'] as const

export const TOOL_INPUT = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: ACTIONS },
    critique: {
      type: 'object',
      description:
        'For "critique" alone: what factory:design-critic answered, unchanged.',
      properties: {
        scores: {
          type: 'object',
          properties: Object.fromEntries(
            AREAS.map(area => [
              area,
              { type: 'integer', minimum: 1, maximum: 5 },
            ]),
          ),
          required: AREAS,
          additionalProperties: false,
        },
        findings: {
          type: 'array',
          maxItems: MOST_FINDINGS,
          items: {
            type: 'object',
            properties: {
              area: { type: 'string', enum: AREAS },
              screen: {
                type: 'string',
                description: 'A mockup in design/screens/, without .html.',
              },
              text: { type: 'string' },
            },
            required: ['area', 'text'],
          },
        },
      },
      required: ['scores', 'findings'],
    },
  },
  required: ['action'],
}

const KEY = { plugin: 'factory', key: 'tool' } as const

/**
 * Has the station tool on the session's list while the project has a line, and
 * off it where it has none: a project without a line is to have nothing of the
 * factory's but its two commands. It is on the list from the next prompt on,
 * so this comes before the prompt that sets Claude going on a new line. With
 * `isAnew`, as a session starts, what was noted of it before counts for
 * nothing.
 */
export async function offerTool(
  $: EngineInterface,
  isThere: boolean,
  isAnew = false,
): Promise<void> {
  const { value: isOn = false } = await $.state.get(KEY)

  if (isThere === isOn && !(isAnew && isThere)) return

  // Its name in the list, not behind a search: Claude is told to call it.
  const { dispose } = await $.tool.register({
    name: 'station',
    description: TOOL_DESCRIPTION,
    inputSchema: TOOL_INPUT,
    isDeferred: false,
  })

  // Only the answer of a registration takes it off again.
  if (!isThere) await dispose()
  await $.state.set(KEY, isThere)
}
