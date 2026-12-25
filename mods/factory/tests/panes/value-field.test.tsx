import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { fingerprint } from '../../hooks/line/keep'
import { GOOD } from '../fixtures/design'
import { engineOver } from '../fixtures/files'
import { atDesign, designReady } from '../fixtures/lines'
import { endTurn, has, read, startSession, startTurn, until } from '../fixtures/pane'
import type { Mounted } from '../fixtures/pane'
import { factory, station } from '../fixtures/person'
import { aWhile, pressDone } from '../fixtures/still'
import {
  TOKENS,
  answerOf,
  at,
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

/** Sends it as the person does, with nothing waited for after it. */
const sends = async (ui: Mounted, text: string) =>
  ui.type({ key: String((await field(ui))?.key), text } as never)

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
    await sends(ui, '#222')
    await until(table.clock, () => table.line()?.status.design === 'working')
    expect(table.line()?.status.design).toBe('working')
    expect(await read(ui)).toContain('Checking the design with the new value')
    browser.open()
    await pressDone()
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
    await pressDone()
    await settled(table)
    expect(table.line()?.station).toBe('build')
  })

  test('another value sent meanwhile stays in its field, with the reason', async ($, on) => {
    const { table, browser } = await measured(on)
    const ui = await atSystem($)
    await drawn(table)
    browser.shut()
    await ui.tap({ key: 'value---color-ink' })
    await sends(ui, '#222')
    await aWhile(20)
    await ui.tap({ key: 'value---color-line' })
    await sends(ui, '#ddd')
    expect((await field(ui))?.props.value).toBe('#ddd')
    expect(await read(ui)).toContain('still checking. Press Enter again')
    expect(token(table, '--color-line')).toBe('#ccc')
    browser.open()
    await pressDone()
    await settled(table)
    // What is said of it is so now, whatever was so as it was sent.
    expect(await read(ui)).not.toContain('still checking')
    expect(await read(ui)).toContain('Checked. Press Enter to set this one.')
    expect(await read(ui)).toContain('--color-ink is #222 now.')
    await enter(ui, 'token', '#ddd')
    await settled(table)
    expect(token(table, '--color-line')).toBe('#ddd')
    expect(token(table, '--color-ink')).toBe('#222')
  })

  for (const [bodyRows, first] of [[8, '#222'], [12, '#222'], [12, '#bbbbbb']] as const) {
    test(`in ${bodyRows} rows what ${first} came to is told beside the one that waits`, async ($, on) => {
      const { table, browser } = await measured(on)
      const ui = await atSystem($, 'terminal', { placement: 'inline', bodyColumns: 56, bodyRows })
      await drawn(table)
      browser.shut()
      await ui.tap({ key: 'value---color-ink' })
      await sends(ui, first)
      await aWhile(20)
      await ui.tap({ key: 'value---color-line' })
      await sends(ui, '#ddd')
      expect(await read(ui)).toContain('still checking. Press Enter again')
      browser.open()
      await pressDone()
      await settled(table)
      const said = await read(ui)
      expect(said).not.toContain('still checking')
      expect(said).toContain('Checked. Press Enter to set this one.')
      expect(said).toContain(
        first === '#222'
          ? '--color-ink is #222 now, and checked.'
          : 'The design can’t be approved yet',
      )
      expect((await field(ui))?.props.value).toBe('#ddd')
      // Once its result is no longer there, nor is it said to be.
      await startTurn($)
      await endTurn($)
      expect(await read(ui)).toContain('Press Enter to set this one.')
    })
  }

  test('the first can’t be written: the one that waits is not said to follow a check', async ($, on) => {
    let isShut = true
    failing(on, () => isShut)
    let isAt = false
    let go = () => {}
    on('fs.write', { path: `${TOKENS.replace('tokens.css', '.tokens.css.new')}` }, async (_$, e, next) => {
      isAt = true
      if (isShut) await new Promise<void>(resolve => { go = resolve })

      return next(e)
    })
    const table = await atStudio(on)
    const ui = await atSystem($)
    await ui.tap({ key: 'value---color-ink' })
    await sends(ui, '#222')
    await until(table.clock, () => isAt)
    await ui.tap({ key: 'value---color-line' })
    await sends(ui, '#ddd')
    go()
    await settled(table)
    const said = await read(ui)
    expect(said).toContain('--color-ink is as it was')
    expect(said).toContain('Press Enter to set this one.')
    expect(said).not.toContain('Checked. Press')
    isShut = false
    await enter(ui, 'token', '#ddd')
    await settled(table)
    expect(token(table, '--color-line')).toBe('#ddd')
  })

  test('the pane closed meanwhile takes nothing from it', async ($, on) => {
    const { table, browser } = await measured(on)
    const ui = await atSystem($)
    await drawn(table)
    browser.shut()
    await ui.tap({ key: 'value---color-ink' })
    await sends(ui, '#bbbbbb')
    await ui.unmount()
    browser.open()
    await pressDone()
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

  for (const isOwn of [true, false]) {
    test(`cut short after an earlier one: that is told ${isOwn ? 'where the files are as it left them' : 'no more once they are not'}`, async ($, on) => {
      let left: { told: string; earlier?: { told: string } } | undefined
      let table: Table | undefined
      // What is noted while the file is written is what a session finds that
      // follows one which ended there.
      on('fs.rename', { to: TOKENS }, (_$, e, next) => {
        left = structuredClone(table?.kept.get(TRIED)) as typeof left

        return next(e)
      })
      table = (await measured(on)).table
      const ui = await atSystem($)
      await edit(ui, table, '#bbbbbb')
      if (!isOwn) {
        await startTurn($)
        await $.tool.call({ tool: 'Write', file_path: TOKENS, content: '' })
        table.files[TOKENS] = CSS.replace('#111', '#101010')
        await endTurn($)
      }
      await edit(ui, table, '#ddd', '--color-line')
      expect(left?.told).toBe('--color-line is #ddd now.')
      expect(left?.earlier?.told).toBe(isOwn ? '--color-ink is #bbbbbb now.' : undefined)
    })
  }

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
    await sends(ui, '#999')
    await until(table.clock, () => (table.kept.get(TRIED) as { print?: string } | undefined)?.print !== undefined)
    expect(table.kept.get(TRIED)).toMatchObject({ warning: expect.stringContaining('hard to read') })
    const line = table.line()!
    table.writeKept('line:/work', JSON.stringify({ ...line, status: { ...line.status, design: 'ready' }, systemVersion: line.systemVersion + 1 }))
    browser.open()
    await pressDone()
    await settled(table)
    const said = await read(ui)
    expect(said).toContain('--color-ink is #999 now. Text in it is hard to read')
    expect(said).not.toContain('is checked and waits')
  })
})

