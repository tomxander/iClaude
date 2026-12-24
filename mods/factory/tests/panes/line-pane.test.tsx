import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, RenderSurface } from 'claude-code'

import type { Line } from '../../types'
import { BRIEF, GOOD } from '../fixtures/design'
import { atBrief, atBuild, atDesign, briefReady, designReady } from '../fixtures/lines'
import { atTable, factory, station } from '../fixtures/person'

const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const

type Seat = {
  bodyColumns?: number
  placement?: 'dock' | 'inline' | 'widget'
}

/** The pane as a surface draws it. */
const mounted = (
  $: Engine,
  surface: RenderSurface = 'terminal',
  { bodyColumns = 48, placement = 'dock' }: Seat = {},
) =>
  $.ui.mount({
    plugin: 'factory',
    component: 'Pane',
    requestId: 'factory',
    surface,
    props: {
      title: 'Factory',
      isFocused: false,
      bodyColumns,
      placement,
      scroll: { offset: 0, bodyRows: 40 },
      view: {},
    },
  })

const endTurn = ($: Engine) =>
  $.turn.complete({
    turnId: 't1',
    answer: '',
    durationMs: 1,
      isAborted: false,
  } as never)

type Mounted = Awaited<ReturnType<typeof mounted>>

/** Every text and button of the drawing, and what it is busy with. */
const read = async (ui: Mounted) =>
  [
    ...(await ui.findAll({ type: 'Text' })),
    ...(await ui.findAll({ type: 'Button' })),
    // The terminal draws one itself; elsewhere it comes as a Text.
    ...(await ui.findAll({ type: 'Progress' })),
  ]
    .map(({ text, props }) => text || String(props?.label ?? ''))
    .join('\n')

const has = async (ui: Mounted, key: string) =>
  (await ui.find({ type: 'Button', key })) !== undefined

const MORE_SCREENS = Object.fromEntries(
  ['pay', 'settings', 'help'].map(name => [
    `/work/.factory/design/screens/${name}.html`,
    'x',
  ]),
)

const secondVersion = (): Line => ({ ...designReady(), systemVersion: 2 })

/** The panes the factory has open, as Claude Code would hold them. */
function paneHost(on: On, { isPlaced = true, isShown = true } = {}) {
  const open: string[] = []

  on('ui.open', (_$, e) => {
    if (!open.includes(e.id)) open.push(e.id)

    return {
      value: isPlaced
        ? { isPlaced }
        : { isPlaced, reason: 'no-surface: none is attached' },
    }
  })
  on('ui.close', (_$, e) => {
    open.splice(open.indexOf(e.id), 1)

    return { value: undefined }
  })
  on('ui.panes', () => ({
    value: open.map(id => ({
      id,
      title: 'Factory',
      isShown,
      isFocused: false,
      isPlaced,
    })),
  }))

  return open
}

/** Holds back every read of a file until it is let go. */
function gate(on: On, name: string) {
  let isShut = false
  let letGo = () => {}
  let held = Promise.resolve()

  on('fs.read', { path: `/work/.factory/design/${name}` }, async (_$, e, next) => {
    if (isShut) await held

    return next(e)
  })

  return {
    shut: () => {
      isShut = true
      held = new Promise(resolve => {
        letGo = resolve
      })
    },
    open: () => {
      isShut = false
      letGo()
    },
  }
}

