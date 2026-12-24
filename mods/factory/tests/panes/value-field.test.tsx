import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { fingerprint } from '../../hooks/line/keep'
import { GOOD } from '../fixtures/design'
import { engineOver } from '../fixtures/files'
import { atDesign, designReady } from '../fixtures/lines'
import { endTurn, has, read, startSession, startTurn, until } from '../fixtures/pane'
import type { Mounted } from '../fixtures/pane'
import { factory, station } from '../fixtures/person'
import { aWhile } from '../fixtures/still'
import {
  TOKENS,
  atStudio,
  drawn,
  enter,
  mounted,
  settled,
} from '../fixtures/studio'
import type { Table } from '../fixtures/studio'

const wide = { bodyColumns: 100, bodyRows: 40 }
const CSS = String(GOOD[TOKENS])

async function atSystem($: Engine, surface?: Parameters<typeof mounted>[1], seat: Parameters<typeof mounted>[2] = wide) {
  const ui = await mounted($, surface, seat)
  await ui.press({ key: 'tab-system' })

  return ui
}

const field = async (ui: Mounted) => (await ui.findAll({ type: 'Input' }))[0]
const token = (table: Table, name: string) =>
  new RegExp(`${name}: ([^;]*);`).exec(String(table.files[TOKENS]))?.[1]

async function edit(ui: Mounted, table: Table, value: string, name = '--color-ink') {
  await ui.press({ key: `value-${name}` })
  await enter(ui, 'token', value)
  await settled(table)
}

/** Types without sending, which the field keeps to itself. */
const types = async (ui: Mounted, text: string) =>
  (ui.type as unknown as (of: object) => Promise<unknown>)({
    key: String((await field(ui))?.key), text, kind: 'change',
  })

/** A browser whose pictures wait, and one whose texts are in the ink. */
function slow() {
  let open = () => {}
  let wait: Promise<void> | undefined

  return {
    shut: () => { wait = new Promise(resolve => { open = resolve }) },
    open: () => { wait = undefined; open() },
    run: async (table: () => Table | undefined, width: number) => {
      await wait
      const isFaint = String(table()?.files[TOKENS]).includes('#bbbbbb')

      return JSON.stringify({
        w: width, h: 800, bg: 'rgb(255, 255, 255)',
        paint: [{
          k: 'text', x: 0, y: 20, w: 50, s: 'The bill', size: 16, weight: 400, family: 'serif',
          color: isFaint ? 'rgb(187, 187, 187)' : 'rgb(0, 0, 0)',
        }],
        png: '',
      })
    },
  }
}

async function measured(on: Parameters<typeof atStudio>[0], world = {}, line = designReady()) {
  let table: Table | undefined
  const browser = slow()
  table = await atStudio(on, line, world, shot => browser.run(() => table, shot.width))

  return { table, browser }
}

