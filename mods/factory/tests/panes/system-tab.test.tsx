import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import {
  DESIGN,
  SURFACES,
  TOKENS,
  atStudio,
  drawn,
  enter,
  mounted,
  settled,
} from '../fixtures/studio'
import type { Table } from '../fixtures/studio'
import { CHROME } from '../fixtures/browser'
import { GOOD } from '../fixtures/design'
import { atDesign, designReady } from '../fixtures/lines'
import { endTurn, has, paneHost, read, startTurn } from '../fixtures/pane'
import type { Mounted } from '../fixtures/pane'
import { studio } from '../fixtures/person'

const wide = { bodyColumns: 80, bodyRows: 40 }

/** The System tab, at one of its parts. */
async function atSystem($: Engine, part?: string, surface?: Parameters<typeof mounted>[1], seat = wide) {
  const ui = await mounted($, surface, seat)
  await ui.press({ key: 'tab-system' })
  if (part) await ui.press({ key: `part-${part}` })

  return ui
}

const inputs = (ui: Mounted) => ui.findAll({ type: 'Input' })

/** Gives a token a value as the person does. */
async function edit(ui: Mounted, table: Table, name: string, value: string) {
  await ui.press({ key: `value-${name}` })
  await enter(ui, 'token', value)
  await settled(table)
  await drawn(table)
}

/** The good design with other tokens. */
const withTokens = (css: string) => ({ files: { [TOKENS]: css } })