const IGNORED = 'A browser ignores this value, so what uses it falls back to its default.'

/** A studio whose browser is asked of values too, and takes those that `isTaken` says. */
const asking = (
  on: Parameters<typeof atStudio>[0],
  isTaken: (value: string) => boolean | undefined,
  world = {},
  line = designReady(),
  faint?: (table: Table | undefined) => boolean,
) => {
  let table: Table | undefined
  const run = (shot: Parameters<typeof answerOf>[0]) =>
    JSON.stringify({
      ...answerOf(shot),
      ...(faint?.(table) && {
        paint: [{ k: 'text', x: 0, y: 20, w: 50, s: 'The bill', size: 16, weight: 400, family: 'serif', color: 'rgb(187, 187, 187)' }],
      }),
      ...(shot.ask && { isTaken: isTaken(shot.ask.value) }),
    })

  return atStudio(on, line, world, run).then(made => (table = made))
}
/** What the browser was asked of values, with the pictures taken for the check. */
const looks = (table: Table) => table.shots.filter(({ png }) => !png)
const asks = (table: Table) => looks(table).flatMap(({ ask }) => ask?.value ?? [])

async function atSpace($: Engine, seat?: Parameters<typeof mounted>[2]) {
  const ui = await atSystem($, 'terminal', seat)
  await ui.press({ key: 'part-space' })

  return ui
}

