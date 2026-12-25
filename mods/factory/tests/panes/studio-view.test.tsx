import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, RenderSurface } from 'claude-code'

import { rowsWrapped } from '../../hooks/panes/fold'
import { CHROME } from '../fixtures/browser'
import { atDesign, designReady } from '../fixtures/lines'
import { endTurn, has, mountedAs, paneHost, read, until } from '../fixtures/pane'
import type { Mounted } from '../fixtures/pane'
import { factory, studio } from '../fixtures/person'
import {
  SCREENS,
  VARIANTS,
  answerOf,
  at,
  atItself,
  atStudio,
  drawn,
  field,
  mounted,
  page,
  picture,
  pngOf,
  variantAt,
  words,
} from '../fixtures/studio'
import type { Table } from '../fixtures/studio'

type Node = { type?: string; key?: string; props?: Record<string, unknown>; children?: unknown[] }

/** Every element of the drawing, in the order it stands. */
async function inOrder(ui: Mounted): Promise<Node[]> {
  const all: Node[] = []
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk)
    if (typeof node !== 'object' || node === null) return

    all.push(node as Node)
    walk((node as Node).children)
  }
  walk(await ui.drawn())

  return all
}

const placeOfKey = (all: Node[], key: string) =>
  all.findIndex(node => (node.props?.key ?? node.key) === key)

describe('a picture that failed', () => {
  /** One picture that came, and a change whose picture does not. */
  const failsLater = async ($: Engine, on: On, surface: RenderSurface = 'desktop') => {
    let isBroken = false
    const table = await atStudio(on, designReady(), {}, shot =>
      isBroken
        ? { exitCode: 1, stderr: 'the page took longer than 25 seconds to read' }
        : JSON.stringify(answerOf(shot)),
    )
    const ui = await mounted($, surface)
    await drawn(table)
    isBroken = true
    table.files[at('home')] = page(['default', '<h1>The new bill</h1>'])
    await endTurn($)
    await drawn(table)

    return { table, ui, mend: () => (isBroken = false) }
  }

  test('takes the one before away: the outline, why, and Try again', async ($, on) => {
    const { table, ui, mend } = await failsLater($, on)
    const text = await read(ui)

    expect(await picture(ui)).toBeUndefined()
    expect(text).toContain('The new bill')
    expect(text).toContain(
      'No picture of home: the page took longer than 25 seconds to read.',
    )
    expect(text).not.toContain('before the last change')
    expect(text).toContain('There is no picture of home as it is now.')
    mend()
    await ui.press({ key: 'try-again' })
    await drawn(table)
    expect(await picture(ui)).toBeDefined()
    expect(await read(ui)).not.toContain('There is no picture')
  })

  test('Approve works for what the files hold now', async ($, on) => {
    const { table, ui } = await failsLater($, on)
    await ui.press({ key: 'approve' })
    await until(table.clock, async () => table.line()?.station === 'build')
    expect(table.line()?.station).toBe('build')
  })

  test('what went wrong in the machine reaches the log, not the person', async ($, on) => {
    const table = await atStudio(on, designReady(), {}, () => ({
      exitCode: 3,
      stderr: 'TypeError: Cannot read properties of undefined',
    }))
    const ui = await mounted($)
    await drawn(table)
    expect(await read(ui)).toContain('The picture of home did not come out.')
    expect(await read(ui)).not.toMatch(/TypeError|undefined/)
    expect(await has(ui, 'try-again')).toBe(true)
  })

  test('for want of a browser is tried again after a turn', async ($, on) => {
    const table = await atStudio(on, designReady())
    delete table.files[CHROME]
    const ui = await mounted($)
    await drawn(table)
    expect(await read(ui)).toContain('Pictures need Chrome, Chromium or Edge')
    table.files[CHROME] = ''
    await endTurn($)
    await drawn(table)
    expect(await picture(ui)).toBeDefined()
  })
})

