import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, RenderSurface } from 'claude-code'

import { CHROME, browserOn, pictureOf } from '../fixtures/browser'
import type { Ran, Shot } from '../fixtures/browser'
import { recordApproval } from '../../hooks/line/keep'
import { engineOver } from '../fixtures/files'
import type { Files } from '../fixtures/files'
import { atBrief, atBuild, atDesign, designReady } from '../fixtures/lines'
import {
  endTurn,
  has,
  mountedAs,
  paneHost,
  read,
  startSession,
  startTurn,
  until,
} from '../fixtures/pane'
import type { Mounted, Seat } from '../fixtures/pane'
import { atTable, factory, station, studio } from '../fixtures/person'
import type { Line } from '../../types'

/** There where tests run, and in no types of theirs. */
declare const setTimeout: (run: () => void, ms: number) => unknown

const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const

const DESIGN = '/work/.factory/design'
const at = (name: string) => `${DESIGN}/screens/${name}.html`
const variantAt = (name: string) => `${DESIGN}/variants/${name}.html`

/** The start of a PNG file of this size, which is all that is read of one. */
const pngOf = (width: number, height: number) => {
  const bytes = new Uint8Array(33)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
  bytes.set([0x49, 0x48, 0x44, 0x52], 12)
  const view = new DataView(bytes.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)

  return btoa(String.fromCharCode(...bytes))
}

const PNG = pngOf(390, 844)

const page = (...sections: [string, string][]) =>
  `<link rel="stylesheet" href="../tokens.css">${sections
    .map(([state, inner]) => `<section data-state="${state}">${inner}</section>`)
    .join('')}`

/** Three screens that say in words which they are. */
const SCREENS: Files = {
  [at('home')]: page(['default', '<h1>The bill</h1><button>Split it</button>']),
  [at('split')]: page(
    ['default', '<h1>Who owes what</h1>'],
    ['empty', '<h1>Nobody yet</h1>'],
  ),
  [at('history')]: page(['default', '<h1>Past meals</h1>']),
}

const VARIANTS: Files = Object.fromEntries(
  ['a', 'b', 'c'].map(letter => [
    variantAt(`home-${letter}`),
    page(['default', `<h1>Bill ${letter.toUpperCase()}</h1>`]),
  ]),
)

const answerOf = ({ screen, state, width }: Shot) => ({
  ...pictureOf([{ s: `${screen} ${state} ${width}` }], width),
  png: PNG,
})

type World = Parameters<typeof atTable>[2]

/** The studio over a line, with a browser that names what it is shown. */
async function atStudio(
  on: On,
  line: Line | undefined = designReady(),
  { files, ...world }: World = {},
  run: (shot: Shot) => Ran | Promise<Ran> = shot =>
    JSON.stringify(answerOf(shot)),
) {
  const { shots, at: runs } = browserOn(on, run)
  const table = await atTable(on, line, {
    ...world,
    env: { PATH: '/usr/bin', ...world.env },
    files: { [CHROME]: '', ...SCREENS, ...files },
  })
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('session.machine', () => ({
    value: {
      sysname: 'Linux',
      release: '6',
      machine: 'x86_64',
      packageManagers: [],
      runtimes: [],
    },
  }))

  return { ...table, shots, runs }
}

const mounted = ($: Engine, surface?: RenderSurface, seat?: Seat) =>
  mountedAs('studio', $, surface, seat)

type Table = Awaited<ReturnType<typeof atStudio>>

/**
 * Lets the pictures come that are on their way, until nothing has moved for a
 * while: prints are worked out in real time, which no mocked clock waits for.
 */
async function drawn({ clock, shots, runs }: Pick<Table, 'clock' | 'shots' | 'runs'>) {
  let still = 0
  let before = ''

  for (let tries = 0; tries < 200 && still < 8; tries++) {
    await clock.advance(1)
    await clock.settle()
    await new Promise<void>(resolve => setTimeout(resolve, 4))
    const now = `${shots.length} ${runs.now}`
    still = now === before ? still + 1 : 0
    before = now
  }
}

const picture = async (ui: Mounted) =>
  (await ui.find({ type: 'Image' })) ?? (await ui.find({ type: 'Svg' as never }))

const words = async (ui: Mounted) => {
  const found = await picture(ui)

  return found ? String(found.props.source ?? '') : ''
}

/** The change field, on the terminal and elsewhere. */
const field = (ui: Mounted) => ui.find({ type: 'Input', key: 'change' })

const ask = (ui: Mounted, text: string) =>
  (ui as Mounted & {
    input: (target: { key: string; text: string }) => Promise<unknown>
  }).input({ key: 'change', text })