describe('a press that has the design checked', () => {
  test('is answered before the check is through, which the pane shows', async ($, on) => {
    const { table, browser } = await measured(on)
    const ui = await atSystem($)
    await drawn(table)
    browser.shut()
    await ui.tap({ key: 'value---color-ink' })
    await ui.type({ key: 'token', text: '#222' } as never)
    await until(table.clock, () => table.line()?.status.design === 'working')
    expect(table.line()?.status.design).toBe('working')
    expect(await read(ui)).toContain('Checking the design with the new value')
    browser.open()
    await settled(table)
    expect(table.line()?.status.design).toBe('ready')
    expect(await read(ui)).toContain('#222 now. The design is checked')
  })

  test('so is Approve', async ($, on) => {
    const { table, browser } = await measured(on)
    const ui = await atSystem($)
    await drawn(table)
    table.files[TOKENS] = CSS.replace('#111', '#121212')
    await endTurn($)
    browser.shut()
    await ui.tap({ key: 'approve' })
    expect(table.line()?.station).toBe('design')
    expect(await read(ui)).toContain('Checking the design. This can take a while')
    browser.open()
    await settled(table)
    expect(table.line()?.station).toBe('build')
  })

  test('another value sent meanwhile stays in its field, with the reason', async ($, on) => {
    const { table, browser } = await measured(on)
    const ui = await atSystem($)
    await drawn(table)
    browser.shut()
    await ui.tap({ key: 'value---color-ink' })
    await ui.type({ key: 'token', text: '#222' } as never)
    await aWhile(20)
    await ui.tap({ key: 'value---color-line' })
    await ui.type({ key: 'token', text: '#ddd' } as never)
    expect((await field(ui))?.props.value).toBe('#ddd')
    expect(await read(ui)).toContain('still checking. Press Enter again')
    expect(token(table, '--color-line')).toBe('#ccc')
    browser.open()
    await settled(table)
    await enter(ui, 'token', '#ddd')
    await settled(table)
    expect(token(table, '--color-line')).toBe('#ddd')
    expect(token(table, '--color-ink')).toBe('#222')
  })

  test('the pane closed meanwhile takes nothing from it', async ($, on) => {
    const { table, browser } = await measured(on)
    const ui = await atSystem($)
    await drawn(table)
    browser.shut()
    await ui.tap({ key: 'value---color-ink' })
    await ui.type({ key: 'token', text: '#bbbbbb' } as never)
    await ui.unmount()
    browser.open()
    await settled(table)
    const again = await mounted($, 'terminal', wide)
    expect(await read(again)).toContain('--color-ink is #bbbbbb now.')
    expect(await has(again, 'putback')).toBe(true)
  })

  test('the session ended half way: the next one checks it, and it can be put back', async ($, on) => {
    const css = CSS.replace('#111', '#bbbbbb')
    const { table } = await measured(
      on,
      {
        files: { [TOKENS]: css },
        store: {
          'tried:/work': {
            version: 1, told: '--color-ink is #bbbbbb now.',
            edits: [{ name: '--color-ink', from: '#111', to: '#bbbbbb' }],
          },
        },
      },
      atDesign(),
    )
    table.kept.set('tried:/work', { ...(table.kept.get('tried:/work') as object), version: table.versionOf('line:/work') })
    await startSession($)
    await settled(table)
    const ui = await atSystem($)
    expect(await read(ui)).toContain('can’t be approved yet')
    await ui.press({ key: 'putback' })
    await settled(table)
    expect(token(table, '--color-ink')).toBe('#111')
    expect(table.line()?.status.design).toBe('ready')
    expect(table.kept.has('tried:/work')).toBe(false)
  })
})

/** Files whose tokens can't be written for as long as `isShut` says so. */
function failing(on: Parameters<typeof atStudio>[0], isShut: () => boolean) {
  on('fs.rename', { to: TOKENS }, (_$, e, next) =>
    isShut() ? { deny: 'the disk is full' } : next(e),
  )
}

const TRIED = 'tried:/work'