describe('a value that the rules let pass and a browser does not take', () => {
  const refuses = (value: string) => value !== '8px * 2'

  test('is said to be ignored and not to be checked, with Put back beside it; the design waits all the same', async ($, on) => {
    const table = await asking(on, refuses)
    const ui = await atSpace($)
    await edit(ui, table, '8px * 2', '--space-2')
    const said = await read(ui)
    expect(said).toContain(`--space-2 is 8px * 2 now. ${IGNORED}`)
    expect(said).not.toMatch(/checked/i)
    expect(token(table, '--space-2')).toBe('8px * 2')
    expect(table.line()?.status.design).toBe('ready')
    expect(await has(ui, 'approve')).toBe(true)
    expect(await has(ui, 'putback')).toBe(true)
    expect(table.kept.has(TRIED)).toBe(false)
  })

  test('it is asked in the runs of the check, and in no run more', async ($, on) => {
    const table = await asking(on, refuses)
    const ui = await atSpace($)
    await edit(ui, table, '12px', '--space-2')
    const plain = looks(table).length
    expect(asks(table)).toEqual(Array.from({ length: plain }, () => '12px'))
    await edit(ui, table, '8px * 2', '--space-2')
    expect(looks(table).length).toBe(plain * 2)
    expect(looks(table).at(-1)?.ask?.properties).toContain('padding')
  })

  test('a value that it takes is checked, as before', async ($, on) => {
    const table = await asking(on, refuses)
    const ui = await atSpace($)
    await edit(ui, table, '12px', '--space-2')
    expect(await read(ui)).toContain('--space-2 is 12px now. The design is checked and waits for your approval.')
  })

  test('it is asked with every var() as the tokens have it', async ($, on) => {
    const table = await asking(on, () => true)
    const ui = await atSpace($)
    await edit(ui, table, 'calc(var(--space-1) * 2)', '--space-2')
    expect(new Set(asks(table))).toEqual(new Set(['calc(4px * 2)']))
  })

  test('no browser, no word about it', async ($, on) => {
    const table = await asking(on, refuses, { env: { PATH: '/nowhere' } })
    const ui = await atSpace($)
    await edit(ui, table, '8px * 2', '--space-2')
    const said = await read(ui)
    expect(said).toContain('--space-2 is 8px * 2 now.')
    expect(said).not.toContain('ignores')
    expect(said).not.toContain('is checked')
  })

  test('a browser that gives no answer: none either', async ($, on) => {
    const table = await asking(on, () => undefined)
    const ui = await atSpace($)
    await edit(ui, table, '8px * 2', '--space-2')
    expect(await read(ui)).not.toContain('ignores')
  })

  test('Put back takes the warning away, and asks nothing', async ($, on) => {
    const table = await asking(on, refuses)
    const ui = await atSpace($)
    await edit(ui, table, '8px * 2', '--space-2')
    const before = looks(table).length
    await ui.press({ key: 'putback' })
    await settled(table)
    const said = await read(ui)
    expect(said).toContain('--space-2 is 8px again. The design is checked and waits for your approval.')
    expect(said).not.toContain('ignores')
    expect(looks(table).length).toBeGreaterThan(before)
    expect(looks(table).slice(before).every(({ ask }) => ask === undefined)).toBe(true)
  })

  test('where the design is unfit as well, both are said', async ($, on) => {
    const mixed = 'color-mix(in srgb, banana, red)'
    const table = await asking(on, value => value !== mixed, {}, designReady(), made =>
      String(made?.files[TOKENS]).includes('banana'),
    )
    const ui = await atSystem($)
    await edit(ui, table, mixed)
    const said = await read(ui)
    expect(said).toContain(`--color-ink is ${mixed} now. ${IGNORED}`)
    expect(said).toContain('can’t be approved yet')
    expect(said).not.toMatch(/checked/i)
    expect(await has(ui, 'putback')).toBe(true)
    await ui.press({ key: 'putback' })
    await settled(table)
    expect(await read(ui)).not.toContain('ignores')
    expect(table.line()?.status.design).toBe('ready')
  })

  for (const bodyRows of [8, 12]) {
    test(`unfit as well, in ${bodyRows} rows: it is said still, with both buttons`, async ($, on) => {
      const mixed = 'color-mix(in srgb, banana, red)'
      const table = await asking(on, value => value !== mixed, {}, designReady(), made =>
        String(made?.files[TOKENS]).includes('banana'),
      )
      const ui = await atSystem($, 'terminal', { placement: 'inline', bodyColumns: 56, bodyRows })
      await edit(ui, table, mixed)
      const said = await read(ui)
      expect(said).toContain(IGNORED)
      expect(said).toContain('can’t be approved yet')
      expect(said).toContain('too faint now')
      expect(await has(ui, 'fix')).toBe(true)
      expect(await has(ui, 'putback')).toBe(true)
    })
  }

  test('that comes before how well it could be read', async ($, on) => {
    const table = await asking(on, value => value !== '#bbbbbb')
    const ui = await atSystem($)
    await edit(ui, table, '#bbbbbb')
    const said = await read(ui)
    expect(said).toContain(`--color-ink is #bbbbbb now. ${IGNORED}`)
    expect(said).not.toContain('hard to read on')
  })

  test('where another session has checked it first', async ($, on) => {
    let table: Table | undefined
    const browser = slow()
    table = await atStudio(on, designReady(), {}, async shot => {
      await browser.run(() => table, shot.width)

      return JSON.stringify({ ...answerOf(shot), ...(shot.ask && { isTaken: false }) })
    })
    const ui = await atSpace($)
    await drawn(table)
    browser.shut()
    await ui.tap({ key: 'value---space-2' })
    await sends(ui, '8px * 2')
    await until(table.clock, () => (table!.kept.get(TRIED) as { print?: string } | undefined)?.print !== undefined)
    // What a session that finds it cut short asks by: the edit the file holds.
    expect(table.kept.get(TRIED)).toMatchObject({
      edits: [{ name: '--space-2', from: '8px', to: '8px * 2' }],
    })
    const line = table.line()!
    table.writeKept('line:/work', JSON.stringify({ ...line, status: { ...line.status, design: 'ready' }, systemVersion: line.systemVersion + 1 }))
    browser.open()
    await pressDone()
    await settled(table)
    const said = await read(ui)
    expect(said).toContain(`--space-2 is 8px * 2 now. ${IGNORED}`)
    expect(said).not.toContain('is checked and waits')
  })
})