for (const surface of SURFACES) {
  describe(`the studio on ${surface}`, () => {
    test('the first screen of the brief, of how many, with its controls', async ($, on) => {
      const table = await atStudio(on)
      const ui = await mounted($, surface)
      await drawn(table)
      const text = await read(ui)

      expect(text).toContain('a-recipe-app · Design 2/5')
      expect(text).toContain('home')
      expect(text).toContain('1 of 3')
      expect(text).toContain('● Phone')
      expect(text).toContain('○ Desktop')
      expect(text).toContain('● Screens')
      expect(text).toContain('○ Flows')
      expect(text).not.toMatch(/System|Critique/)
      expect(await has(ui, 'variants')).toBe(true)
      expect(await has(ui, 'approve')).toBe(true)
      expect(await has(ui, 'line')).toBe(true)
      expect(await field(ui)).toBeDefined()
      // For where no field is drawn.
      expect(text).toContain('To change something, tell Claude what.')
    })

    test('the picture is what the surface can draw', async ($, on) => {
      const table = await atStudio(on)
      const ui = await mounted($, surface)
      await drawn(table)
      const found = await picture(ui)

      if (surface === 'terminal') {
        expect(found?.type).toBe('Image')
        expect(found?.props.source).toEqual({ png: PNG })
        expect(found?.props.alt).toBe('# The bill\n[Split it]')
        expect(await read(ui)).not.toContain('Simplified drawing')
      } else {
        expect(found?.type).toBe('Svg')
        expect(String(found?.props.source)).toContain('home default 390')
        expect(String(found?.props.alt)).toContain('The bill')
        expect(await read(ui)).toContain(
          'Simplified drawing: shadows and photos are left out.',
        )
      }
    })

    test('with no browser: the outline, and what to do', async ($, on) => {
      const table = await atStudio(on, designReady())
      delete table.files[CHROME]
      const ui = await mounted($, surface)
      await drawn(table)
      const text = await read(ui)

      expect(await picture(ui)).toBeUndefined()
      expect(text).toContain('The bill')
      expect(text).toContain('[Split it]')
      expect(text).toContain(
        'Install Chrome, or ask Claude to download Chromium, to see pictures.',
      )
      expect(await has(ui, 'try-again')).toBe(true)
      expect(table.shots).toHaveLength(0)
    })

    test('the next screen, the width and the state', async ($, on) => {
      const table = await atStudio(on)
      const ui = await mounted($, surface)

      expect(await ui.find({ type: 'Button', key: 'state-empty' })).toBeUndefined()
      await ui.press({ key: 'next' })
      await drawn(table)
      expect(await read(ui)).toContain('2 of 3')
      await ui.press({ key: 'state-empty' })
      await ui.press({ key: 'width-1440' })
      await drawn(table)
      const text = await read(ui)

      expect(text).toContain('● Empty')
      expect(text).toContain('○ Default')
      expect(text).toContain('● Desktop')
      expect(table.shots.at(-1)).toMatchObject({
        screen: 'split',
        state: 'empty',
        width: 1440,
      })

      // Past the last comes the first; its one state is no choice.
      await ui.press({ key: 'next' })
      await ui.press({ key: 'next' })
      expect(await read(ui)).toContain('1 of 3')
      expect(await read(ui)).not.toContain('● Default')
      await ui.press({ key: 'prev' })
      expect(await read(ui)).toContain('3 of 3')
    })

    test('the flows, and a step that opens its screen', async ($, on) => {
      const table = await atStudio(on, designReady(), {
        files: {
          [`${DESIGN}/flows.md`]:
            '## Split the bill\n1. [home] Type it\n2. [split:empty] Nobody yet\n3. [split:error] It fails\n4. [gone] No such screen\n',
        },
      })
      const ui = await mounted($, surface)
      await ui.press({ key: 'tab-flows' })
      const text = await read(ui)

      expect(text).toContain('Split the bill')
      expect(text).toContain('split · empty')
      expect(text).toContain('Nobody yet')
      expect(text).toContain('split · error  missing')
      expect(text).toContain('gone  missing')
      const missing = (await ui.findAll({ type: 'Text' })).filter(({ text }) =>
        text.endsWith('missing'),
      )
      expect(missing.map(({ props }) => props.color)).toEqual(['error', 'error'])
      expect(await has(ui, 'step-0-2')).toBe(false)

      await ui.press({ key: 'step-0-1' })
      await drawn(table)
      expect(await read(ui)).toContain('● Screens')
      expect(await read(ui)).toContain('● Empty')
      expect(table.shots.at(-1)).toMatchObject({ screen: 'split', state: 'empty' })
    })

    test('at Build it is looked at and not changed', async ($, on) => {
      const table = await atStudio(on, atBuild())
      const approved = new Map(table.kept)
      await recordApproval(engineOver(table.files, approved), '/work', 'design')
      for (const [key, value] of approved) table.kept.set(key, value)
      const ui = await mounted($, surface)
      await drawn(table)

      expect(await picture(ui)).toBeDefined()
      expect(await read(ui)).toContain(
        'The design is approved. Reopen it with /factory back design.',
      )
      expect(await field(ui)).toBeUndefined()
      expect(await has(ui, 'variants')).toBe(false)
      expect(await has(ui, 'approve')).toBe(false)
    })
  })
}