describe('what is kept of a change, for another session to go on with', () => {
  test('a second one that fails leaves the note of the first as it was', async ($, on) => {
    let isShut = false
    failing(on, () => isShut)
    const { table } = await measured(on)
    const ui = await atSystem($)
    await edit(ui, table, '#bbbbbb')
    const before = structuredClone(table.kept.get(TRIED))
    expect(before).toMatchObject({ told: '--color-ink is #bbbbbb now.' })
    isShut = true
    await edit(ui, table, '#cccccc')
    expect(await read(ui)).toContain('--color-ink is as it was')
    expect(table.kept.get(TRIED)).toEqual(before!)
  })

  test('so the design is Claude’s once it has changed the files after that', async ($, on) => {
    let isShut = false
    failing(on, () => isShut)
    const { table } = await measured(on)
    const ui = await atSystem($)
    await edit(ui, table, '#bbbbbb')
    isShut = true
    await edit(ui, table, '#cccccc')
    isShut = false
    table.files[TOKENS] = CSS.replace('#111', '#101010')
    await startTurn($)
    expect(await has(ui, 'putback')).toBe(false)
    expect(await has(ui, 'value---color-ink')).toBe(false)
    await endTurn($)
    await startSession($)
    await settled(table)
    expect(await read(ui)).not.toContain('#cccccc')
  })

  test('a first one that fails leaves none', async ($, on) => {
    failing(on, () => true)
    const { table } = await measured(on)
    const ui = await atSystem($)
    await edit(ui, table, '#222')
    expect(table.kept.has(TRIED)).toBe(false)
    expect(table.line()?.status.design).toBe('ready')
  })

  /** The note that a session before this one left, over the files as they are. */
  async function leftBy(on: Parameters<typeof atStudio>[0], note: object, css: string) {
    const { table } = await measured(
      on, { files: { [TOKENS]: css }, store: { [TRIED]: {} } }, atDesign(),
    )
    table.kept.set(TRIED, { version: table.versionOf('line:/work'), edits: [], ...note })

    return table
  }
  const printNow = (table: Table) =>
    fingerprint(engineOver(table.files as never), '/work', 'design')

  test('while the file is written it says what is so if that comes to nothing', async ($, on) => {
    let left: unknown
    let table: Table | undefined
    on('fs.rename', { to: TOKENS }, (_$, e, next) => {
      left ??= structuredClone(table?.kept.get(TRIED))

      return next(e)
    })
    table = (await measured(on)).table
    const was = await printNow(table)
    const ui = await atSystem($)
    await edit(ui, table, '#222')
    expect(left).toMatchObject({
      told: '--color-ink is #222 now.', unmade: '--color-ink is as it was.', was,
    })
  })

  test('cut short before the file was written: the value is not said to be set', async ($, on) => {
    const table = await leftBy(on, {
      told: '--color-ink is #222 now.', unmade: '--color-ink is as it was.',
      edits: [{ name: '--color-ink', from: '#111', to: '#222' }],
    }, CSS)
    table.kept.set(TRIED, { ...(table.kept.get(TRIED) as object), was: await printNow(table) })
    await startSession($)
    await settled(table)
    const said = await read(await atSystem($))
    expect(said).toContain('--color-ink is as it was. The design is checked')
    expect(said).not.toContain('#222')
    expect(table.line()?.status.design).toBe('ready')
  })

  test('a colour that is hard to read is called so by whoever checks it at last', async ($, on) => {
    const warning = 'Text in it is hard to read on the background (2.84:1, it needs 4.5:1).'
    const table = await leftBy(on, { told: '--color-ink is #999 now.', warning }, CSS.replace('#111', '#999'))
    table.kept.set(TRIED, { ...(table.kept.get(TRIED) as object), print: await printNow(table) })
    await startSession($)
    await settled(table)
    const said = await read(await atSystem($))
    expect(said).toContain(`--color-ink is #999 now. ${warning}`)
    expect(said).not.toContain('is checked and waits')
  })

  test('and where another session has checked it first', async ($, on) => {
    const { table, browser } = await measured(on)
    const ui = await atSystem($)
    await drawn(table)
    browser.shut()
    await ui.tap({ key: 'value---color-ink' })
    await ui.type({ key: 'token', text: '#999' } as never)
    await until(table.clock, () => (table.kept.get(TRIED) as { print?: string } | undefined)?.print !== undefined)
    expect(table.kept.get(TRIED)).toMatchObject({ warning: expect.stringContaining('hard to read') })
    const line = table.line()!
    table.writeKept('line:/work', JSON.stringify({ ...line, status: { ...line.status, design: 'ready' }, systemVersion: line.systemVersion + 1 }))
    browser.open()
    await settled(table)
    const said = await read(ui)
    expect(said).toContain('--color-ink is #999 now. Text in it is hard to read')
    expect(said).not.toContain('is checked and waits')
  })
})

describe('a change of the person’s own that made the design unfit', () => {
  test('stays theirs while a turn runs that is not on the design', async ($, on) => {
    const { table } = await measured(on)
    const ui = await atSystem($)
    await edit(ui, table, '#bbbbbb')
    await startTurn($)
    expect(await read(ui)).toContain('can’t be approved yet')
    expect(await has(ui, 'value---color-ink')).toBe(true)
    await endTurn($)
    expect(await read(ui)).toContain('too faint')
    await startTurn($)
    await ui.press({ key: 'putback' })
    await settled(table)
    expect(token(table, '--color-ink')).toBe('#111')
    expect(table.line()?.status.design).toBe('ready')
  })

  test('is Claude’s once it is asked to mend it, or has changed the files', async ($, on) => {
    const { table } = await measured(on)
    const ui = await atSystem($)
    await edit(ui, table, '#bbbbbb')
    await ui.press({ key: 'fix' })
    await settled(table)
    await startTurn($)
    expect(await has(ui, 'putback')).toBe(false)
    expect(await has(ui, 'value---color-ink')).toBe(false)
  })

  test('a file changed by another: not theirs alone while Claude is at work', async ($, on) => {
    const { table } = await measured(on)
    const ui = await atSystem($)
    await edit(ui, table, '#bbbbbb')
    await startTurn($)
    table.files['/work/.factory/design/flows.md'] += '\n'
    await ui.press({ key: 'part-type' })
    await ui.press({ key: 'part-colour' })
    expect(await has(ui, 'value---color-ink')).toBe(false)
  })

  test('Run a critique leaves its reasons and Put back', async ($, on) => {
    const { table } = await measured(on)
    const ui = await atSystem($)
    await edit(ui, table, '#bbbbbb')
    await ui.press({ key: 'tab-critique' })
    await ui.press({ key: 'critique' })
    await settled(table)
    expect(table.prompts).toHaveLength(1)
    expect(await read(ui)).toContain('can’t be approved yet')
    expect(await has(ui, 'putback')).toBe(true)
    expect(await has(ui, 'fix')).toBe(true)
  })
})