describe('a value that a browser ignores, once another is typed', () => {
  /** A browser that answers each question it is asked, by its value. */
  const answering = (
    on: Parameters<typeof atStudio>[0],
    takes: (value: string) => boolean,
    world = {},
  ) =>
    atStudio(on, designReady(), world, shot =>
      JSON.stringify({
        ...answerOf(shot),
        ...(shot.asks && { isTaken: shot.asks.map(({ value }) => takes(value)) }),
      }),
    )
  const STILL =
    'A browser ignores the value you gave --space-2, so what uses it falls back to its default.'

  test('the next change is not called checked, and names the one that is ignored', async ($, on) => {
    const table = await answering(on, value => value !== '8px * 2')
    const ui = await atSpace($)
    await edit(ui, table, '8px * 2', '--space-2')
    await edit(ui, table, '20px', '--space-3')
    const said = await read(ui)
    expect(said).toContain(`--space-3 is 20px now. ${STILL}`)
    expect(said).not.toMatch(/checked/i)
    expect(token(table, '--space-2')).toBe('8px * 2')
    // Every value of theirs that the file holds is asked about, the last first,
    // each with what the token had before.
    expect(looks(table).at(-1)?.asks?.map(({ value }) => value)).toEqual([
      '20px', '16px', '8px * 2', '8px',
    ])
    // It holds nothing back.
    expect(table.line()?.status.design).toBe('ready')
    expect(await has(ui, 'approve')).toBe(true)
  })

  test('it is still said after a turn that had nothing to do with it, and as it is approved', async ($, on) => {
    const table = await answering(on, value => value !== '8px * 2')
    const ui = await atSpace($)
    await edit(ui, table, '8px * 2', '--space-2')
    await startTurn($)
    await endTurn($)
    await settled(table)
    const said = await read(ui)
    expect(said).toContain(STILL)
    expect(said).not.toMatch(/is checked/i)
    await table.clock.advance(5000)
    expect(await factory($, 'approve')).toMatch(
      /^Design is approved\..* A browser ignores the value you gave --space-2, so what uses it falls back to its default\.$/,
    )
  })

  test('said once, where the answer to the change says it already', async ($, on) => {
    const table = await answering(on, value => value !== '8px * 2')
    const ui = await atSpace($)
    await edit(ui, table, '8px * 2', '--space-2')
    const said = await read(ui)
    expect(said).toContain(`--space-2 is 8px * 2 now. ${IGNORED}`)
    expect(said).not.toContain('the value you gave')
  })

  test('both the one just typed and one before it', async ($, on) => {
    const table = await answering(on, value => !value.includes('*'))
    const ui = await atSpace($)
    await edit(ui, table, '8px * 2', '--space-2')
    await edit(ui, table, '8px * 3', '--space-3')
    expect(await read(ui)).toContain(
      `--space-3 is 8px * 3 now. ${IGNORED} It also ignores the value you gave --space-2, so what uses it falls back to its default.`,
    )
  })

  test('put back, nothing more is said of it', async ($, on) => {
    const table = await answering(on, value => value !== '8px * 2')
    const ui = await atSpace($)
    await edit(ui, table, '8px * 2', '--space-2')
    await ui.press({ key: 'putback' })
    await settled(table)
    expect(await read(ui)).toContain('--space-2 is 8px again. The design is checked and waits for your approval.')
    await edit(ui, table, '20px', '--space-3')
    expect(await read(ui)).toContain('--space-3 is 20px now. The design is checked and waits for your approval.')
  })

  test('Claude is told of it when it hands the design over, to tell the person', async ($, on) => {
    const table = await answering(on, value => value !== '8px * 2')
    const ui = await atSpace($)
    await edit(ui, table, '8px * 2', '--space-2')
    await station($, { action: 'revise' })
    table.files[at('home')] += '<!-- moved -->'
    expect(await station($, { action: 'ready' })).toContain(`${STILL} Tell the person that too.`)
  })
})

