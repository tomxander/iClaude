import { describe, expect, test } from 'claude-code/testing'

import { STILL_ASKING } from '../../hooks/line/act'
import { atWork, changeDesign } from '../../hooks/line/change-design'
import { noteAsked } from '../../hooks/line/going'
import { readLine } from '../../hooks/line/keep'
import { engineOver } from '../fixtures/files'
import { GOOD } from '../fixtures/design'
import { designReady, projectAt } from '../fixtures/lines'

describe('taking a design back to work', () => {
  const place = { home: '/work', here: '/work' } as never
  const seen = { station: 'design', systemVersion: 1 } as const
  const ready = async () => {
    const { files, store } = await projectAt(designReady(), GOOD)

    return engineOver(files, new Map(Object.entries(store)))
  }
  const statusOf = async ($: Awaited<ReturnType<typeof ready>>) => {
    const kept = await readLine($, place)

    return kept.kind === 'line' ? kept.line.status.design : kept.kind
  }

  test('it is at work then', async () => {
    const $ = await ready()
    expect('kept' in (await atWork($, place, seen))).toBe(true)
    expect(await statusOf($)).toBe('working')
  })

  test('not while an earlier request waits, and the line stays', async () => {
    const $ = await ready()
    await noteAsked($, 'design', {
      what: 'wish',
      typed: 'make the change I asked for',
      wish: { what: 'your change', doing: 'Claude is changing it', sent: 'x' },
    })
    expect(await atWork($, place, seen)).toEqual({ refused: STILL_ASKING })
    expect(await statusOf($)).toBe('ready')
  })
})

describe('a change of the factory’s own while Claude is asked for one', () => {
  test('is refused in words that fit any change, or in its own', async () => {
    const { files, store } = await projectAt(designReady(), GOOD)
    const $ = engineOver(files, new Map(Object.entries(store)))
    const place = { home: '/work', here: '/work' } as never
    const change = {
      make: async () => undefined,
      now: 'Done.',
      before: 'It is as it was',
    }
    await noteAsked($, 'design', {
      what: 'wish',
      typed: 'x',
      wish: { what: 'your change', doing: 'Claude is changing it', sent: 'x' },
    })
    const seen = { station: 'design', systemVersion: 1 } as const

    expect(await changeDesign($, place, seen, change)).toEqual({
      is: 'failed',
      text: 'Claude is at work on the design. Try again once it is done.',
    })
    expect(
      await changeDesign($, place, seen, { ...change, busy: 'Not now.' }),
    ).toEqual({ is: 'failed', text: 'Not now.' })
  })
})
