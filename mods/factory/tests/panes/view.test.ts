import { describe, expect, test } from 'claude-code/testing'

import { look } from '../../hooks/panes/view'
import { engineOver } from '../fixtures/files'

/** What the studio asks of its pane, in order. */
async function asked(change: Parameters<typeof look>[1]) {
  const calls: string[] = []
  const $ = {
    ...engineOver({}),
    ui: {
      focus: async ({ requestId, key }: { requestId: string; key: string }) => {
        calls.push(`focus ${requestId} ${key}`)

        return { deny: 'it has not the keys' }
      },
      scroll: async (to: { in: string; to: string }) => {
        calls.push(`scroll ${to.in} ${to.to}`)

        return {}
      },
    },
  } as never
  await look($, change)

  return calls
}

describe('another tab or part begins at its top', () => {
  // A pane that has the keys gives them to something in its middle where what
  // had them is gone, and scrolls there: so they are put on what was pressed.
  for (const [change, key] of [
    [{ tab: 'critique' }, 'tab-critique'],
    [{ tab: 'system' }, 'tab-system'],
    [{ part: 'shape' }, 'part-shape'],
    [{ tab: 'system', part: 'type' }, 'part-type'],
  ] as const) {
    test(`the keys go to ${key} first, then it is scrolled`, async () => {
      expect(await asked(change)).toEqual([
        `focus studio ${key}`,
        'scroll studio start',
      ])
    })
  }

  test('what stays in its place is left alone', async () => {
    expect(await asked({ state: 'empty' })).toEqual([])
    expect(await asked({ editing: null })).toEqual([])
  })
})
