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
              title: {
                type: 'string',
                description: 'The problem in at most five words.',
              },
              part: {
                type: 'string',
                description:
                  'The words on the part it is about, as the mockup has them.',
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
 * Has the station tool in the list Claude reads while the project has a line,
 * and behind the search for tools where it has none: there a session carries
 * no more of the factory than a name. It is not taken away without a line and
 * given with one, because a tool is on the list only from the prompt after it
 * was put there, and the turn that starts a line has to be able to call it:
 * what is behind the search it can load, what is not there it can't. With
 * `isAnew`, as a session starts, what was noted of it before counts for
 * nothing.
 */
export async function offerTool(
  $: EngineInterface,
  isThere: boolean,
  isAnew = false,
): Promise<void> {
  const { value: isListed } = await $.state.get(KEY)

  if (isThere === isListed && !isAnew) return

  // One of the same name takes the place of the one before.
  await $.tool.register({
    name: 'station',
    description: TOOL_DESCRIPTION,
    inputSchema: TOOL_INPUT,
    isDeferred: !isThere,
  })
  await $.state.set(KEY, isThere)
}