describe('a token that holds only a part of a declaration', () => {
  const SHADOWS = CSS.replace('}', '--shadow-color: rgb(0 0 0 / .2); --shadow-card: 0 1px 2px var(--shadow-color);\n}')

  test('a good value for it is not called ignored: its own was taken by nothing either', async ($, on) => {
    const table = await atStudio(on, designReady(), { files: { [TOKENS]: SHADOWS } }, shot =>
      JSON.stringify({
        ...answerOf(shot),
        // As Chrome answers: a colour alone is no shadow.
        ...(shot.asks && { isTaken: shot.asks.map(({ value }) => !value.startsWith('rgb')) }),
      }),
    )
    const ui = await atSystem($)
    await ui.press({ key: 'part-shape' })
    await edit(ui, table, 'rgb(0 0 0 / .3)', '--shadow-color')
    const said = await read(ui)
    expect(looks(table).at(-1)?.asks?.map(({ value }) => value)).toEqual([
      'rgb(0 0 0 / .3)', 'rgb(0 0 0 / .2)',
    ])
    expect(said).toContain('--shadow-color is rgb(0 0 0 / .3) now. The design is checked and waits for your approval.')
    expect(said).not.toContain('ignores')
  })
})

describe('a --font-* token', () => {
  const FONTS = CSS.replace('}', '--font-weight-bold: 700;\n}')
  // As Chrome answers for font-family: a name is one, a size or a number is not.
  const family = (value: string) => !/^[\d.]/.test(value)
  const typeface = (on: Parameters<typeof atStudio>[0]) =>
    atStudio(on, designReady(), { files: { [TOKENS]: FONTS } }, shot =>
      JSON.stringify({
        ...answerOf(shot),
        ...(shot.asks && { isTaken: shot.asks.map(({ value }) => family(value)) }),
      }),
    )
  const atType = async ($: Engine) => {
    const ui = await atSystem($)
    await ui.press({ key: 'part-type' })

    return ui
  }

  test('is asked about as a family, so a size typed into one is said to be ignored', async ($, on) => {
    const table = await typeface(on)
    const ui = await atType($)
    await edit(ui, table, '12px', '--font-body')
    expect(looks(table).at(-1)?.asks).toEqual([
      { value: '12px', properties: ['font-family'] },
      { value: 'serif', properties: ['font-family'] },
    ])
    expect(await read(ui)).toContain(`--font-body is 12px now. ${IGNORED}`)
  })

  test('one that holds a weight is not warned of: nothing is known of it', async ($, on) => {
    const table = await typeface(on)
    const ui = await atType($)
    await edit(ui, table, '800', '--font-weight-bold')
    const said = await read(ui)
    expect(said).toContain('--font-weight-bold is 800 now. The design is checked and waits for your approval.')
    expect(said).not.toContain('ignores')
  })
})