describe('without a browser', () => {
  test('Claude can be asked to get one, and holds nothing up', async ($, on) => {
    const table = await atStudio(on, designReady())
    delete table.files[CHROME]
    const ui = await mounted($)
    await drawn(table)
    await ui.press({ key: 'browser' })
    await table.clock.settle()

    expect(table.prompts).toHaveLength(1)
    expect(table.prompts[0]).toMatch(/Chromium.*170 MB.*Ask me before/s)
    expect(table.told().join('\n')).toContain('playwright install')
    expect(table.line()?.status.design).toBe('ready')
    expect(await read(ui)).toContain('Claude asks you before it downloads the browser.')
    expect(await has(ui, 'approve')).toBe(true)
    await ui.press({ key: 'approve' })
    await until(table.clock, async () => table.line()?.station === 'build')
    expect(table.line()?.station).toBe('build')
  })
})

describe('a drawing and what comes beside it', () => {
  test('state refused while it is drawn costs no picture and shows no error', async ($, on) => {
    let refusals = 0
    const table = await atStudio(on, designReady(), {
      refusesState: key => key === 'pictures' && refusals < 3 && refusals++ < 3,
    })
    const ui = await mounted($, 'desktop')
    await drawn(table)
    await table.clock.advance(1000)
    await drawn(table)
    expect(refusals).toBe(3)
    expect(await words(ui)).toContain('home default')
    expect(await read(ui)).not.toMatch(/dispatched|state\.set/)
  })

  test('each file is read once for a drawing', async ($, on) => {
    const reads: string[] = []
    const table = await atStudio(on, designReady(), {
      disk: { isDown: path => reads.push(path) < 0 },
    })
    const ui = await mounted($)
    await drawn(table)
    reads.length = 0
    await ui.press({ key: 'width-1440' })
    await drawn(table)
    reads.length = 0
    // Its picture is there.
    await ui.press({ key: 'width-390' })
    await drawn(table)
    expect(reads.filter(path => path.endsWith('tokens.css'))).toHaveLength(1)
  })

  test('no more than eight pictures are kept', async ($, on) => {
    const names = Array.from({ length: 10 }, (_, i) => `z${i}`)
    const table = await atStudio(on, designReady(), {
      files: Object.fromEntries(names.map(name => [at(name), SCREENS[at('home')]!])),
    })
    const ui = await mounted($)
    await drawn(table)
    for (let i = 0; i < 9; i++) {
      await ui.press({ key: 'next' })
      await drawn(table)
    }
    const { length } = table.shots
    for (let i = 0; i < 7; i++) {
      await ui.press({ key: 'prev' })
      await drawn(table)
    }
    expect(table.shots).toHaveLength(length)
    await ui.press({ key: 'prev' })
    await drawn(table)
    expect(table.shots).toHaveLength(length + 1)
  })

  test('a variant that goes while it is on show gives way to the screen', async ($, on) => {
    const table = await atStudio(on, designReady(), { files: VARIANTS })
    const ui = await mounted($, 'desktop')
    await ui.press({ key: 'look-b' })
    await drawn(table)
    delete table.files[variantAt('home-b')]
    await endTurn($)
    await drawn(table)
    expect(await words(ui)).toContain('home default 390')
    expect(await read(ui)).toContain('● Original')
    expect(await has(ui, 'look-a')).toBe(true)
  })

  test('one that goes as it is drawn gives way to the screen at once', async ($, on) => {
    let goes = false
    const gone = variantAt('home-b')
    const table: Pick<Table, 'files' | 'clock' | 'shots' | 'runs'> = await atStudio(on, designReady(), {
      files: VARIANTS,
      disk: {
        // Gone as it is read, and there again for the next drawing, which begins
        // with the brief: no later one puts right what one of them does wrong.
        isDown: path => {
          if (goes && path === gone) delete table.files[gone]
          if (path.endsWith('/brief.md')) table.files[gone] = VARIANTS[gone]!

          return false
        },
      },
    })
    const ui = await mounted($, 'desktop')
    await ui.press({ key: 'look-b' })
    await drawn(table)
    expect(await words(ui)).toContain('home-b default')
    goes = true
    await endTurn($)
    await drawn(table)
    expect(await words(ui)).toContain('home default 390')
    expect(await read(ui)).toContain('● Original')
    expect(await has(ui, 'look-b')).toBe(false)
    expect(await has(ui, 'look-a')).toBe(true)
  })

  test('the next three variants begin with no picture of the last', async ($, on) => {
    let isShut = false
    const never = new Promise<void>(() => {})
    const table = await atStudio(on, designReady(), { files: VARIANTS }, async shot => {
      if (isShut) await never
      return JSON.stringify(answerOf(shot))
    })
    const ui = await mounted($, 'desktop')
    await ui.press({ key: 'look-a' })
    await drawn(table)
    await ui.press({ key: 'look-b' })
    await drawn(table)
    await ui.press({ key: 'use' })
    await drawn(table)
    isShut = true
    for (const letter of ['a', 'b', 'c']) {
      table.files[variantAt(`home-${letter}`)] = page(['default', `<h1>2 ${letter}</h1>`])
    }
    await endTurn($)
    await ui.press({ key: 'look-a' })
    await drawn(table)
    expect(await picture(ui)).toBeUndefined()
    expect(await read(ui)).toContain('Drawing home')
    expect(await read(ui)).not.toContain('before the last change')
  })
})