describe('the studio: a desktop on the same machine', () => {
  const on_ = (
    on: On,
    {
      surfaces = ['desktop'] as RenderSurface[],
      sysname = 'Darwin',
      isHosted = false,
    } = {},
  ) => {
    on('session.surfaces', () => ({ value: surfaces }))
    on('session.machine', () => ({
      value: {
        sysname,
        release: '24',
        machine: 'arm64',
        packageManagers: [],
        runtimes: [],
      },
    }))
    on('session.info', (_$, _e) => ({ value: { isHosted } as never }))
  }

  const typeIn = async (
    $: Engine,
    on: On,
    given: Parameters<typeof on_>[1],
    png = PNG,
  ) => {
    on_(on, given)
    const { shots, at: runs } = browserOn(on, shot =>
      JSON.stringify({ ...answerOf(shot), png }),
    )
    const table = await atTable(on, designReady(), {
      env: { PATH: '/usr/bin' },
      files: { [CHROME]: '', ...SCREENS },
    })
    const ui = await mounted($, 'desktop')
    await drawn({ ...table, shots, runs })
    expect(shots.length).toBeGreaterThan(0)

    return (await picture(ui))?.type
  }

  test('gets the screenshot', async ($, on) => {
    expect(await typeIn($, on, {})).toBe('Image')
  })
  test('a cloud session gets the drawing', async ($, on) => {
    expect(await typeIn($, on, { sysname: 'Linux' })).toBe('Svg')
  })
  test('so does a hosted one', async ($, on) => {
    expect(await typeIn($, on, { isHosted: true })).toBe('Svg')
  })
  test('so does one that looks on at a terminal', async ($, on) => {
    expect(await typeIn($, on, { surfaces: ['terminal', 'desktop'] })).toBe('Svg')
  })
  test('so does one whose picture is too heavy', async ($, on) => {
    expect(await typeIn($, on, {}, PNG + 'A'.repeat(2_796_300))).toBe('Svg')
  })
})

