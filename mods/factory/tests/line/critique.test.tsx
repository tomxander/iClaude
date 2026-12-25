import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

import type { Critique } from '../../types'
import { atBuild, designReady } from '../fixtures/lines'
import { endTurn, has, read, startSession, startTurn } from '../fixtures/pane'
import type { Mounted } from '../fixtures/pane'
import { factory, station } from '../fixtures/person'
import {
  TOKENS,
  atStudio,
  drawn,
  enter,
  mounted,
  settled,
  waits,
} from '../fixtures/studio'
import type { Table, World } from '../fixtures/studio'

const SCORES = { hierarchy: 3, spacing: 3, type: 3, colour: 3, consistency: 3, accessibility: 1, flow: 2 }
const FOUND = [{ area: 'type', screen: 'home', text: 'The total is too small.' }]
const JUDGING = 'Claude is judging the design'
const CHANGED = 'The design has changed since this critique.'
const wide = { bodyColumns: 80, bodyRows: 40 }

const judged = ($: Engine, findings: object[] = FOUND) =>
  station($, { action: 'critique', critique: { scores: SCORES, findings } })

/** Claude's agents, as Claude Code would run them. */
function agentsOn(on: On) {
  const running = new Set<string>()
  let count = 0

  on('agent.spawn', () => {
    const agentId = `agent-${++count}`
    running.add(agentId)

    return { agentId, model: 'm' } as never
  })
  on('agent.list', () => ({
    value: [...running].map(id => ({
      id, type: 'factory:design-critic', status: 'running', description: '',
    })) as never,
  }))

  return {
    /** Has the critic start in the turn that runs, or beside it. */
    starts: async ($: Engine, background = false) => {
      await (
        $.agent.spawn as unknown as (e: object) => Promise<unknown>
      )({
        tool_use_id: 't', prompt: 'judge', description: 'judge',
        subagentType: 'factory:design-critic', background,
      })

      return `agent-${count}`
    },
    ends: async ($: Engine, agentId: string) => {
      running.delete(agentId)
      await $.turn.complete({
        turnId: 'a1', agentId, answer: '', durationMs: 1, isAborted: false, reason: 'answer',
      } as never)
    },
  }
}

async function atCritique($: Engine, on: On, world: World = {}, line = designReady()) {
  const agents = agentsOn(on)
  const table = await atStudio(on, line, world)
  const ui = await mounted($, 'terminal', wide)
  await ui.press({ key: 'tab-critique' })

  return { table, ui, agents }
}

/** Has one asked for by the button, and its turn begun. */
async function running($: Engine, on: On, world?: World) {
  const all = await atCritique($, on, world)
  await all.ui.press({ key: 'critique' })
  await settled(all.table)
  await turnOf($, all.table.prompts.at(-1)!)

  return all
}

const turnOf = ($: Engine, text: string) => $.turn.start({ text, turnId: 't1' })

async function edited(ui: Mounted, table: Table, value: string) {
  await ui.press({ key: 'tab-system' })
  await ui.press({ key: 'value---color-ink' })
  await enter(ui, 'token', value)
  await settled(table)
  await ui.press({ key: 'tab-critique' })
}