for (const surface of SURFACES) {
  describe(`the line pane on ${surface}`, () => {
    test('Brief at work says what the person can do, with no button', async ($, on) => {
      await atTable(on, atBrief())
      const ui = await mounted($, surface)
      const text = await read(ui)

      expect(text).toContain('a-recipe-app')
      expect(text).toContain('The brief is not finished yet')
      expect(text).toContain('If Claude has asked you something, answer it.')
      expect(text).toMatch(/▶\s+Brief/)
      expect(await ui.findAll({ type: 'Button' })).toHaveLength(0)
      await ui.unmount()
    })

    test('Design ready has its count, its version, a button and the command', async ($, on) => {
      await atTable(on, secondVersion(), { files: MORE_SCREENS })
      const ui = await mounted($, surface)
      const text = await read(ui)

      expect(text).toContain('The design is ready for you')
      expect(text).toContain('6 screens · system v2')
      expect(text).toMatch(/✓\s+Brief\s+approved/)
      expect(text).toMatch(/▶\s+Design\s+ready/)
      expect(text).toContain('/factory approve')
      expect(await has(ui, 'approve')).toBe(true)
      await ui.unmount()
    })

    test('Build says the app can be built, and promises no Review or Ship', async ($, on) => {
      await atTable(on, atBuild())
      const ui = await mounted($, surface)
      const text = await read(ui)

      expect(text).toContain('app code can be written')
      expect(text).toMatch(/✓\s+Design\s+approved/)
      expect(text).toContain('3 screens · system v1')
      expect(text).toMatch(/▶\s+Build/)
      expect(text).toMatch(/Review\s+not available yet/)
      expect(text).toMatch(/Ship\s+not available yet/)
      expect(await ui.findAll({ type: 'Button' })).toHaveLength(0)
      await ui.unmount()
    })

    test('strays are named, in the warning colour, with a button to keep them', async ($, on) => {
      const { files } = await atTable(on, designReady())
      await $.session.start({ cwd: '/work', surface: null, isInteractive: false })
      files['/work/a.ts'] = 'x'
      await factory($, 'status')
      const ui = await mounted($, surface)

      expect(await read(ui)).toMatch(/!\s+These files outside .*a\.ts/)
      expect((await ui.find({ type: 'Text', text: /^!$/ }))?.props).toMatchObject({
        color: 'warning',
      })
      expect(await has(ui, 'accept')).toBe(true)
      // It could only be refused, for the reason shown.
      expect(await has(ui, 'approve')).toBe(false)

      await ui.press({ key: 'accept' })
      expect(await read(ui)).toContain('Accepted: a.ts.')
      expect(await read(ui)).not.toContain('!')
      expect(await has(ui, 'approve')).toBe(true)
      expect(await read(ui)).not.toContain('These files outside')
      expect(await has(ui, 'accept')).toBe(false)
      await ui.unmount()
    })

    test('damage says how to get out of it, and offers no button', async ($, on) => {
      await atTable(on, undefined, { files: { '/work/.factory/line.json': '{' } })
      const ui = await mounted($, surface)
      const text = await read(ui)

      expect(text).toMatch(/!\s+Something is wrong with the line/)
      expect(text).toContain('/factory end')
      expect(await ui.findAll({ type: 'Button' })).toHaveLength(0)
      await ui.unmount()
    })

    test('Approve at Design ready moves the line to Build', async ($, on) => {
      const { line, prompts } = await atTable(on, designReady())
      const ui = await mounted($, surface)

      await ui.press({ key: 'approve' })

      expect(line()?.station).toBe('build')
      expect(prompts).toEqual(['Go on with the app.'])
      expect(await read(ui)).toMatch(/▶\s+Build/)
      expect(await read(ui)).toContain('Design is approved.')
      await ui.unmount()
    })
  })
}

describe('the line pane: what it says', () => {
  test('Brief ready says where the brief is', async ($, on) => {
    await atTable(on, briefReady())
    const ui = await mounted($)

    expect(await read(ui)).toContain('Read .factory/brief.md')
    expect(await has(ui, 'approve')).toBe(true)
  })

  test('an approval that lapsed says why, by the files and by the machine', async ($, on) => {
    const { files, kept } = await atTable(on, atBuild())
    files['/work/.factory/design/system.md'] = 'changed'
    const ui = await mounted($)

    expect(await read(ui)).toContain('The design needs your approval again')
    expect(await read(ui)).toContain('It changed after you approved it')
    expect(await has(ui, 'approve')).toBe(true)
    await ui.unmount()

    kept.delete('approvals:/work')
    const other = await mounted($)
    expect(await read(other)).toContain('This machine has no record of your approval')
  })

  test('too many files to check is said, and holds nothing back', async ($, on) => {
    await atTable(on, designReady(), {
      files: Object.fromEntries(
        Array.from({ length: 5001 }, (_, at) => [`/work/src/${at}.ts`, '']),
      ),
    })
    await factory($, 'status')
    const ui = await mounted($)

    expect(await read(ui)).toContain('too many files to check')
    expect(await has(ui, 'accept')).toBe(false)
    expect(await has(ui, 'approve')).toBe(true)
  })

  test('contrast nobody could check is said beside the button', async ($, on) => {
    await atTable(on, atDesign())
    await station($, { action: 'ready' })
    const ui = await mounted($)

    expect(await read(ui)).toMatch(/!\s+The contrast of text could not be checked/)
  })

  test('without a line it says how to start', async ($, on) => {
    await atTable(on)
    const ui = await mounted($)

    expect(await read(ui)).toContain('Start one with your app idea')
    expect(await ui.findAll({ type: 'Button' })).toHaveLength(0)
  })

  test('as a small widget it says where the line is and what to type', async ($, on) => {
    await atTable(on, designReady())
    const ui = await mounted($, 'desktop', { placement: 'widget' })

    expect(await read(ui)).toContain('The design is ready for you')
    expect(await read(ui)).toContain('/factory approve')
    expect(await ui.findAll({ type: 'Button' })).toHaveLength(0)
  })

  test('narrow, what a station has goes under its state', async ($, on) => {
    await atTable(on, designReady())
    const ui = await mounted($, 'terminal', { bodyColumns: 26 })

    expect(
      (await ui.find({ type: 'Text', text: /3 screens/ }))?.text,
    ).toBe('3 screens · system v1')
  })

  test('where even the project can’t be told, it says so and to try again', async ($, on) => {
    await atTable(on, designReady(), {
      git: new Proxy({}, {
        ownKeys: () => {
          throw new Error('git is gone')
        },
      }),
    })
    const ui = await mounted($)

    expect(await read(ui)).toBe(
      'The factory could not read where the line is. Try again.',
    )
  })
})