describe('the studio: pictures', () => {
  test('what is drawn is said at once, and the outline is there', async ($, on) => {
    let letGo = () => {}
    const held = new Promise<void>(resolve => {
      letGo = resolve
    })
    const table = await atStudio(on, designReady(), {}, async shot => {
      await held
      return JSON.stringify(answerOf(shot))
    })
    const ui = await mounted($)
    await drawn(table)

    expect(await read(ui)).toContain('Drawing home…')
    expect(await read(ui)).toContain('# The bill')
    letGo()
    await drawn(table)
    expect(await read(ui)).not.toContain('Drawing')
    expect(await picture(ui)).toBeDefined()
  })

  test('it does not draw itself again and again', async ($, on) => {
    const table = await atStudio(on)
    const ui = await mounted($, 'vscode')
    await drawn(table)
    await table.clock.advance(60_000)
    await drawn(table)
    expect(table.shots).toHaveLength(1)

    await ui.press({ key: 'width-1440' })
    await drawn(table)
    await ui.press({ key: 'width-390' })
    await drawn(table)
    expect(table.shots).toHaveLength(2)
  })

  test('two panes at once draw one print once', async ($, on) => {
    const table = await atStudio(on)
    const one = await mounted($, 'vscode')
    const two = await mounted($, 'mobile')
    await drawn(table)

    expect(table.shots).toHaveLength(1)
    expect(await words(one)).toContain('home default')
    expect(await words(two)).toContain('home default')
  })

  test('screens gone past are not all drawn at once', async ($, on) => {
    let letGo = () => {}
    const held = new Promise<void>(resolve => {
      letGo = resolve
    })
    const table = await atStudio(on, designReady(), {}, async shot => {
      await held
      return JSON.stringify(answerOf(shot))
    })
    const ui = await mounted($, 'vscode')
    await drawn(table)

    for (const key of ['next', 'next', 'width-1440', 'next', 'next']) {
      await ui.press({ key })
      await drawn(table)
    }

    expect(table.runs.most).toBe(2)
    letGo()
    await drawn(table)
    expect(await words(ui)).toContain('split default 1440')
    // The two that ran, and the one asked for last.
    expect(table.shots).toHaveLength(3)
  })

  for (const [road, change] of [
    ['a write', ($: Engine, files: Files) => {
      files[at('home')] = page(['default', '<h1>New</h1>'])
      return $.tool.call({
        tool: 'Write',
        file_path: at('home'),
        content: files[at('home')] as string,
      })
    }],
    ['an edit by an agent', ($: Engine, files: Files) => {
      files[`${DESIGN}/tokens.css`] += ' '
      return $.tool.call({
        tool: 'Edit',
        file_path: `${DESIGN}/tokens.css`,
        old_string: 'a',
        new_string: 'b',
        agentId: 'designer-1',
      } as never)
    }],
    ['a command', ($: Engine, files: Files) => {
      files[at('home')] = page(['default', '<h1>New</h1>'])
      return $.tool.call({ tool: 'Bash', command: 'make' })
    }],
    ['the end of a turn', async ($: Engine, files: Files) => {
      files[at('home')] = page(['default', '<h1>New</h1>'])
      await startTurn($)
      return endTurn($)
    }],
  ] as [string, ($: Engine, files: Files) => Promise<unknown>][]) {
    test(`${road} draws the open screen again, the old marked meanwhile`, async ($, on) => {
      let isShut = false
      let letGo = () => {}
      const held = new Promise<void>(resolve => {
        letGo = resolve
      })
      let count = 0
      const table = await atStudio(on, designReady(), {}, async shot => {
        if (isShut) await held
        count++
        return JSON.stringify({
          ...pictureOf([{ s: `take ${count}` }], shot.width),
          png: PNG,
        })
      })
      const ui = await mounted($, 'desktop')
      await drawn(table)
      expect(await words(ui)).toContain('take 1')
      expect(await read(ui)).not.toContain('before the last change')

      isShut = true
      await change($, table.files)
      await drawn(table)
      expect(await words(ui)).toContain('take 1')
      expect(await read(ui)).toContain('before the last change')

      letGo()
      await drawn(table)
      expect(await words(ui)).toContain('take 2')
      expect(await read(ui)).not.toContain('before the last change')
      expect(table.shots).toHaveLength(2)
    })
  }

  test('a picture of files that changed as it was taken is dropped', async ($, on) => {
    let count = 0
    const table = await atStudio(on, designReady(), {}, shot => {
      count++
      if (count === 1) table.files[at('home')] = page(['default', '<h1>New</h1>'])
      return JSON.stringify({
        ...pictureOf([{ s: `take ${count}` }], shot.width),
        png: PNG,
      })
    })
    const ui = await mounted($, 'desktop')
    await drawn(table)

    expect(await words(ui)).toContain('take 2')
    expect(table.shots).toHaveLength(2)
  })

  test('one that fails says why, waits, and is tried again when asked', async ($, on) => {
    let isBroken = true
    const table = await atStudio(on, designReady(), {}, shot =>
      isBroken
        ? { exitCode: 1, stderr: 'the page took longer than 25 seconds to read' }
        : JSON.stringify(answerOf(shot)),
    )
    const ui = await mounted($, 'desktop')
    await drawn(table)
    await table.clock.advance(60_000)
    const text = await read(ui)

    expect(text).toContain(
      'No picture of home: the page took longer than 25 seconds to read.',
    )
    expect(text).toContain('# The bill')
    expect(table.shots).toHaveLength(1)

    isBroken = false
    await ui.press({ key: 'try-again' })
    await drawn(table)
    expect(table.shots).toHaveLength(2)
    expect(await words(ui)).toContain('home default')
  })

  test('a long screen comes in sections', async ($, on) => {
    const table = await atStudio(on, designReady(), {}, shot =>
      JSON.stringify({
        ...pictureOf([{ s: 'top' }], shot.width),
        h: 5000,
        paint: [
          ...pictureOf([{ s: 'top' }]).paint,
          { ...pictureOf([{ s: 'bottom' }]).paint[0]!, y: 4900 },
        ],
        png: pngOf(390, 4000),
      }),
    )
    const ui = await mounted($, 'mobile')
    await drawn(table)
    expect(await read(ui)).toContain('● Part 1')
    expect(await words(ui)).toContain('top')
    await ui.press({ key: 'section-3' })
    expect(await words(ui)).toContain('bottom')
    expect(await read(ui)).toContain('● Part 3')

    // A screenshot has no parts: the terminal says where it ends.
    const other = await mounted($, 'terminal')
    expect(await has(other, 'section-1')).toBe(false)
    expect(await read(other)).toContain('The picture shows the top of this long screen.')
  })

  test('a box turned as no drawing can be is told of beneath it', async ($, on) => {
    const table = await atStudio(on, undefined, {}, shot => {
      const answer = answerOf(shot)
      answer.paint.push({
        k: 'box', x: 10, y: 80, w: 40, h: 20, r: 0, border: [], fill: 'rgb(0, 0, 0)', isRough: true,
      })

      return JSON.stringify(answer)
    })
    const ui = await mounted($, 'mobile')
    await drawn(table)

    expect(await read(ui)).toContain(
      'Simplified drawing: shadows and photos are left out, and a tilted shape is not quite right.',
    )
  })

  test('what a drawing leaves out is named once', async ($, on) => {
    const table = await atStudio(on, designReady(), {}, shot => {
      const crowd = pictureOf(
        Array.from({ length: 1500 }, (_, i) => ({
          s: `row ${i} ${'word '.repeat(20)}`,
        })),
        shot.width,
      )

      return JSON.stringify({
        ...crowd,
        paint: crowd.paint.map(paint => ({ ...paint, y: 40 })),
        png: PNG,
      })
    })
    const ui = await mounted($, 'desktop')
    await drawn(table)
    const text = await read(ui)

    expect(text.match(/left out/g)).toHaveLength(1)
    expect(text).toContain('and the smallest details')
  })

  for (const env of [{ TMUX: '/tmp/x' }, { TERM_PROGRAM: 'Apple_Terminal' }] as Record<string, string>[]) {
    test(`a terminal that draws none, by ${Object.keys(env)}: the outline to read`, async ($, on) => {
      const table = await atStudio(on, designReady(), { env })
      const ui = await mounted($)
      await drawn(table)
      const text = await read(ui)

      expect(await picture(ui)).toBeUndefined()
      expect(text).toContain('# The bill')
      expect(text).toContain('.factory/design/screens/home.html')
      const [line] = (await ui.findAll({ type: 'Text' })).filter(({ text }) =>
        text.includes('# The bill'),
      )
      expect(line?.props.dimColor).toBeUndefined()
      // Nobody would see them.
      expect(table.shots).toHaveLength(0)
    })
  }
})