describe('the field of a value', () => {
  test('untouched it gives way to what the token is by now', async ($, on) => {
    const table = await atStudio(on)
    const ui = await atSystem($)
    await ui.press({ key: 'value---color-ink' })
    table.files[TOKENS] = CSS.replace('#111', '#333')
    await endTurn($)
    expect((await field(ui))?.props.value).toBe('#333')
    await enter(ui, 'token', '#333')
    await settled(table)
    expect(token(table, '--color-ink')).toBe('#333')
    expect(table.line()?.systemVersion).toBe(designReady().systemVersion)
  })

  test('typed text stays, and what the token is by now is said', async ($, on) => {
    const table = await atStudio(on)
    const ui = await atSystem($)
    await ui.press({ key: 'value---color-ink' })
    await types(ui, '#444')
    table.files[TOKENS] = CSS.replace('#111', '#333')
    await endTurn($)
    // The field keeps it as long as it is drawn with the same value.
    expect((await field(ui))?.props.value).toBe('#111')
    expect(await read(ui)).toContain('It changed meanwhile and is #333 now')
    await enter(ui, 'token', '#444')
    await settled(table)
    expect(token(table, '--color-ink')).toBe('#444')
  })

  test('it closes as the design goes to Claude, and as it is approved', async ($, on) => {
    const table = await atStudio(on)
    const ui = await atSystem($)
    await ui.press({ key: 'value---color-ink' })
    await station($, { action: 'revise' })
    await station($, { action: 'ready' })
    expect(await field(ui)).toBeUndefined()
    await ui.press({ key: 'value---color-ink' })
    await table.clock.advance(4000)
    await factory($, 'approve')
    await factory($, 'back design')
    await settled(table)
    await endTurn($)
    expect(await field(ui)).toBeUndefined()
  })

  test('a value over several lines is one line there, and goes back as it was', async ($, on) => {
    const raw = '0 1px 2px #0002 /* near */,\n    0 8px 24px #0003'
    const table = await atStudio(on, designReady(), {
      files: { [TOKENS]: CSS.replace('}', `--shadow-card: ${raw};\n}`) },
    })
    const before = table.files[TOKENS]
    const ui = await atSystem($)
    await ui.press({ key: 'part-shape' })
    await ui.press({ key: 'value---shadow-card' })
    expect((await field(ui))?.props.value).toBe('0 1px 2px #0002, 0 8px 24px #0003')
    await enter(ui, 'token', '0 1px 2px #0002, 0 8px 24px #0003')
    await settled(table)
    expect(table.files[TOKENS]).toBe(before!)
    await edit(ui, table, '0 1px 2px #0002', '--shadow-card')
    expect(token(table, '--shadow-card')).toBe('0 1px 2px #0002')
    await ui.press({ key: 'putback' })
    await settled(table)
    expect(table.files[TOKENS]).toBe(before!)
  })

  test('what was refused stands in a field of its own, at each try', async ($, on) => {
    await atStudio(on)
    const ui = await atSystem($)
    await ui.press({ key: 'value---color-ink' })
    const keys = [(await field(ui))?.key]
    for (let i = 0; i < 2; i++) {
      await enter(ui, 'token', 'bluish')
      expect((await field(ui))?.props.value).toBe('bluish')
      keys.push((await field(ui))?.key)
    }
    expect(new Set(keys).size).toBe(3)
  })

  test('a length that a browser drops is not written', async ($, on) => {
    const table = await atStudio(on)
    const ui = await atSystem($)
    await ui.press({ key: 'part-space' })
    await edit(ui, table, '1,5rem', '--space-1')
    expect(await read(ui)).toContain('Did you mean 1.5rem?')
    expect(table.files[TOKENS]).toBe(CSS)
  })
})