describe('where things stand', () => {
  test('the variants stand right above the picture, with the choice', async ($, on) => {
    const table = await atStudio(on, designReady(), { files: VARIANTS })
    const ui = await mounted($, 'desktop')
    await ui.press({ key: 'look-b' })
    await drawn(table)
    expect(await read(ui)).toContain('Variants:')
    expect((await ui.find({ key: 'use' }))?.props.label).toBe('Use B')

    const all = await inOrder(ui)
    const use = placeOfKey(all, 'use')
    const image = all.findIndex(({ type }) => type === 'Svg')
    expect(placeOfKey(all, 'state-default') < use).toBe(true)
    expect(use < image && image > 0).toBe(true)
    const between = all.slice(use + 1, image).filter(({ type }) => type === 'Button')
    expect(between).toEqual([])
  })

  test('the header says the state in words', async ($, on) => {
    const table = await atStudio(on, atDesign())
    await atItself($)
    const ui = await mounted($)
    expect(await read(ui)).toContain('a-recipe-app · Design 2/5 · not finished yet')
    await $.turn.start({ text: 'go', turnId: 't1' })
    expect(await read(ui)).toContain('a-recipe-app · Design 2/5 · Claude is at work')
    await endTurn($)
    await table.clock.settle()
    expect(await read(ui)).toContain('not finished yet')
  })

  test('many screens are not all named: which of how many', async ($, on) => {
    await atStudio(on, designReady(), {
      files: Object.fromEntries(
        Array.from({ length: 12 }, (_, i) => [at(`screen-${i}`), 'x']),
      ),
    })
    const ui = await mounted($)
    expect(await read(ui)).toContain('1 of 15')
    expect(await has(ui, 'screen-split')).toBe(false)
  })

  test('the keys begin at Next', async ($, on) => {
    await atStudio(on)
    const ui = await mounted($)
    const own = (await ui.findAll({ type: 'Button' })).filter(
      ({ props }) => props.autoFocus,
    )
    expect(own.map(({ key }) => key)).toEqual(['next'])
  })

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    test(`a letter goes through the screens on the terminal alone: ${surface}`, async ($, on) => {
      await atStudio(on)
      const ui = await mounted($, surface)
      const keys = (await ui.findAll({ type: 'Button' })).flatMap(
        ({ key, props }) => (props.hotkey ? [`${key} ${props.hotkey}`] : []),
      )
      expect(keys).toEqual(surface === 'terminal' ? ['prev p', 'next n'] : [])
    })
  }

  test('nothing says unfinished while a choice is put in place', async ($, on) => {
    const texts: string[] = []
    let ui: Mounted | undefined
    const table = await atStudio(on, designReady(), { files: VARIANTS }, async shot => {
      if (ui) texts.push(await read(ui))
      return JSON.stringify(answerOf(shot))
    })
    ui = await mounted($)
    await ui.press({ key: 'look-b' })
    await drawn(table)
    await ui.press({ key: 'use' })
    await drawn(table)
    expect(texts.join()).toContain('Putting your choice')
    for (const text of texts.filter(each => each.includes('Putting your choice'))) {
      expect(text).not.toContain('is not finished yet')
    }
  })
})