describe('the studio: asking for a change', () => {
  const TEXT = '  bigger buttons,\nand “less” air — please  '

  test('the words go whole, and Design is at work again', async ($, on) => {
    const table = await atStudio(on)
    const ui = await mounted($)
    await ui.press({ key: 'next' })
    await ui.press({ key: 'state-empty' })
    await ask(ui, TEXT)
    await table.clock.settle()

    expect(table.prompts).toEqual([
      `Change the split screen (empty, 390px): ${TEXT}`,
    ])
    expect(table.line()?.status.design).toBe('working')
    expect(table.line()?.systemVersion).toBe(1)
    expect(await read(ui)).toContain('Claude is changing split')
    expect(await has(ui, 'approve')).toBe(false)
    expect((await field(ui))?.props.value).toBeUndefined()
    // What Claude is to do with it is not in the person's words.
    expect(table.told().join('\n')).toContain('factory:designer')
  })

  test('at work it is asked too, and moves no line', async ($, on) => {
    const table = await atStudio(on, atDesign())
    const ui = await mounted($)
    await ask(ui, 'darker')
    await table.clock.settle()

    expect(table.prompts).toEqual(['Change the home screen (default, 390px): darker'])
    expect(table.line()?.status.design).toBe('working')
  })

  test('nothing typed asks nothing', async ($, on) => {
    const table = await atStudio(on)
    const ui = await mounted($)
    await ask(ui, '  \n ')
    expect(table.prompts).toEqual([])
    expect(table.line()?.status.design).toBe('ready')
  })

  test('of a variant it names the variant', async ($, on) => {
    const table = await atStudio(on, designReady(), { files: VARIANTS })
    const ui = await mounted($)
    await ui.press({ key: 'look-b' })
    await ask(ui, 'darker')
    await table.clock.settle()
    expect(table.prompts).toEqual([
      'Change variant B of the home screen (default, 390px): darker',
    ])
  })

  test('a line that moved meanwhile refuses it, and the words are kept', async ($, on) => {
    const table = await atStudio(on)
    const ui = await mounted($)
    table.kept.set(
      'line:/work',
      JSON.stringify({ ...designReady(), systemVersion: 2 }),
    )
    await ask(ui, 'darker')
    await table.clock.settle()

    expect(table.prompts).toEqual([])
    expect(await read(ui)).toContain('The line moved meanwhile')
    expect((await field(ui))?.props.value).toBe('darker')
  })

  test('where Claude does not start, it is said and the words are kept', async ($, on) => {
    const table = await atStudio(on, designReady(), { drops: true })
    const ui = await mounted($)
    await ask(ui, 'darker')
    await until(table.clock, async () =>
      (await read(ui)).includes('Claude did not start'),
    )

    expect(await read(ui)).toContain('Claude did not start')
    expect((await field(ui))?.props.value).toBe('darker')
    // Its own handover puts it right with no command typed.
    expect(await has(ui, 'check')).toBe(true)
  })

  test('a session Claude started may not', async ($, on) => {
    const table = await atStudio(on, designReady(), {
      env: { CLAUDE_CODE_CHILD_SESSION: '1' },
      files: VARIANTS,
    })
    const ui = await mounted($)
    await ask(ui, 'darker')
    await ui.press({ key: 'look-a' })
    await ui.press({ key: 'use' })

    expect(table.prompts).toEqual([])
    expect(table.line()?.status.design).toBe('ready')
    expect(table.files[at('home')]).toBe(SCREENS[at('home')])
    expect(await read(ui)).toContain('Only the person')
  })

  test('two presses at once ask once', async ($, on) => {
    const table = await atStudio(on)
    const ui = await mounted($)
    await Promise.all([ask(ui, 'darker'), ask(ui, 'darker')])
    await table.clock.settle()
    expect(table.prompts).toHaveLength(1)
  })
})