describe('the line pane: when it is drawn again', () => {
  test('as a command, the hand-off tool or the end moves the line', async ($, on) => {
    await atTable(on, atBrief())
    const ui = await mounted($)

    await station($, { action: 'ready' })
    expect(await read(ui)).toContain('The brief is ready for you')
    await factory($, 'approve')
    expect(await read(ui)).toContain('The design is not finished yet')
    await factory($, 'end')
    expect(await read(ui)).toContain('Start one with your app idea')
  })

  test('at the end of a turn, for files changed by hand', async ($, on) => {
    const { files } = await atTable(on, atBuild())
    const ui = await mounted($)
    expect(await read(ui)).toMatch(/▶\s+Build/)

    files['/work/.factory/design/system.md'] = 'changed'
    await endTurn($)

    expect(await read(ui)).toContain('The design needs your approval again')
  })
})

describe('the line pane: approving', () => {
  test('it says at once that it is working, and a second press does nothing', async ($, on) => {
    const reading = gate(on, 'flows.md')
    const { line, prompts, clock } = await atTable(on, designReady())
    const ui = await mounted($)
    reading.shut()

    const first = ui.press({ key: 'approve' })
    // The same button, pressed before it was drawn away.
    const second = ui.press({ key: 'approve' })
    await second.catch(() => undefined)
    await clock.settle()

    expect(await read(ui)).toContain('Checking the design')
    expect(await has(ui, 'approve')).toBe(false)
    expect(line()?.station).toBe('design')

    reading.open()
    await first
    expect(line()?.station).toBe('build')
    expect(prompts).toHaveLength(1)
    expect(await read(ui)).not.toContain('Checking the design')
  })

  test('a refusal is shown in the pane, whole, and goes once the work goes on', async ($, on) => {
    const { files, line } = await atTable(on, designReady())
    files['/work/.factory/design/flows.md'] = ''
    const ui = await mounted($)

    await ui.press({ key: 'approve' })

    expect(line()?.station).toBe('design')
    expect(await read(ui)).toContain('Design can’t be approved yet.')
    expect(await has(ui, 'approve')).toBe(true)

    await station($, { action: 'revise' })
    expect(await read(ui)).not.toContain('can’t be approved yet')
  })

  test('strays found by the press are said once', async ($, on) => {
    const { files, line } = await atTable(on, designReady())
    await $.session.start({ cwd: '/work', surface: null, isInteractive: false })
    const ui = await mounted($)
    files['/work/a.ts'] = 'x'

    await ui.press({ key: 'approve' })

    expect(line()?.station).toBe('design')
    expect(await ui.findAll({ type: 'Text', text: /These files outside/ })).toHaveLength(1)
    expect(await has(ui, 'accept')).toBe(true)
  })

  test('a button drawn for one version does not approve another', async ($, on) => {
    const drawnFor = designReady()
    const { kept, line } = await atTable(on, drawnFor)
    const ui = await mounted($)
    // Another session made a new version, which this pane has not heard of.
    kept.set('line:/work', JSON.stringify({ ...drawnFor, systemVersion: 2 }))

    await ui.press({ key: 'approve' })

    expect(line()?.station).toBe('design')
    expect(await read(ui)).toContain('The line moved meanwhile')
    expect(await read(ui)).toContain('system v2')
  })

  test('Accept keeps no file the pane has not shown', async ($, on) => {
    const { files } = await atTable(on, designReady())
    await $.session.start({ cwd: '/work', surface: null, isInteractive: false })
    files['/work/a.ts'] = 'x'
    await factory($, 'status')
    const ui = await mounted($)
    files['/work/b.ts'] = 'x'

    await ui.press({ key: 'accept' })
    expect(await read(ui)).toMatch(/These files outside .*a\.ts, b\.ts/)

    await ui.press({ key: 'accept' })
    expect(await read(ui)).toContain('Accepted: a.ts, b.ts.')
  })

  test('a station that became ready just now is not approved by a press', async ($, on) => {
    const { line, clock } = await atTable(on, atBrief())
    const ui = await mounted($)
    await station($, { action: 'ready' })

    await ui.press({ key: 'approve' })
    expect(line()?.station).toBe('brief')
    expect(await read(ui)).toContain(
      'It became ready just now. Have a look first, then press Approve again.',
    )

    await clock.advance(3000)
    await ui.press({ key: 'approve' })
    expect(line()?.station).toBe('design')
  })

  test('in a session Claude started no button does anything', async ($, on) => {
    const { files, line } = await atTable(on, designReady(), {
      env: { CLAUDE_CODE_CHILD_SESSION: '1' },
    })
    await $.session.start({ cwd: '/work', surface: null, isInteractive: false })
    const ui = await mounted($)

    await ui.press({ key: 'approve' })
    expect(await read(ui)).toContain('Only the person moves the factory line')

    files['/work/a.ts'] = 'x'
    await factory($, 'status')
    await ui.press({ key: 'accept' })
    expect(line()?.station).toBe('design')
    expect(await factory($, 'status')).toContain('a.ts')
  })

  test('what the press did is said until the turn it set going ends', async ($, on) => {
    await atTable(on, briefReady())
    const ui = await mounted($)

    await ui.press({ key: 'approve' })
    expect(await read(ui)).toContain('Brief is approved.')
    await endTurn($)
    expect(await read(ui)).not.toContain('Brief is approved.')
    expect(await read(ui)).toContain('The design is not finished yet')
  })
})