describe('in few rows', () => {
  const short = ($: Engine, bodyRows: number, bodyColumns = 56) =>
    mounted($, 'terminal', { placement: 'inline', bodyColumns, bodyRows })

  test('in 6 the screen is there, the field gives way, and Approve is there', async ($, on) => {
    const table = await atStudio(on, designReady(), { env: { TMUX: 'x' } })
    const ui = await short($, 6)
    await drawn(table)
    expect(await read(ui)).toContain('The bill')
    expect(await has(ui, 'approve')).toBe(true)
    expect(await has(ui, 'line')).toBe(true)
    expect(await field(ui)).toBeDefined()
    expect(await read(ui)).not.toContain('Or type')
  })

  test('in 4 the words for a change are for the chat', async ($, on) => {
    const table = await atStudio(on, designReady(), { env: { TMUX: 'x' } })
    const ui = await short($, 4)
    await drawn(table)
    expect(await field(ui)).toBeUndefined()
    expect(await has(ui, 'approve')).toBe(true)
    expect(await read(ui)).toContain('The bill')
  })

  test('with variants on show too', async ($, on) => {
    const table = await atStudio(on, designReady(), { files: VARIANTS })
    const ui = await short($, 5)
    await ui.press({ key: 'look-b' })
    await drawn(table)
    // The first row, the variants and the last one: two are the screen's.
    expect(await picture(ui)).toBeDefined()
    expect(await field(ui)).toBeUndefined()
    expect(await has(ui, 'width-390')).toBe(false)
    expect(await has(ui, 'use')).toBe(true)
    expect(await read(ui)).toContain('Choose one, then you can approve.')
  })

  const PICTURES = {
    'with pictures': {},
    'with no browser': { isWithout: true },
    'with pictures that fail': { fails: { exitCode: 3, stderr: 'x' } },
  } as Record<string, { isWithout?: true; fails?: { exitCode: number; stderr: string } }>

  for (const [how, { isWithout, fails }] of Object.entries(PICTURES)) {
    for (const rows of [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]) {
      test(`in ${rows} ${how} nothing jumps between the original and a variant`, async ($, on) => {
        const table = await atStudio(on, designReady(), { files: VARIANTS }, shot =>
          fails ?? JSON.stringify(answerOf(shot)),
        )
        if (isWithout) delete table.files[CHROME]
        const ui = await short($, rows)
        await drawn(table)
        const controls = async () => [
          await has(ui, 'width-390'),
          (await field(ui)) !== undefined,
        ]
        const before = await controls()
        expect(before[0]).toBe(rows > 5)
        expect(await read(ui)).not.toContain('Approving takes')
        expect(await read(ui)).not.toContain('There is no picture')
        // It is told where the picture would be.
        if (isWithout) expect(await read(ui)).toContain('Pictures need')
        if (fails) expect(await read(ui)).toContain('did not come out')
        expect(await has(ui, 'approve')).toBe(true)
        await ui.press({ key: 'look-b' })
        await drawn(table)
        expect(await controls()).toEqual(before)
      })
    }
  }

  test('an approval there says that it was of the originals', async ($, on) => {
    const table = await atStudio(on, designReady(), { files: VARIANTS })
    const ui = await short($, 6)
    await drawn(table)
    await ui.press({ key: 'approve' })
    await drawn(table)
    expect(table.line()?.station).toBe('build')
    expect(await read(ui)).toContain('Design approved, with the original screens.')
  })

  test('on a screen without variants the note about the others stays', async ($, on) => {
    const table = await atStudio(on, designReady(), { files: VARIANTS })
    const ui = await short($, 8)
    await ui.press({ key: 'next' })
    await drawn(table)
    expect(await read(ui)).toContain('Approving takes the original screens.')
  })

  test('away from the screens it is said which has the choice', async ($, on) => {
    await atStudio(on, designReady(), { files: VARIANTS })
    const ui = await short($, 6)
    await ui.press({ key: 'look-b' })
    await ui.press({ key: 'tab-flows' })
    expect(await read(ui)).toContain('Choose a variant of home first.')
    expect(await read(ui)).not.toContain('Choose one')
  })

  test('in 5 what is told goes below the screen, not over its two rows', async ($, on) => {
    const table = await atStudio(on, atDesign(), { files: VARIANTS })
    await atItself($)
    const ui = await short($, 5)
    await drawn(table)
    const all = await inOrder(ui)
    const image = all.findIndex(({ type }) => type === 'Image')
    const told = all.findIndex(({ children }) =>
      String(children).includes('The design is not finished yet'),
    )
    expect(image > 0).toBe(true)
    expect(told > image).toBe(true)
    expect(told < placeOfKey(all, 'check')).toBe(true)
  })

  test('a picture that is cut says where it is whole', async ($, on) => {
    const table = await atStudio(on, designReady(), {}, shot =>
      JSON.stringify({ ...answerOf(shot), png: pngOf(390, 2000) }),
    )
    const ui = await short($, 10)
    await drawn(table)
    expect(await read(ui)).toContain(
      'A wider window shows the whole screen beside the chat.',
    )
  })

  test('things side by side wrap as they are drawn', () => {
    expect(rowsWrapped([], 40, 2)).toBe(0)
    expect(rowsWrapped([10, 10, 10], 34, 2)).toBe(1)
    expect(rowsWrapped([10, 10, 10], 33, 2)).toBe(2)
    expect(rowsWrapped([50, 10], 40, 2)).toBe(2)
  })
})