describe('the System tab', () => {
  test('each colour with its value and what it comes to on the background', async ($, on) => {
    await atStudio(on)
    const text = await read(await atSystem($))
    for (const each of ['ink', '#111', '18.88:1', 'line', '#ccc', 'Aa: contrast of text']) {
      expect(text).toContain(each)
    }
    // A line is no text, so it is neither judged as one nor given a ratio,
    // which beside "4.5:1 or more is easy to read" would look like a fault.
    expect(text).not.toContain('fails AA')
    expect(text).not.toContain('1.60:1')
    expect(text).not.toMatch(/\b[1-3]\.\d\d:1/)
  })

  test('with no colour for text there is no word on contrast', async ($, on) => {
    await atStudio(on, designReady(), withTokens(':root{--color-bg:#fff;--color-line:#ccc;--color-accent:#a00}'))
    const text = await read(await atSystem($))
    expect(text).toContain('line')
    expect(text).not.toContain('contrast')
    expect(text).not.toContain(':1')
  })

  test('editing a colour writes the file and says that it fails', async ($, on) => {
    const table = await atStudio(on)
    const ui = await atSystem($)
    await edit(ui, table, '--color-ink', '#bbbbbb')
    expect(table.files[TOKENS]).toContain('--color-ink: #bbbbbb;')
    expect(table.files[TOKENS]).toBe(
      String(GOOD[TOKENS]).replace('--color-ink: #111', '--color-ink: #bbbbbb'),
    )
    const failing = (await ui.findAll({ type: 'Text' })).filter(({ text }) =>
      text?.includes('fails AA'),
    )
    expect(failing).toHaveLength(1)
    expect(failing[0]!.props.color).toBe('error')
    expect(await read(ui)).toContain('1.91:1')
    // No field is left open, and Claude was asked nothing.
    expect(await inputs(ui)).toHaveLength(0)
    expect(table.prompts).toEqual([])
  })

  test('it is said at once, before the check is through', async ($, on) => {
    let isShut = false
    let open = () => {}
    const wait = new Promise<void>(resolve => (open = resolve))
    const table = await atStudio(on, designReady(), {}, async () => {
      if (isShut) await wait
      return JSON.stringify({ w: 390, h: 800, bg: '#fff', paint: [], png: '' })
    })
    const ui = await atSystem($)
    await drawn(table)
    isShut = true
    await ui.press({ key: 'value---color-ink' })
    const sent = enter(ui, 'token', '#bbbbbb')
    await drawn(table)
    expect(await read(ui)).toContain('fails AA')
    expect(await read(ui)).toContain('Checking the design with the new value')
    open()
    await sent
  })

  test('a value that would break the file is refused and nothing is written', async ($, on) => {
    const table = await atStudio(on)
    const ui = await atSystem($)
    await ui.press({ key: 'value---color-ink' })
    await enter(ui, 'token', 'red; }')
    await settled(table)
    expect(table.files[TOKENS]).toBe(GOOD[TOKENS]!)
    expect(table.line()?.systemVersion).toBe(designReady().systemVersion)
    expect(await read(ui)).toContain('can’t hold ; { }')
    // What was typed is there to be mended.
    expect((await inputs(ui))[0]?.props.value).toBe('red; }')
    await enter(ui, 'token', 'red')
    await settled(table)
    expect(table.files[TOKENS]).toContain('--color-ink: red;')
  })

  test('one field at a time, and it can be left', async ($, on) => {
    const table = await atStudio(on)
    const ui = await atSystem($)
    expect(await inputs(ui)).toHaveLength(0)
    await ui.press({ key: 'value---color-ink' })
    await ui.press({ key: 'value---color-line' })
    expect((await inputs(ui)).map(({ props }) => props.label)).toEqual(['--color-line'])
    await ui.press({ key: 'cancel' })
    expect(await inputs(ui)).toHaveLength(0)
    await ui.press({ key: 'value---color-line' })
    await ui.press({ key: 'tab-screens' })
    await ui.press({ key: 'tab-system' })
    expect(await inputs(ui)).toHaveLength(0)
    expect(table.files[TOKENS]).toBe(GOOD[TOKENS]!)
  })

  test('the field takes the keys, which a click leaves in the chat', async ($, on) => {
    const asked: string[] = []
    await atStudio(on)
    on('ui.open', (_$, e) => {
      asked.push(`open ${e.id} ${e.focus === true}`)

      return { value: { isPlaced: true } }
    })
    const ui = await atSystem($)
    await ui.press({ key: 'value---color-ink' })
    // Which element gets them the kit does not say; it was seen on a terminal.
    expect(asked).toEqual(['open studio true'])
    await enter(ui, 'token', 'bluish')
    expect(asked).toHaveLength(2)
    await ui.press({ key: 'cancel' })
    expect(asked).toHaveLength(3)
  })

  test('in few rows why it is refused stands under the field, in the row of Cancel', async ($, on) => {
    // No more scrolls there than the field, which has the keys, and this row.
    await atStudio(on)
    const ui = await atSystem($, undefined, 'terminal', { bodyColumns: 56, bodyRows: 6 })
    await ui.press({ key: 'value---color-ink' })
    await enter(ui, 'token', 'bluish')
    const [text] = (await ui.findAll({ type: 'Text' })).filter(each =>
      each.text?.startsWith('Not a colour. Type one like #2a1f1a'),
    )
    expect(text?.props.wrap).toBe('end')
    const [field] = await inputs(ui)
    const drawing = JSON.stringify(await ui.drawn())
    const order = [`"${String(field?.key)}"`, '"cancel"', 'Not a colour'].map(each => drawing.indexOf(each))
    expect(order.every(each => each >= 0)).toBe(true)
    expect(order).toEqual([...order].sort((one, other) => one - other))
  })

  test('the value it has already changes nothing', async ($, on) => {
    const table = await atStudio(on)
    const ui = await atSystem($)
    await edit(ui, table, '--color-ink', ' #111 ')
    expect(table.line()?.systemVersion).toBe(designReady().systemVersion)
    expect(await inputs(ui)).toHaveLength(0)
  })

  test('a good value has the design ready again, and can be put back', async ($, on) => {
    const table = await atStudio(on)
    const ui = await atSystem($)
    expect(await has(ui, 'putback')).toBe(false)
    await edit(ui, table, '--color-ink', '#222')
    expect(table.line()?.status.design).toBe('ready')
    expect(await has(ui, 'approve')).toBe(true)
    expect((await ui.find({ key: 'putback' }))?.props.label).toBe('Put back ink #111')
    await ui.press({ key: 'putback' })
    await settled(table)
    expect(table.files[TOKENS]).toBe(GOOD[TOKENS]!)
    expect(table.line()?.status.design).toBe('ready')
    expect(await has(ui, 'putback')).toBe(false)
  })

  test('text that fails keeps the design from being ready, with two ways out', async ($, on) => {
    const table = await atStudio(on, designReady(), {}, shot =>
      JSON.stringify({
        w: shot.width,
        h: 800,
        bg: 'rgb(255, 255, 255)',
        paint: [
          {
            k: 'text', x: 0, y: 20, w: 50, s: 'The bill', size: 16, weight: 400, family: 'serif',
            color: String(table.files[TOKENS]).includes('#bbbbbb') ? 'rgb(187, 187, 187)' : 'rgb(0, 0, 0)',
          },
        ],
        png: '',
      }),
    )
    const ui = await atSystem($)
    await edit(ui, table, '--color-ink', '#bbbbbb')
    expect(table.line()?.status.design).toBe('working')
    expect(await read(ui)).toContain('--color-ink is #bbbbbb now.')
    expect(await has(ui, 'fix')).toBe(true)
    expect(await has(ui, 'approve')).toBe(false)
    for (const tab of ['critique', 'screens', 'system']) {
      await ui.press({ key: `tab-${tab}` })
      expect(await has(ui, 'putback')).toBe(true)
    }
    await ui.press({ key: 'putback' })
    await settled(table)
    await drawn(table)
    expect(table.line()?.status.design).toBe('ready')
    expect(await has(ui, 'approve')).toBe(true)
  })

  test('where contrast cannot be checked, that is said', async ($, on) => {
    const table = await atStudio(on)
    delete table.files[CHROME]
    const ui = await atSystem($)
    await edit(ui, table, '--color-ink', '#bbbbbb')
    expect(await read(ui)).toContain(
      '--color-ink is #bbbbbb now. Text in it is hard to read on the background (1.91:1, it needs 4.5:1).',
    )
    expect(await has(ui, 'approve')).toBe(true)
    expect(await read(ui)).not.toContain('is checked')
    expect(await read(ui)).toContain('fails AA')
    expect(await has(ui, 'putback')).toBe(true)
  })

  test('many texts that fail are summed up, and Claude gets each', async ($, on) => {
    const table = await atStudio(on, designReady(), {}, shot => {
      const isFaint = String(table.files[TOKENS]).includes('#bbbbbb')

      return JSON.stringify({
        w: shot.width,
        h: 800,
        bg: 'rgb(255, 255, 255)',
        paint: ['Soup', 'Bread', 'Wine'].map((s, at) => ({
          k: 'text', x: 0, y: 20 + at * 20, w: 50, s, size: 16, weight: 400, family: 'serif',
          color: isFaint ? 'rgb(187, 187, 187)' : 'rgb(0, 0, 0)',
        })),
        png: '',
      })
    })
    const ui = await atSystem($)
    await edit(ui, table, '--color-ink', '#bbbbbb')
    const text = await read(ui)
    expect(text).toContain(
      '12 texts on 3 screens are too faint now, like “Soup” on history: 1.91:1, where 4.5:1 is needed.',
    )
    expect(text).not.toContain('Bread')
    await ui.press({ key: 'fix' })
    await settled(table)
    expect([...table.told(), ...table.prompts].join()).toContain('Bread')
  })

  test('the other parts, each with its tokens', async ($, on) => {
    await atStudio(on, designReady(), {
      files: {
        [TOKENS]:
          ':root{--color-bg:#fff;--font-body:serif;--text-m:1.0625rem;--space-2:8px;--radius-s:6px;--shadow-1:0 1px 2px #0003;--motion-quick:120ms}',
        [`${DESIGN}/system.md`]: '# System\n## Components\n- Button: the way on; default, focus\n',
      },
    })
    const ui = await atSystem($, 'type')
    expect(await read(ui)).toMatch(/body[\s\S]*m[\s\S]*= 17px/)
    await ui.press({ key: 'part-space' })
    expect(await read(ui)).toContain('8px')
    await ui.press({ key: 'part-shape' })
    const shape = await read(ui)
    for (const each of ['6px', '0 1px 2px #0003', '120ms']) expect(shape).toContain(each)
    await ui.press({ key: 'part-components' })
    const list = await read(ui)
    for (const each of ['Button', 'the way on', 'default, focus']) expect(list).toContain(each)
  })

  test('with no components listed it says how to get them', async ($, on) => {
    await atStudio(on)
    const ui = await atSystem($, 'components')
    expect(await read(ui)).toContain('No components are listed yet.')
  })

  for (const surface of SURFACES) {
    test(`samples are drawn off the terminal alone: ${surface}`, async ($, on) => {
      await atStudio(
        on,
        designReady(),
        withTokens(
          `:root{--color-bg:#fff;--color-ink:#111;--font-x:"a</text><script>",serif;--text-m:17px;--space-2:8px;--radius-o:50%;--shadow-1:0 4px 8px rgb(0 0 0/.2)}`,
        ),
      )
      const ui = await atSystem($, undefined, surface)
      for (const part of ['colour', 'type', 'space', 'shape']) {
        await ui.press({ key: `part-${part}` })
        const samples = await ui.findAll({ type: 'Svg' as never })
        expect(samples.length > 0).toBe(surface !== 'terminal')
        for (const { props } of samples) {
          expect(String(props.source)).not.toContain('<script')
          expect(String(props.source)).not.toContain('NaN')
          expect(props.alt).toBeTruthy()
        }
      }
    })
  }

  test('what can’t be measured or read is said, and shows no error', async ($, on) => {
    await atStudio(
      on,
      designReady(),
      withTokens(
        ':root{--color-ink:var(--color-gone);--color-glass:color-mix(in srgb, red, blue);--odd:1px;--space-1:4px',
      ),
    )
    const ui = await atSystem($)
    const text = await read(ui)
    expect(text).toContain('There is no --color-bg')
    expect(text).toContain('not measured')
    expect(text).not.toContain('NaN')
    expect(text).toContain('tokens.css')
    expect(await has(ui, 'mend')).toBe(true)
  })

  test('sixty tokens, and no file at all', async ($, on) => {
    const table = await atStudio(
      on,
      designReady(),
      withTokens(
        `:root{--color-bg:#fff;${Array.from({ length: 60 }, (_, i) => `--color-shade-number-${i}:#${String(i + 100)}`).join(';')}}`,
      ),
    )
    const ui = await atSystem($, undefined, 'terminal', { bodyColumns: 56, bodyRows: 20 })
    expect(await read(ui)).toContain('shade-number-59')
    expect(await has(ui, 'approve')).toBe(true)
    expect(await has(ui, 'line')).toBe(true)
    delete table.files[TOKENS]
    await endTurn($)
    expect(await read(ui)).toContain('There are no tokens yet.')
  })

  test('while Claude makes the design there is nothing to press', async ($, on) => {
    await atStudio(on, atDesign())
    await startTurn($)
    const ui = await atSystem($)
    expect(await read(ui)).toContain('#111')
    expect(await has(ui, 'value---color-ink')).toBe(false)
  })

  for (const surface of SURFACES) {
    test(`after approval it is for looking only: ${surface}`, async ($, on) => {
      const table = await atStudio(on)
      const ui = await atSystem($, undefined, surface)
      await ui.press({ key: 'approve' })
      await settled(table)
      await drawn(table)
      expect(table.line()?.station).toBe('build')
      expect(await read(ui)).toContain('#111')
      expect(await inputs(ui)).toHaveLength(0)
      for (const key of ['value---color-ink', 'putback', 'mend', 'approve']) {
        expect(await has(ui, key)).toBe(false)
      }
    })
  }

  for (const rows of [4, 5, 8, 12, 15, 16, 40]) {
    test(`in ${rows} rows the way to approve and to every tab is there`, async ($, on) => {
      await atStudio(on)
      const ui = await mounted($, 'terminal', { placement: 'inline', bodyColumns: 56, bodyRows: rows })
      for (const tab of ['system', 'critique', 'flows', 'screens']) {
        await ui.press({ key: `tab-${tab}` })
        expect(await has(ui, 'approve')).toBe(true)
        expect(await has(ui, 'line')).toBe(true)
      }
    })
  }
})

describe('/studio system', () => {
  test('shows the tab, and one of its parts', async ($, on) => {
    await atStudio(on)
    paneHost(on)
    expect(await studio($, 'system')).toContain('Studio shown')
    const ui = await mounted($, 'terminal', wide)
    expect(await read(ui)).toContain('● System')
    expect(await studio($, 'system type')).toContain('Studio shown')
    expect(await read(ui)).toContain('● Type')
  })

  test('answers in text where no pane opens', async ($, on) => {
    await atStudio(on)
    paneHost(on, { isPlaced: false })
    const text = await studio($, 'system')
    for (const each of ['--color-ink: #111', '18.88:1 on --color-bg', '--space-1: 4px', 'Components']) {
      expect(text).toContain(each)
    }
    expect(text).toContain('--color-line: #ccc\n')
    expect(text).not.toContain('1.60:1')
  })
})