describe('a critique that runs has a note of its own', () => {
  test('asked, begun, kept: it is judged from the press until it is kept', async ($, on) => {
    const { table, ui, agents } = await atCritique($, on)
    await ui.press({ key: 'critique' })
    await settled(table)
    expect(await read(ui)).toContain(JUDGING)
    await turnOf($, table.prompts[0]!)
    expect(await read(ui)).toContain(JUDGING)
    const critic = await agents.starts($)
    await agents.ends($, critic)
    expect(await read(ui)).toContain(JUDGING)
    await judged($)
    expect(await read(ui)).not.toContain(JUDGING)
    expect(table.judging()).toBeNull()
  })

  test('edited while it runs: it is still said to run, and is of the design before', async ($, on) => {
    const { table, ui } = await running($, on)
    await edited(ui, table, '#222')
    expect(table.line()?.systemVersion).toBe(designReady().systemVersion + 1)
    expect(await read(ui)).toContain(JUDGING)
    await judged($)
    await endTurn($)
    expect(await read(ui)).toContain(CHANGED)
  })

  test('edited before its agent starts: it is of the design as that agent has it', async ($, on) => {
    const { table, ui, agents } = await running($, on)
    await edited(ui, table, '#222')
    await agents.starts($)
    await judged($)
    await endTurn($)
    expect(await read(ui)).not.toContain(CHANGED)
  })

  test('edited and put back while it runs: it is of the design there is', async ($, on) => {
    const { table, ui } = await running($, on)
    await edited(ui, table, '#222')
    await edited(ui, table, '#111')
    await judged($)
    await endTurn($)
    expect(await read(ui)).not.toContain(CHANGED)
  })

  test('dropped: nothing runs, and it can be asked for again', async ($, on) => {
    const { table, ui } = await atCritique($, on, { drops: true })
    await ui.press({ key: 'critique' })
    await settled(table)
    expect(table.judging()).toBeNull()
    expect(await read(ui)).not.toContain(JUDGING)
    expect(await has(ui, 'critique')).toBe(true)
  })

  test('its turn over with nothing handed in: nothing runs', async ($, on) => {
    const { ui } = await running($, on)
    await endTurn($)
    expect(await read(ui)).not.toContain(JUDGING)
    expect(await has(ui, 'critique')).toBe(true)
  })

  test('handed in a turn later, after an edit: it is of the design that was judged', async ($, on) => {
    const { table, ui, agents } = await running($, on)
    await agents.ends($, await agents.starts($))
    await endTurn($)
    expect(await read(ui)).not.toContain(JUDGING)
    await edited(ui, table, '#222')
    await startTurn($)
    expect(await read(ui)).not.toContain(JUDGING)
    await judged($)
    await endTurn($)
    expect(await read(ui)).toContain(CHANGED)
  })

  test('the same of a critic beside the chat, with another turn between', async ($, on) => {
    const { table, ui, agents } = await running($, on)
    const critic = await agents.starts($, true)
    await endTurn($)
    await agents.ends($, critic)
    await startTurn($)
    await endTurn($)
    await edited(ui, table, '#222')
    await startTurn($)
    await judged($)
    await endTurn($)
    expect(await read(ui)).toContain(CHANGED)
    // It is taken once: the next is of the design as it is.
    await judged($)
    expect(await read(ui)).not.toContain(CHANGED)
  })

  test('one asked for after a lost one is of the design as it is then', async ($, on) => {
    const { table, ui, agents } = await running($, on)
    await agents.ends($, await agents.starts($))
    await endTurn($)
    await edited(ui, table, '#222')
    await ui.press({ key: 'critique' })
    await settled(table)
    await turnOf($, table.prompts.at(-1)!)
    await judged($)
    await endTurn($)
    expect(await read(ui)).not.toContain(CHANGED)
  })

  test('an unrelated turn, after or before, is no critique', async ($, on) => {
    const { table, ui } = await running($, on)
    await judged($)
    await endTurn($)
    await startTurn($)
    expect(await read(ui)).not.toContain(JUDGING)
    await endTurn($)

    // And one that goes before it neither begins it nor ends it.
    await ui.press({ key: 'critique' })
    await settled(table)
    await startTurn($)
    await endTurn($)
    expect(await read(ui)).toContain(JUDGING)
    await turnOf($, table.prompts.at(-1)!)
    await judged($)
    expect(await read(ui)).not.toContain(JUDGING)
  })

  test('the critic goes on beside the chat: until the turn that hears of it', async ($, on) => {
    const { table, ui, agents } = await running($, on)
    const critic = await agents.starts($, true)
    await endTurn($)
    expect(await read(ui)).toContain(JUDGING)
    await startTurn($)
    await endTurn($)
    expect(await read(ui)).toContain(JUDGING)
    await agents.ends($, critic)
    expect(await read(ui)).toContain(JUDGING)
    await edited(ui, table, '#222')
    await startTurn($)
    await judged($)
    await endTurn($)
    expect(await read(ui)).not.toContain(JUDGING)
    expect(await read(ui)).toContain(CHANGED)
  })

  test('nothing is heard of the critic: it is over after a while', async ($, on) => {
    const { table, ui, agents } = await running($, on)
    const critic = await agents.starts($, true)
    await endTurn($)
    await agents.ends($, critic)
    await table.clock.advance(61_000)
    await settled(table)
    expect(await read(ui)).not.toContain(JUDGING)
  })

  test('its prompt was taken and lost: it is over after a while', async ($, on) => {
    const { table, ui } = await atCritique($, on)
    await startTurn($)
    await endTurn($)
    await ui.press({ key: 'critique' })
    await settled(table)
    await startTurn($)
    await endTurn($)
    await table.clock.advance(61_000)
    await settled(table)
    expect(await read(ui)).not.toContain(JUDGING)
    expect(await read(ui)).toContain('Type: run a critique of the design')
  })

  test('approved while it runs: it is kept, to look at', async ($, on) => {
    const { table, ui } = await running($, on)
    await ui.press({ key: 'approve' })
    await settled(table)
    await drawn(table)
    expect(table.line()?.station).toBe('build')
    expect(await read(ui)).toContain(JUDGING)
    expect(await judged($)).toContain('is kept')
    await endTurn($)
    const text = await read(ui)
    expect(text).toContain('The total is too small.')
    expect(text).not.toContain('Advice only')
    expect(await has(ui, 'fix-0')).toBe(false)
  })

  test('/factory back design leaves it as it is', async ($, on) => {
    const { table, ui } = await running($, on)
    await factory($, 'back design')
    await settled(table)
    expect(await read(ui)).toContain(JUDGING)
    expect(await judged($)).toContain('is kept')
  })

  test('back to the brief, or the line at its end: what comes of it is not kept', async ($, on) => {
    const { table } = await running($, on)
    await factory($, 'end')
    await factory($, 'a recipe app')
    expect(await judged($)).not.toContain('is kept')
    expect(table.critique()).toBeUndefined()
  })

  test('a second press while it runs, from an old drawing, asks for no other', async ($, on) => {
    const { table, ui } = await atCritique($, on)
    const old = await mounted($, 'desktop', wide)
    await Promise.all([ui.press({ key: 'critique' }), old.press({ key: 'critique' })])
    await settled(table)
    expect(table.prompts).toHaveLength(1)
    expect(await has(ui, 'critique')).toBe(false)
  })

  test('one that Claude runs by itself is judged and of the design at its start', async ($, on) => {
    const { table, ui, agents } = await atCritique($, on)
    await startTurn($)
    await agents.starts($)
    expect(await read(ui)).toContain(JUDGING)
    table.files[TOKENS] = String(table.files[TOKENS]).replace('#111', '#222')
    await judged($)
    await endTurn($)
    expect(await read(ui)).toContain(CHANGED)
  })

  test('dropped and then typed: it runs in that turn', async ($, on) => {
    const { isDropped, drops } = waits()
    const { table, ui } = await atCritique($, on, { drops })
    await ui.press({ key: 'critique' })
    isDropped()
    await settled(table)
    expect(await read(ui)).not.toContain(JUDGING)
    await turnOf($, 'Run a critique of the design')
    expect(await read(ui)).toContain(JUDGING)
    await endTurn($)
    expect(await read(ui)).not.toContain(JUDGING)
  })

  test('another session begins: what ran in the one before is over', async ($, on) => {
    const { ui } = await running($, on)
    await startSession($)
    expect(await read(ui)).not.toContain(JUDGING)
  })
})