describe('the file on screen in the browser', () => {
  const MAC = { sysname: 'Darwin', isHosted: false, surfaces: ['terminal'] as RenderSurface[] }

  const sitting = async (
    $: Engine,
    on: On,
    given: Partial<typeof MAC> = {},
    env: Record<string, string> = {},
  ) => {
    const opened: (readonly string[])[] = []
    const table = await atStudio(
      on,
      designReady(),
      {
        files: VARIANTS,
        env: { TERM_PROGRAM: 'Apple_Terminal', ...env },
        machine: { ...MAC, ...given },
      },
      ({ argv }) => (opened.push(argv), ''),
    )
    const ui = await mounted($)
    await drawn(table)

    return { table, ui, opened }
  }

  test('opens by the person’s press, on their own machine', async ($, on) => {
    const { ui, opened } = await sitting($, on)
    await ui.press({ key: 'open' })
    await ui.press({ key: 'look-b' })
    await ui.press({ key: 'open' })
    expect(opened).toEqual([
      ['open', at('home')],
      ['open', variantAt('home-b')],
    ])
  })

  test('on a Linux with a screen as well', async ($, on) => {
    const { ui, opened } = await sitting(
      $,
      on,
      { sysname: 'Linux' },
      { DISPLAY: ':0' },
    )
    await ui.press({ key: 'open' })
    expect(opened).toEqual([['xdg-open', at('home')]])
  })

  test('it says that the page has every state, where there are more', async ($, on) => {
    const { table, ui } = await sitting($, on)
    const all = 'The page shows all states, one below the other.'
    expect(await read(ui)).not.toContain(all)
    await ui.press({ key: 'next' })
    await drawn(table)
    expect(await has(ui, 'open')).toBe(true)
    expect(await read(ui)).toContain(all)
  })

  test('not one that a link leads out to', async ($, on) => {
    const { table, ui, opened } = await sitting($, on)
    delete table.files[at('home')]
    await ui.press({ key: 'open' })
    expect(opened).toEqual([])
  })

  test('not one that holds code, which it says in place of the way there', async ($, on) => {
    const { table, ui, opened } = await sitting($, on)
    const told =
      'This page holds something the factory does not allow in a mockup, so it is not opened there. Ask Claude to take it out.'
    expect(await read(ui)).not.toContain(told)
    // Changed after it was drawn: the press reads the file as it is.
    table.files[at('home')] += '<script>fetch("http://localhost:3000")</script>'
    await ui.press({ key: 'open' })
    expect(opened).toEqual([])
    await ui.press({ key: 'next' })
    await ui.press({ key: 'prev' })
    await drawn(table)
    expect(await has(ui, 'open')).toBe(false)
    expect(await read(ui)).toContain(told)
    expect(await read(ui)).not.toContain('.factory/design/screens/home.html')
  })

  test('nor a variant that does', async ($, on) => {
    const { table, ui, opened } = await sitting($, on)
    table.files[variantAt('home-b')] += '<p onclick="go()">x</p>'
    await ui.press({ key: 'look-b' })
    await drawn(table)
    expect(await has(ui, 'open')).toBe(false)
    expect(await read(ui)).toContain('This page holds something the factory does not allow')
    expect(opened).toEqual([])
  })

  for (const [why, given, env] of [
    ['a hosted session', { isHosted: true }, {}],
    ['a session over SSH', {}, { SSH_CONNECTION: '1' }],
    ['one looked at from two places', { surfaces: ['terminal', 'desktop'] }, {}],
    ['one Claude started', {}, { CLAUDE_CODE_CHILD_SESSION: '1' }],
    ['Windows, where nobody has tried it', { sysname: 'Windows_NT' }, {}],
    ['a Linux with no screen', { sysname: 'Linux' }, {}],
  ] as [string, Partial<typeof MAC>, Record<string, string>][]) {
    test(`${why}: the path is named`, async ($, on) => {
      const { ui } = await sitting($, on, given, env)
      expect(await has(ui, 'open')).toBe(false)
      expect(await read(ui)).toContain('In a browser:')
      expect(await read(ui)).toContain('.factory/design/screens/home.html')
    })
  }
})