describe('/factory alone', () => {
  test('shows the pane, and hides it', async ($, on) => {
    const open = paneHost(on)
    await atTable(on, designReady())

    expect(await factory($)).toBe('Factory pane shown. /factory hides it.')
    expect(open).toEqual(['factory'])
    expect(await factory($)).toBe('Factory pane hidden.')
    expect(open).toEqual([])
  })

  test('brings one behind another to the front', async ($, on) => {
    const open = paneHost(on, { isShown: false })
    await atTable(on, designReady())

    await factory($)
    expect(await factory($)).toMatch(/shown/)
    expect(open).toEqual(['factory'])
  })

  test('answers with the status where the pane has no place, and leaves none waiting', async ($, on) => {
    const open = paneHost(on, { isPlaced: false })
    await atTable(on, designReady())

    expect(await factory($)).toBe(await factory($, 'status'))
    expect(open).toEqual([])
  })

  test('without a line says how to start, and opens nothing', async ($, on) => {
    const open = paneHost(on)
    await atTable(on)

    expect(await factory($)).toContain('Start one with your app idea')
    expect(open).toEqual([])
  })

  test('shows no pane for anyone but the person', async ($, on) => {
    const open = paneHost(on)
    await atTable(on, designReady())

    expect(await factory($, '', { kind: 'plugin', name: 'other' })).toContain('is at Design')
    expect(open).toEqual([])
  })

  test('status stays text', async ($, on) => {
    const open = paneHost(on)
    await atTable(on, designReady())

    expect(await factory($, 'status')).toContain('is at Design')
    expect(open).toEqual([])
  })

  test('finds what changed before it was opened', async ($, on) => {
    paneHost(on)
    const { files } = await atTable(on, designReady())
    await $.session.start({ cwd: '/work', surface: null, isInteractive: false })
    files['/work/a.ts'] = 'x'

    await factory($)

    expect(await read(await mounted($))).toContain('a.ts')
  })

  test('neither starting a line nor a station becoming ready opens it', async ($, on) => {
    const open = paneHost(on)
    await atTable(on)

    expect(await factory($, 'a recipe app')).toContain('Type /factory to see where it is')
    expect(open).toEqual([])
  })
})
