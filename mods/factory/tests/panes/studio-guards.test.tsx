import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { coloursIn } from '../../hooks/checks/token-colour'
import { parseTokens } from '../../hooks/docs/tokens'
import { standingText } from '../../hooks/guide/text'
import { GOOD } from '../fixtures/design'
import { atDesign, designReady } from '../fixtures/lines'
import { has, read, type Mounted } from '../fixtures/pane'
import { factory, station, studio } from '../fixtures/person'
import { TOKENS, VARIANTS, at, atStudio, drawn, enter, mounted, settled } from '../fixtures/studio'

const wide = { bodyColumns: 80, bodyRows: 40 }
const CSS = String(GOOD[TOKENS])
const SCORES = { hierarchy: 3, spacing: 3, type: 3, colour: 3, consistency: 3, accessibility: 3, flow: 3 }
const judged = ($: Engine) =>
  station($, {
    action: 'critique',
    critique: { scores: SCORES, findings: [{ area: 'type', screen: 'split', text: 'Two sizes are alike.' }] },
  })

const open = async ($: Engine, tab: string, seat: Parameters<typeof mounted>[2] = wide) => {
  const ui = await mounted($, 'terminal', seat)
  await ui.press({ key: `tab-${tab}` })

  return ui
}
const typing = async (ui: Mounted, name: string, text: string) => {
  await ui.press({ key: `value-${name}` })

  return () => enter(ui, 'token', text)
}

describe('what is hard to read', () => {
  const inkOn = (ink: string) =>
    coloursIn(parseTokens(`:root{--color-bg: #fff; --color-ink: ${ink}}`).tokens).at(-1)!

  test('is text under 4.5 to 1, and no more than that', () => {
    expect(inkOn('#8a8a8a').ratio! > 3 && inkOn('#8a8a8a').ratio! < 4).toBe(true)
    expect(inkOn('#8a8a8a').fails).toBe(true)
    expect(inkOn('#777777').fails).toBe(true)
    expect(inkOn('#767676').fails).toBe(false)
  })
})

describe('a value sent from a drawing that the files have left behind', () => {
  test('does not overwrite one changed by hand since', async ($, on) => {
    const table = await atStudio(on)
    const ui = await open($, 'system')
    const send = await typing(ui, '--color-ink', '#222')
    table.files[TOKENS] = CSS.replace('#111', '#333')
    await send()
    await settled(table)
    expect(table.files[TOKENS]).toBe(CSS.replace('#111', '#333'))
    expect(table.line()?.systemVersion).toBe(designReady().systemVersion)
    expect(await read(ui)).toContain('changed meanwhile')
  })

  test('is not written where it leads back to itself by now', async ($, on) => {
    const table = await atStudio(on)
    const ui = await open($, 'system')
    const send = await typing(ui, '--color-ink', 'var(--color-line)')
    const now = CSS.replace('#ccc', 'var(--color-ink)')
    table.files[TOKENS] = now
    await send()
    await settled(table)
    expect(table.files[TOKENS]).toBe(now)
  })

  test('is not written through a link out of the folder', async ($, on) => {
    const table = await atStudio(on, designReady(), {
      disk: { links: { [TOKENS]: '/elsewhere/tokens.css' } },
      files: { '/elsewhere/tokens.css': CSS },
    })
    const ui = await open($, 'system')
    await (await typing(ui, '--color-ink', '#222'))()
    await settled(table)
    expect(table.files['/elsewhere/tokens.css']).toBe(CSS)
    expect(await read(ui)).toContain('is not in the design folder itself')
  })
})

describe('a press from an old drawing', () => {
  test('Run a critique asks nothing once the design is another', async ($, on) => {
    const table = await atStudio(on)
    const ui = await open($, 'critique')
    table.writeKept(
      'line:/work',
      JSON.stringify({ ...table.line(), systemVersion: 9 }),
    )
    await ui.press({ key: 'critique' })
    await settled(table)
    expect(table.prompts).toEqual([])
    expect(await read(ui)).toContain('The line moved meanwhile')
  })

  test('Fix asks nothing of a screen deleted since', async ($, on) => {
    const table = await atStudio(on)
    await judged($)
    const ui = await open($, 'critique')
    delete table.files[at('split')]
    await ui.press({ key: 'fix-0' })
    await settled(table)
    expect(table.prompts).toEqual([])
    expect(table.line()?.status.design).toBe('ready')
    expect(await read(ui)).toContain('There is no split screen any more.')
  })
})

test('there is no Fix where another session may be at the design', async ($, on) => {
  const table = await atStudio(on)
  await judged($)
  table.kept.set('line:/work', JSON.stringify(atDesign()))
  const ui = await open($, 'critique')
  expect(await read(ui)).toContain('Two sizes are alike.')
  expect(await has(ui, 'fix-0')).toBe(false)
})