describe('a value that makes text hard to read', () => {
  test('on another colour changed: the text that fails is named', async ($, on) => {
    const table = await atStudio(on)
    const ui = await atSystem($)
    await edit(ui, table, '#333', '--color-bg')
    expect(await read(ui)).toMatch(/--color-bg is #333 now\. Text in 2 colours is hard to read now, most of all in --color-ink on the background \(1\.\d\d:1, it needs 4\.5:1\)\./)
    expect(await has(ui, 'approve')).toBe(true)
    expect(await has(ui, 'putback')).toBe(true)
    await ui.press({ key: 'putback' })
    await settled(table)
    expect(await read(ui)).not.toContain('hard to read')
  })

  for (const [value, fails] of [['#8a8a8a', true], ['#767676', false]] as const) {
    test(`${value} on white ${fails ? 'fails' : 'does not fail'}`, async ($, on) => {
      const table = await atStudio(on)
      const ui = await atSystem($)
      await edit(ui, table, value)
      expect((await read(ui)).includes('fails AA')).toBe(fails)
    })
  }
})

describe('the System tab around a change', () => {
  const top = 'Press a value to change it · contrast on the background'

  for (const seat of [wide, { placement: 'inline' as const, bodyColumns: 56, bodyRows: 12 }]) {
    test(`its top row and its list stay as they are in ${seat.bodyRows} rows`, async ($, on) => {
      const { table, browser } = await measured(on)
      const ui = await atSystem($, 'terminal', seat)
      await drawn(table)
      expect(await read(ui)).toContain(top)
      expect(await read(ui)).toContain('4.5:1 or more is easy to read')
      browser.shut()
      await ui.tap({ key: 'value---color-ink' })
      await ui.type({ key: 'token', text: '#222' } as never)
      expect(await read(ui)).toContain(top)
      expect(await has(ui, 'value---color-line')).toBe(true)
      browser.open()
      await settled(table)
      expect(await read(ui)).toContain(top)
    })
  }

  for (const bodyRows of [8, 9, 12]) {
    test(`after a failing one the parts and Put back stay in ${bodyRows} rows`, async ($, on) => {
      const { table } = await measured(on)
      const ui = await atSystem($, 'terminal', { placement: 'inline', bodyColumns: 56, bodyRows })
      await edit(ui, table, '#bbbbbb')
      expect(await has(ui, 'part-colour')).toBe(true)
      expect((await ui.find({ key: 'putback' }))?.props.label).toBe('Put back')
      expect(await has(ui, 'fix')).toBe(true)
      expect(await has(ui, 'line')).toBe(true)
    })
  }

  test('in few rows an answer is one row, and gives way to an open field', async ($, on) => {
    const { table } = await measured(on)
    const ui = await atSystem($, 'terminal', { placement: 'inline', bodyColumns: 56, bodyRows: 8 })
    await edit(ui, table, '#222')
    expect(await read(ui)).toContain('--color-ink is #222 now, and checked.')
    expect(await read(ui)).not.toContain('waits for your approval')
    await ui.press({ key: 'value---color-ink' })
    await enter(ui, 'token', 'bluish')
    expect(await read(ui)).toContain('is not a colour')
    expect(await read(ui)).not.toContain('and checked.')
  })

  test('on a phone its top rows are short enough to be read whole', async ($, on) => {
    await atStudio(on)
    const ui = await atSystem($, 'mobile', { bodyColumns: 44, bodyRows: 50 })
    expect(await read(ui)).toContain('Press a value to change it\n')
    expect(await read(ui)).toContain('Contrast: 4.5:1 or more is easy to read')
  })

  test('beside an oklch in 80 columns there is room for the plain words', async ($, on) => {
    await atStudio(on, designReady(), {
      files: { [TOKENS]: CSS.replace('}', '--color-accent-pressed: oklch(0.38 0.12 35); --color-placeholder: #a89c92;\n}') },
    })
    const ui = await atSystem($, 'desktop', { bodyColumns: 80, bodyRows: 50 })
    expect(await read(ui)).toContain('hard to read, fails AA')
    expect(await read(ui)).toContain('oklch(0.38 0.12 35)')
  })
})