describe('the studio: variants', () => {
  test('three are asked for, by their paths', async ($, on) => {
    const table = await atStudio(on)
    const ui = await mounted($)
    await ui.press({ key: 'variants' })
    await table.clock.settle()

    expect(table.prompts).toHaveLength(1)
    expect(table.prompts[0]).toContain('home')
    for (const letter of ['a', 'b', 'c']) {
      expect(table.prompts[0]).toContain(
        `.factory/design/variants/home-${letter}.html`,
      )
    }
    expect(table.line()?.status.design).toBe('working')
    expect(await read(ui)).toContain('Claude is making 3 variants of home')
  })

  for (const surface of SURFACES) {
    test(`they are looked through on ${surface}, and one is used`, async ($, on) => {
      const table = await atStudio(on, designReady(), { files: VARIANTS })
      const ui = await mounted($, surface)
      await drawn(table)
      const before = await read(ui)

      expect(before).toContain('● Original')
      expect(before).toContain('○ A')
      expect(await has(ui, 'variants')).toBe(false)

      await ui.press({ key: 'look-b' })
      await drawn(table)
      expect(table.shots.at(-1)?.argv[3]).toContain('/variants/home-b.html')
      expect(await read(ui)).toContain('● B')
      // An approval here would be of the screen that is not on show.
      expect(await has(ui, 'approve')).toBe(false)

      await ui.press({ key: 'use' })
      await drawn(table)
      expect(table.files[at('home')]).toBe(VARIANTS[variantAt('home-b')])
      expect(Object.keys(table.files).filter(path => path.includes('home-'))).toEqual([])
      // Checked by the factory itself, so nothing is asked of Claude.
      expect(table.prompts).toEqual([])
      expect(table.line()?.status.design).toBe('ready')
      expect(table.line()?.systemVersion).toBe(2)
      const text = await read(ui)
      expect(text).toContain('B is the home screen now.')
      expect(text).not.toContain('Original')
      expect(await has(ui, 'approve')).toBe(true)
      expect(await has(ui, 'variants')).toBe(true)
    })
  }

  test('the original is kept, and nothing else changes', async ($, on) => {
    const table = await atStudio(on, designReady(), { files: VARIANTS })
    const ui = await mounted($)
    expect((await ui.find({ key: 'use' }))?.props.label).toBe('Keep the original')
    await ui.press({ key: 'use' })

    expect(table.files[at('home')]).toBe(SCREENS[at('home')])
    expect(Object.keys(table.files).filter(path => path.includes('variants'))).toEqual([])
    expect(table.line()?.systemVersion).toBe(1)
    expect(table.line()?.status.design).toBe('ready')
  })

  test('one that needs more work goes to Claude, by a button', async ($, on) => {
    const table = await atStudio(on, designReady(), {
      files: {
        ...VARIANTS,
        [variantAt('home-c')]: '<p>No states, no tokens</p>',
      },
    })
    const ui = await mounted($)
    await ui.press({ key: 'look-c' })
    await ui.press({ key: 'use' })
    await drawn(table)
    const text = await read(ui)

    expect(table.files[at('home')]).toBe('<p>No states, no tokens</p>')
    expect(table.line()?.status.design).toBe('working')
    expect(text).toContain('can’t be approved yet')
    expect(text).toContain('1. ')
    await ui.press({ key: 'fix' })
    await table.clock.settle()
    expect(table.prompts[0]).toMatch(/Fix this:\n1\. /)
    expect(await read(ui)).toContain('Claude is fixing the design')
  })

  test('while Claude works, the design is left to it', async ($, on) => {
    const table = await atStudio(on, atDesign(), { files: VARIANTS })
    const ui = await mounted($)
    await startTurn($)
    await ui.press({ key: 'look-a' })
    await ui.press({ key: 'use' })

    expect(table.files[at('home')]).toBe(VARIANTS[variantAt('home-a')])
    expect(table.line()?.status.design).toBe('working')
    expect(await read(ui)).toContain('Claude tells you when to look again.')
  })

  test('an agent of the factory’s that goes on after the turn is Claude at work', async ($, on) => {
    let status = 'running'
    on('agent.list', () => ({
      value: [{ id: 'd1', type: 'factory:designer', description: 'x', status }] as never,
    }))
    const table = await atStudio(on, atDesign(), { files: VARIANTS })
    const ui = await mounted($)
    expect(await read(ui)).toContain('Claude is at work on the design')
    expect(await has(ui, 'check')).toBe(false)
    await ui.press({ key: 'look-a' })
    await ui.press({ key: 'use' })
    expect(table.line()?.status.design).toBe('working')

    status = 'completed'
    await endTurn($)
    expect(await read(ui)).toContain('The design is not finished yet')
    expect(await has(ui, 'check')).toBe(true)
  })

  test('one changed since it was drawn is not used', async ($, on) => {
    const table = await atStudio(on, designReady(), { files: VARIANTS })
    const ui = await mounted($)
    await ui.press({ key: 'look-a' })
    table.files[variantAt('home-a')] = page(['default', 'other'])
    await ui.press({ key: 'use' })

    expect(table.files[at('home')]).toBe(SCREENS[at('home')])
    expect(await read(ui)).toContain('changed since')
    expect(table.files[variantAt('home-b')]).toBeDefined()
  })

  test('a screen changed since is not written over', async ($, on) => {
    const table = await atStudio(on, designReady(), { files: VARIANTS })
    const ui = await mounted($)
    await ui.press({ key: 'look-a' })
    table.files[at('home')] = page(['default', 'by hand'])
    await ui.press({ key: 'use' })

    expect(table.files[at('home')]).toBe(page(['default', 'by hand']))
    expect(table.line()?.status.design).toBe('ready')
    expect(await read(ui)).toContain('changed since')
  })

  for (const [what, fails] of [
    ['a copy that fails', 'copy'],
    ['a copy cut short', 'half'],
    ['a move that fails', 'rename'],
  ] as const) {
    test(`${what} leaves the original and the line as they were`, async ($, on) => {
      const table = await atStudio(on, designReady(), {
        files: VARIANTS,
        disk: { fails },
      })
      const ui = await mounted($)
      await ui.press({ key: 'look-a' })
      await ui.press({ key: 'use' })

      expect(table.files[at('home')]).toBe(SCREENS[at('home')])
      expect(Object.keys(table.files).filter(path => path.includes('variants'))).toHaveLength(3)
      expect(Object.keys(table.files).filter(path => /\/\./.test(path.slice(DESIGN.length)))).toEqual([])
      expect(table.line()?.status.design).toBe('ready')
      expect(table.line()?.systemVersion).toBe(1)
      expect(await read(ui)).toContain('home is as it was')
    })
  }

  test('variants through a link out of the design are left alone', async ($, on) => {
    const table = await atStudio(on, designReady(), {
      files: VARIANTS,
      disk: { links: { [`${DESIGN}/variants`]: '/elsewhere' } },
    })
    Object.assign(
      table.files,
      Object.fromEntries(
        ['a', 'b', 'c'].map(letter => [`/elsewhere/home-${letter}.html`, 'x']),
      ),
    )
    const ui = await mounted($)
    if (await has(ui, 'look-a')) {
      await ui.press({ key: 'look-a' })
      await ui.press({ key: 'use' })
    }
    expect(table.files[at('home')]).toBe(SCREENS[at('home')])
    expect(table.files['/elsewhere/home-a.html']).toBe('x')
  })

  test('a name as long as can be has variants', async ($, on) => {
    const long = `a${'b'.repeat(39)}`
    const table = await atStudio(on, designReady(), {
      files: {
        [at(long)]: SCREENS[at('home')]!,
        ...Object.fromEntries(
          ['a', 'b', 'c'].map(letter => [variantAt(`${long}-${letter}`), page(['default', 'x'])]),
        ),
      },
    })
    const ui = await mounted($, 'desktop')
    await ui.press({ key: 'prev' })
    await ui.press({ key: 'look-c' })
    await drawn(table)
    expect(await words(ui)).toContain(`${long}-c default 390`)
  })

  test('some of three are shown only once Claude has stopped', async ($, on) => {
    const table = await atStudio(on, atDesign(), {
      files: { [variantAt('home-a')]: page(['default', 'x']) },
    })
    const ui = await mounted($)
    await startTurn($)
    expect(await has(ui, 'look-a')).toBe(false)
    await endTurn($)
    expect(await has(ui, 'look-a')).toBe(true)
    expect(await has(ui, 'look-b')).toBe(false)
    expect(table.prompts).toEqual([])
  })
})