describe('a critique stays with the line', () => {
  const kept = (at?: number): Critique => ({
    scores: SCORES as never, findings: FOUND as never, systemVersion: 1, print: 'x', at,
  })

  test('it is there in another session, with its age', async ($, on) => {
    const table = await atStudio(on, designReady(), {
      store: { 'critique:/work': kept(0) },
    })
    await table.clock.advance(3 * 3_600_000 + 5)
    const ui = await mounted($, 'terminal', wide)
    await ui.press({ key: 'tab-critique' })
    expect(await read(ui)).toContain('The total is too small.')
    expect(await read(ui)).toContain('3 hours')
  })

  test('it goes with the line', async ($, on) => {
    const table = await atStudio(on, atBuild(), {
      store: { 'critique:/work': kept(0) },
    })
    await factory($, 'end')
    expect(table.kept.has('critique:/work')).toBe(false)
  })

  test('a very long finding is cut, and what is no critique is none', async ($, on) => {
    const table = await atStudio(on)
    await judged($, [{ area: 'flow', text: 'y'.repeat(90_000) }])
    expect(JSON.stringify(table.critique()).length < 2000).toBe(true)
    table.kept.set('critique:/work', { scores: {}, findings: 'x' })
    const ui = await mounted($, 'terminal', wide)
    await ui.press({ key: 'tab-critique' })
    expect(await read(ui)).toContain('seven areas')
  })
})