describe('/studio, in words', () => {
  test('a variant and a part have theirs', async ($, on) => {
    const table = await atStudio(on, designReady(), { files: VARIANTS }, shot =>
      JSON.stringify({ ...answerOf(shot), h: 5000 }),
    )
    paneHost(on)
    await studio($, 'home b')
    const ui = await mounted($, 'desktop')
    await drawn(table)
    expect(await read(ui)).toContain('● B')
    await studio($, 'part 3')
    expect(await read(ui)).toContain('● Part 3')
    await studio($, 'original')
    expect(await read(ui)).toContain('● Original')
    expect(await studio($, 'split a')).toBe('split has no variant A.')
    expect(await studio($, 'part')).toContain('/studio part 2')
  })

  test('a state a screen does not have is said', async ($, on) => {
    await atStudio(on)
    paneHost(on)
    expect(await studio($, 'home error')).toContain(
      'home has no error state, so Default is shown.',
    )
  })

  test('where no pane fits, the variants are named too', async ($, on) => {
    await atStudio(on, designReady(), { files: VARIANTS })
    paneHost(on, { isPlaced: false })
    expect(await studio($)).toContain(variantAt('home-c'))
  })
})

describe('a variant on show', () => {
  test('is no part of what the line pane approves, and it says so', async ($, on) => {
    await atStudio(on, designReady(), { files: VARIANTS })
    const line = await mountedAs('factory', $)
    expect(await read(line)).toContain('home has variants you did not choose.')
    expect(await has(line, 'approve')).toBe(true)
    expect(await factory($, 'approve')).toContain('This is of the original screens')
  })
})