describe('the studio: approving', () => {
  test('it is the approval of the line pane', async ($, on) => {
    const table = await atStudio(on)
    const ui = await mounted($)
    await drawn(table)
    await ui.press({ key: 'approve' })
    await table.clock.settle()

    expect(table.line()?.station).toBe('build')
    expect(table.prompts).toEqual(['Go on with the app.'])
    expect(await read(ui)).toContain('Design approved. Claude starts building.')
  })

  test('files changed since the drawing are not approved by it', async ($, on) => {
    const table = await atStudio(on)
    const ui = await mounted($)
    await drawn(table)
    table.files[at('history')] = page(['default', 'by hand'])
    await ui.press({ key: 'approve' })
    await table.clock.settle()

    expect(table.line()?.station).toBe('design')
    expect(await read(ui)).toContain('changed since')
    // What is drawn now is what there is now.
    await ui.press({ key: 'approve' })
    await table.clock.settle()
    expect(table.line()?.station).toBe('build')
  })

  test('nor is it while the picture on show is an old one', async ($, on) => {
    let isShut = false
    let letGo = () => {}
    const held = new Promise<void>(resolve => {
      letGo = resolve
    })
    const table = await atStudio(on, designReady(), {}, async shot => {
      if (isShut) await held
      return JSON.stringify(answerOf(shot))
    })
    const ui = await mounted($, 'desktop')
    await drawn(table)
    isShut = true
    table.files[at('home')] = page(['default', 'by hand'])
    await startTurn($)
    await endTurn($)
    await drawn(table)
    await ui.press({ key: 'approve' })
    await table.clock.settle()
    expect(table.line()?.station).toBe('design')
    expect(await read(ui)).toContain('changed since')
    letGo()
    await drawn(table)
    await ui.press({ key: 'approve' })
    await table.clock.settle()
    expect(table.line()?.station).toBe('build')
  })

  test('what keeps it back is said here, and Claude can be asked', async ($, on) => {
    const table = await atStudio(on, designReady(), {
      files: { [at('home')]: '<p>Nothing right</p>' },
    })
    const ui = await mounted($)
    await ui.press({ key: 'approve' })
    await table.clock.settle()
    const text = await read(ui)

    expect(text).toContain('The design can’t be approved yet')
    expect(await has(ui, 'fix')).toBe(true)
    expect(table.line()?.station).toBe('design')
  })

  test('just ready, it is held back as there', async ($, on) => {
    const table = await atStudio(on, atDesign())
    expect(await station($, { action: 'ready' })).toContain('/studio')
    const ui = await mounted($)
    await ui.press({ key: 'approve' })
    expect(table.line()?.station).toBe('design')
    expect(await read(ui)).toContain('It became ready just now.')
  })
})