describe('a value that waits in its field after one that a browser ignores', () => {
  test('is not said to follow a check', async ($, on) => {
    let table: Table | undefined
    const browser = slow()
    table = await atStudio(on, designReady(), {}, async shot => {
      await browser.run(() => table, shot.width)

      return JSON.stringify({
        ...answerOf(shot),
        ...(shot.asks && { isTaken: shot.asks.map(({ value }) => value !== '8px * 2') }),
      })
    })
    const ui = await atSpace($)
    await drawn(table)
    browser.shut()
    await ui.tap({ key: 'value---space-2' })
    await sends(ui, '8px * 2')
    await aWhile(20)
    await ui.tap({ key: 'value---space-3' })
    await sends(ui, '20px')
    expect(await read(ui)).toContain('still checking. Press Enter again')
    browser.open()
    await pressDone()
    await settled(table)
    const said = await read(ui)
    expect(said).toContain('Press Enter to set this one.')
    expect(said).not.toContain('Checked.')
    expect(said).toContain(IGNORED)
  })
})

describe('a value that a browser does not take, in a check that was cut short', () => {
  const ask = { value: '8px * 2', properties: ['padding'] }
  const note = {
    told: '--space-2 is 8px * 2 now.', unmade: '--space-2 is as it was.', ask,
    edits: [{ name: '--space-2', from: '8px', to: '8px * 2' }],
  }
  const BAD = CSS.replace('--space-2: 8px', '--space-2: 8px * 2')

  async function leftBy(on: Parameters<typeof atStudio>[0], css: string, isTaken = false) {
    const table = await asking(on, () => isTaken, { files: { [TOKENS]: css }, store: { [TRIED]: {} } }, atDesign())
    table.kept.set(TRIED, { version: table.versionOf('line:/work'), ...note })

    return table
  }
  const printNow = (table: Table) =>
    fingerprint(engineOver(table.files as never), '/work', 'design')

  test('the session that finishes it asks, and says the same', async ($, on) => {
    const table = await leftBy(on, BAD)
    table.kept.set(TRIED, { ...(table.kept.get(TRIED) as object), print: await printNow(table) })
    await startSession($)
    await settled(table)
    const ui = await atSpace($)
    const said = await read(ui)
    expect(said).toContain(`--space-2 is 8px * 2 now. ${IGNORED}`)
    expect(said).not.toMatch(/checked/i)
    expect(new Set(asks(table))).toEqual(new Set(['8px * 2']))
    expect(table.line()?.status.design).toBe('ready')
    await ui.press({ key: 'putback' })
    await settled(table)
    expect(token(table, '--space-2')).toBe('8px')
    expect(await read(ui)).not.toContain('ignores')
  })

  test('cut short while the file was written, which it was: the same', async ($, on) => {
    const table = await leftBy(on, BAD)
    table.kept.set(TRIED, { ...(table.kept.get(TRIED) as object), was: 'the print before it' })
    await startSession($)
    await settled(table)
    expect(await read(await atSpace($))).toContain(`--space-2 is 8px * 2 now. ${IGNORED}`)
  })

  test('cut short before the file was written: nothing is asked or said of the value', async ($, on) => {
    const table = await leftBy(on, CSS)
    table.kept.set(TRIED, { ...(table.kept.get(TRIED) as object), was: await printNow(table) })
    await startSession($)
    await settled(table)
    const said = await read(await atSpace($))
    expect(said).toContain('--space-2 is as it was. The design is checked')
    expect(said).not.toContain('ignores')
    expect(asks(table)).toEqual([])
  })

  test('a browser that takes it after all: it is checked', async ($, on) => {
    const table = await leftBy(on, BAD, true)
    table.kept.set(TRIED, { ...(table.kept.get(TRIED) as object), print: await printNow(table) })
    await startSession($)
    await settled(table)
    expect(await read(await atSpace($))).toContain('--space-2 is 8px * 2 now. The design is checked')
  })

  test('finished where every screen was looked at already: what the browser said then still holds', async ($, on) => {
    const table = await asking(on, () => false)
    const ui = await atSpace($)
    await edit(ui, table, '8px * 2', '--space-2')
    const before = looks(table).length
    // As a load of the code finds it that did not check it itself.
    const line = table.line()!
    table.writeKept('line:/work', JSON.stringify({ ...line, status: { ...line.status, design: 'working' } }))
    table.kept.set(TRIED, { version: table.versionOf('line:/work'), told: note.told, edits: note.edits, ask: looks(table).at(-1)!.ask, print: await printNow(table) })
    await startSession($)
    await pressDone()
    await settled(table)
    expect(looks(table).length).toBe(before)
    expect(table.line()?.status.design).toBe('ready')
    expect(await read(ui)).toContain(`--space-2 is 8px * 2 now. ${IGNORED}`)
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

  test('no field has the key of one before it, however each was left', async ($, on) => {
    const table = await atStudio(on)
    const ui = await atSystem($)
    const keys: unknown[] = []
    const noted = async () => keys.push((await field(ui))?.key)
    // Left by Cancel, by a value set, by Put back, and by another tab.
    for (const leave of [
      () => ui.press({ key: 'cancel' }),
      () => enter(ui, 'token', '#222'),
      () => enter(ui, 'token', '#111'),
      () => ui.press({ key: 'tab-flows' }),
    ]) {
      await ui.press({ key: 'value---color-ink' })
      await noted()
      await enter(ui, 'token', 'bluish')
      await noted()
      expect((await field(ui))?.props.value).toBe('bluish')
      await leave()
      await settled(table)
      if (!(await has(ui, 'value---color-ink'))) await ui.press({ key: 'tab-system' })
    }
    // The same text refused in the field of another value.
    await ui.press({ key: 'value---color-line' })
    await noted()
    await enter(ui, 'token', 'bluish')
    await noted()
    expect(new Set(keys).size).toBe(10)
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
  const top = 'Press a value to change it · Aa: contrast of text'

  for (const seat of [wide, { placement: 'inline' as const, bodyColumns: 56, bodyRows: 12 }]) {
    test(`its top row and its list stay as they are in ${seat.bodyRows} rows`, async ($, on) => {
      const { table, browser } = await measured(on)
      const ui = await atSystem($, 'terminal', seat)
      await drawn(table)
      expect(await read(ui)).toContain(top)
      expect(await read(ui)).toContain('4.5:1 or more is easy to read')
      browser.shut()
      await ui.tap({ key: 'value---color-ink' })
      await sends(ui, '#222')
      expect(await read(ui)).toContain(top)
      expect(await has(ui, 'value---color-line')).toBe(true)
      browser.open()
      await pressDone()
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
      expect((await ui.find({ key: 'putback' }))?.props.label).toMatch(/^Put back ink/)
      expect(await has(ui, 'fix')).toBe(true)
      expect(await has(ui, 'line')).toBe(true)
    })
  }

  for (const value of ['#222', '#bbbbbb']) {
    test(`with ${value} in six rows a colour is there, and that there are more`, async ($, on) => {
      const { table } = await measured(on)
      const seat = { placement: 'inline' as const, bodyColumns: 56, bodyRows: 6 }
      const ui = await atSystem($, 'terminal', seat)
      expect(await read(ui)).toContain(top)
      expect(await read(ui)).not.toContain('in all')
      await edit(ui, table, value)
      // Two rows are left to scroll in, which the terminal has no count under.
      expect(await read(ui)).not.toContain('Press a value')
      const count = CSS.match(/--color-/g)!.length
      expect(await read(ui)).toContain(`↕ ${count} in all`)
      await ui.press({ key: 'part-space' })
      expect(await read(ui)).toContain(`↕ ${CSS.match(/--space-/g)!.length} in all`)
      await ui.press({ key: 'part-colour' })
      expect(await has(ui, 'value---color-bg')).toBe(true)
      expect(await has(ui, 'part-colour')).toBe(true)
    })
  }

  test('in the fewest rows an open field has Cancel right below it, and nothing above', async ($, on) => {
    await measured(on)
    const ui = await atSystem($, 'terminal', { placement: 'inline', bodyColumns: 56, bodyRows: 6 })
    await ui.press({ key: 'value---color-bg' })
    expect(await read(ui)).not.toContain('Press a value')
    expect(await has(ui, 'cancel')).toBe(true)
  })

  test('refused, and changed by another meanwhile: both are said in few rows', async ($, on) => {
    const { table } = await measured(on)
    const ui = await atSystem($, 'terminal', { placement: 'inline', bodyColumns: 56, bodyRows: 8 })
    await ui.press({ key: 'value---color-ink' })
    await enter(ui, 'token', 'bluish')
    table.files[TOKENS] = CSS.replace('#111', '#333')
    await endTurn($)
    expect(await read(ui)).toContain('is not a colour')
    expect(await read(ui)).toContain('It changed meanwhile and is #333 now')
  })

  test('Put back names its token, unless the answer beside it is about that', async ($, on) => {
    const { table } = await measured(on)
    const label = async (ui: Mounted) => (await ui.find({ key: 'putback' }))?.props.label
    const ui = await atSystem($, 'terminal', { placement: 'inline', bodyColumns: 56, bodyRows: 12 })
    await edit(ui, table, '#ddd', '--color-line')
    await edit(ui, table, '#222')
    expect(await label(ui)).toMatch(/^Put back ink/)
    await ui.press({ key: 'putback' })
    await settled(table)
    expect(await read(ui)).toContain('--color-ink is #111 again')
    expect(await label(ui)).toMatch(/^Put back line/)
    // Not even where there is a row too little for all the buttons.
    await ui.unmount()
    for (const bodyColumns of [36, 44, 52]) {
      const narrow = await mounted($, 'terminal', { placement: 'inline', bodyColumns, bodyRows: 12 })
      expect(await label(narrow)).toMatch(/^Put back line/)
      await narrow.unmount()
    }
  })

  for (const bodyRows of [8, 12, 20]) {
    for (const name of ['line', 'on-accent']) {
      test(`after a failing ${name} in ${bodyRows} rows Put back names it, on every tab`, async ($, on) => {
        const { table } = await measured(on, {
          files: { [TOKENS]: CSS.replace('--color-line: #ccc;', '--color-line: #ccc; --color-on-accent: #fff;') },
        })
        const seat = { placement: 'inline' as const, bodyColumns: 56, bodyRows }
        const ui = await atSystem($, 'terminal', seat)
        await edit(ui, table, '#bbbbbb', `--color-${name}`)
        for (const tab of ['system', 'critique']) {
          await ui.press({ key: `tab-${tab}` })
          expect(await read(ui)).toContain('can’t be approved yet')
          expect((await ui.find({ key: 'putback' }))?.props.label).toMatch(new RegExp(`^Put back ${name}`))
          expect(await has(ui, 'fix')).toBe(true)
        }
        await ui.press({ key: 'tab-system' })
        expect(await has(ui, 'value---color-bg')).toBe(true)
        if (bodyRows < 16 && name === 'line') {
          // Both in the 42 columns beside the way to the line.
          const labels = await Promise.all(['fix', 'putback'].map(async key => String((await ui.find({ key }))?.props.label)))
          expect(labels.reduce((sum, label) => sum + label.length + 4, 2) <= 42).toBe(true)
        }
      })
    }
  }

  test('on the Critique tab too, beside Run it again', async ($, on) => {
    const { table } = await measured(on)
    const ui = await atSystem($, 'terminal', { bodyColumns: 72, bodyRows: 40 })
    await edit(ui, table, '#ddd', '--color-line')
    await edit(ui, table, '#bbbbbb')
    await ui.press({ key: 'tab-critique' })
    expect((await ui.find({ key: 'putback' }))?.props.label).toMatch(/^Put back/)
    await startSession($)
    await settled(table)
    expect((await ui.find({ key: 'putback' }))?.props.label).toMatch(/^Put back/)
  })

  test('in few rows an answer is one row, and gives way to an open field', async ($, on) => {
    const { table } = await measured(on)
    const ui = await atSystem($, 'terminal', { placement: 'inline', bodyColumns: 56, bodyRows: 8 })
    await edit(ui, table, '#222')
    expect(await read(ui)).toContain('--color-ink is #222 now, and checked.')
    expect(await read(ui)).not.toContain('waits for your approval')
    await ui.press({ key: 'value---color-ink' })
    await enter(ui, 'token', 'bluish')
    expect(await read(ui)).toContain('Not a colour')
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