test('a new line has nothing to be put back of the one before', async ($, on) => {
  const table = await atStudio(on)
  const ui = await open($, 'system')
  await (await typing(ui, '--color-ink', '#222'))()
  await settled(table)
  expect(await has(ui, 'putback')).toBe(true)
  await factory($, 'end')
  await factory($, 'start another app')
  await station($, { action: 'ready' })
  await table.clock.advance(4000)
  await factory($, 'approve')
  await settled(table)
  await station($, { action: 'ready' })
  await drawn(table)
  await ui.press({ key: 'tab-system' })
  expect(await has(ui, 'value---color-ink')).toBe(true)
  expect(await has(ui, 'putback')).toBe(false)
})

test('/studio system says which parts there are', async ($, on) => {
  await atStudio(on)
  expect(await studio($, 'system sounds')).toBe(
    'The System tab has no "sounds". Type /studio system colour, type, space, shape or components.',
  )
})

test('text for a colour says which it is measured on', async ($, on) => {
  await atStudio(on, designReady(), {
    files: { [TOKENS]: CSS.replace('}', '--color-on-accent: #fff;\n}') },
  })
  expect(await read(await open($, 'system'))).toContain('on accent')
})

test('in a narrow short pane Prev gives up its word, and keeps its key', async ($, on) => {
  const table = await atStudio(on)
  for (const [bodyColumns, label] of [[44, '‹'], [100, 'Prev']] as const) {
    const ui = await mounted($, 'terminal', { placement: 'inline', bodyColumns, bodyRows: 10 })
    await drawn(table)
    expect(await has(ui, 'next')).toBe(true)
    expect((await ui.find({ type: 'Button', key: 'prev' }))?.props).toMatchObject({
      hotkey: 'p',
      label,
    })
    await ui.press({ key: 'prev' })
    await drawn(table)
    expect(await read(ui)).toContain('3 of 3')
    await ui.press({ key: 'next' })
    await ui.unmount()
  }
})

test('where the field for a change has no room, it says how to ask for one', async ($, on) => {
  // With variants to choose from there is no button to try some, as on a
  // screen that leaves no room for one.
  const table = await atStudio(on, designReady(), { files: VARIANTS })
  const few = await mounted($, 'terminal', { placement: 'inline', bodyColumns: 60, bodyRows: 5 })
  await drawn(table)
  expect(await few.find({ type: 'Input', key: 'change' })).toBeUndefined()
  expect(await has(few, 'approve')).toBe(true)
  expect(await read(few)).toContain('Changes? Tell Claude.')
  await few.unmount()

  const roomy = await mounted($, 'terminal', { placement: 'inline', bodyColumns: 60, bodyRows: 12 })
  await drawn(table)
  expect(await roomy.find({ type: 'Input', key: 'change' })).toBeDefined()
  expect(await read(roomy)).not.toContain('Tell Claude.')
  await roomy.unmount()

  // Too narrow for the words beside the button: none, rather than half of them.
  const narrow = await mounted($, 'terminal', { placement: 'inline', bodyColumns: 44, bodyRows: 5 })
  await drawn(table)
  expect(await read(narrow)).not.toContain('Tell Claude')
  await narrow.unmount()
})

test('words that go on below the few rows there are say how many more', async ($, on) => {
  const lines = Array.from({ length: 9 }, (_, at) => `<p>Line ${at + 1}</p>`).join('')
  const table = await atStudio(on, designReady(), {
    files: { [at('home')]: `<link rel="stylesheet" href="../tokens.css"><section data-state="default">${lines}</section>` },
    // A terminal that draws no pictures shows the screen in words.
    env: { TERM_PROGRAM: 'Apple_Terminal' },
  })
  const few = await mounted($, 'terminal', { placement: 'inline', bodyColumns: 60, bodyRows: 5 })
  await drawn(table)
  const text = await read(few)
  const shown = /↓ (\d) more/.exec(text)
  expect(shown).not.toBeNull()
  // It stands by the last line in sight, and counts those after it.
  expect(text).toContain(`Line ${9 - Number(shown![1])}\n↓ ${shown![1]} more`)
  await few.unmount()

  const roomy = await mounted($, 'terminal', { placement: 'dock', bodyColumns: 60, bodyRows: 40 })
  await drawn(table)
  expect(await read(roomy)).not.toMatch(/↓ \d more/)
  await roomy.unmount()
})

test('Claude is told that a critique alone changes nothing', () => {
  expect(standingText({ kind: 'line', line: designReady(), version: 1 } as never, '/work')).toContain(
    'If they ask only for a critique, run factory:design-critic',
  )
})