describe('/studio', () => {
  test('it is there from the start, and runs at once', async ($, on) => {
    const { commands } = await atStudio(on)
    await startSession($)
    expect(commands.find(({ name }) => name === 'studio')).toMatchObject({
      immediate: true,
    })
  })

  test('it shows and hides the pane, and comes back to the last tab', async ($, on) => {
    await atStudio(on)
    const open = paneHost(on)

    expect(await studio($, 'flows')).toBe('Studio shown. /studio hides it.')
    expect(open).toEqual(['studio'])
    const ui = await mounted($)
    expect(await read(ui)).toContain('● Flows')
    expect(await studio($)).toBe('Studio hidden.')
    expect(open).toEqual([])
    await studio($)
    expect(await read(ui)).toContain('● Flows')
    // Named, a tab is shown and never hides the pane.
    await studio($, 'screens')
    expect(open).toEqual(['studio'])
    expect(await read(ui)).toContain('● Screens')
  })

  test('every control has its words', async ($, on) => {
    await atStudio(on)
    paneHost(on)
    await studio($, 'split empty desktop')
    const text = await read(await mounted($))

    expect(text).toContain('2 of 3')
    expect(text).toContain('● Empty')
    expect(text).toContain('● Desktop')
    expect(await studio($, 'phone')).toContain('Studio shown')
  })

  test('what is not there yet is said to be', async ($, on) => {
    await atStudio(on)
    const open = paneHost(on)

    expect(await studio($, 'system')).toBe(
      'The studio has no System tab yet. Type /studio screens or /studio flows.',
    )
    expect(await studio($, 'critique')).toContain('no Critique tab yet')
    expect(await studio($, '../secret')).toContain('There is no "../secret"')
    expect(open).toEqual([])
  })

  test('with no line it says that one is needed', async ($, on) => {
    await atTable(on)
    const open = paneHost(on)
    expect(await studio($)).toContain('The studio needs a factory line for now.')
    expect(open).toEqual([])
  })

  test('at Brief there is nothing to look at yet', async ($, on) => {
    await atStudio(on, atBrief())
    const open = paneHost(on)
    expect(await studio($)).toContain('The studio opens at Design')
    expect(open).toEqual([])
  })

  test('where no pane fits, the screens are named with their paths', async ($, on) => {
    await atStudio(on)
    const open = paneHost(on, { isPlaced: false })
    const text = await studio($)

    expect(text).toContain('/work/.factory/design/screens/home.html')
    expect(text).toContain('/work/.factory/design/screens/split.html')
    expect(open).toEqual([])
  })

  test('for anyone else it opens nothing', async ($, on) => {
    await atStudio(on)
    const open = paneHost(on)
    await studio($, '', { kind: 'agent' } as never)
    expect(open).toEqual([])
  })
})

describe('the studio and the line pane', () => {
  test('each leads to the other, even from behind', async ($, on) => {
    await atStudio(on)
    const open = paneHost(on)
    // The last there is in front.
    const front = () => open.at(-1)
    await factory($)
    const line = await mountedAs('factory', $)
    await line.press({ key: 'studio' })
    expect(front()).toBe('studio')
    const ui = await mounted($)
    await ui.press({ key: 'line' })
    expect(front()).toBe('factory')
    await line.press({ key: 'studio' })
    expect(front()).toBe('studio')
    expect(open.sort()).toEqual(['factory', 'studio'])
  })

  test('the button is there at Design alone, once there is a screen', async ($, on) => {
    await atStudio(on, atBrief())
    expect(await has(await mountedAs('factory', $), 'studio')).toBe(false)
  })

  test('it goes after Approve, and at Design at work too', async ($, on) => {
    const table = await atStudio(on, atDesign())
    const ui = await mountedAs('factory', $)
    expect(await has(ui, 'studio')).toBe(true)
    await station($, { action: 'ready' })
    const keys = (await ui.findAll({ type: 'Button' })).map(({ key }) => key)
    expect(keys).toEqual(['approve', 'studio'])
    expect(table.prompts).toEqual([])
  })

  test('neither opens by itself', async ($, on) => {
    await atStudio(on, atDesign())
    const open = paneHost(on)
    await startSession($)
    await station($, { action: 'ready' })
    await startTurn($)
    await endTurn($)
    expect(open).toEqual([])
  })
})

describe('the studio: little there, and little room', () => {
  test('no screens yet', async ($, on) => {
    const table = await atStudio(on, atDesign())
    for (const path of Object.keys(table.files)) {
      if (path.includes('/screens/')) delete table.files[path]
    }
    const ui = await mounted($)
    expect(await read(ui)).toContain('No screens yet')
    expect(await field(ui)).toBeUndefined()
  })

  test('a name that is no screen name is never shown nor used as a path', async ($, on) => {
    const table = await atStudio(on, designReady(), {
      files: { [at('My Screen')]: 'x', [at('..')]: 'x' },
    })
    const ui = await mounted($)
    await drawn(table)
    expect(await read(ui)).toContain('1 of 3')
    for (const { screen } of table.shots) expect(screen).toBe('home')
  })

  test('a line that cannot be read is told of', async ($, on) => {
    await atStudio(on, designReady(), { store: { 'line:/work': '{' } })
    expect(await read(await mounted($))).toContain("can't be read")
  })

  for (const surface of SURFACES) {
    test(`as a widget on ${surface} it is a glance`, async ($, on) => {
      const table = await atStudio(on)
      const ui = await mounted($, surface, { placement: 'widget' })
      await drawn(table)
      expect(await ui.findAll({ type: 'Button' })).toEqual([])
      expect(await read(ui)).toContain('/studio')
    })
  }

  test('in 6 rows the outline, the field and Approve are there', async ($, on) => {
    const table = await atStudio(on, designReady(), { env: { TMUX: 'x' } })
    const ui = await mounted($, 'terminal', {
      placement: 'inline',
      bodyColumns: 56,
      bodyRows: 6,
    })
    await drawn(table)
    const text = await read(ui)
    expect(text).toContain('# The bill')
    expect(await has(ui, 'approve')).toBe(true)
    expect(await field(ui)).toBeDefined()
    expect(text).not.toContain('Or type')
    // The first row, the choices, the field and the buttons: two are left.
    const { children } = (await ui.drawn()) as unknown as { children: unknown[] }
    expect(children).toHaveLength(5)
  })
})
