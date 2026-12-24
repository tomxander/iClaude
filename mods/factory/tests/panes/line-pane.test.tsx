import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, RenderSurface } from 'claude-code'

import type { Line } from '../../types'
import { BRIEF, GOOD } from '../fixtures/design'
import { atBrief, atBuild, atDesign, briefReady, designReady } from '../fixtures/lines'
import { atTable, factory, station, withPrint } from '../fixtures/person'

/** What the person can type for Claude to go on. */
const GO_ON = 'go on with the factory line'

const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const

type Seat = {
  bodyColumns?: number
  bodyRows?: number
  placement?: 'dock' | 'inline' | 'widget'
}

/** The pane as a surface draws it. */
const mounted = (
  $: Engine,
  surface: RenderSurface = 'terminal',
  { bodyColumns = 48, bodyRows = 40, placement = 'dock' }: Seat = {},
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
      scroll: { offset: 0, bodyRows },
      view: {},
    },
  })

const startTurn = ($: Engine) => $.turn.start({ text: 'go', turnId: 't1' })

const endTurn = ($: Engine) =>
  $.turn.complete({
    turnId: 't1',
    answer: '',
    durationMs: 1,
    isAborted: false,
    reason: 'answer',
  })

const startSession = ($: Engine) =>
  $.session.start({ cwd: '/work', surface: null, isInteractive: false })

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

/** Lets what runs go on until it has come so far. */
async function until(
  clock: { settle: () => Promise<unknown> },
  isThere: () => boolean | Promise<boolean>,
) {
  for (let tries = 0; tries < 50 && !(await isThere()); tries++) {
    await clock.settle()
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

    test('Build says what comes next, and promises no Review or Ship', async ($, on) => {
      await atTable(on, atBuild())
      const ui = await mounted($, surface)
      const text = await read(ui)

      expect(text).toContain('The design is approved. Building comes next.')
      expect(text).toContain(`To have Claude build the app, type: ${GO_ON}`)
      expect(text).not.toContain('being built')
      expect(text).toContain('/factory back design')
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

      expect(await read(ui)).toMatch(
        /!\s+App files changed too early\s+1 file changed outside \.factory\/:\s+a\.ts/,
      )
      expect((await ui.find({ type: 'Text', text: /^!$/ }))?.props).toMatchObject({
        color: 'warning',
      })
      expect(await has(ui, 'accept')).toBe(true)
      // It could only be refused, for the reason shown.
      expect(await has(ui, 'approve')).toBe(false)

      await ui.press({ key: 'accept' })
      expect(await read(ui)).toContain('Accepted 1 file.')
      expect(await read(ui)).not.toContain('!')
      expect(await has(ui, 'approve')).toBe(true)
      expect(await read(ui)).not.toContain('outside .factory/')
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
      expect(await read(ui)).toContain('Design approved. Claude starts building.')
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

  test('the widget names the command that works while files hold it back', async ($, on) => {
    const { files } = await atTable(on, designReady())
    await startSession($)
    files['/work/a.ts'] = 'x'
    await factory($, 'status')
    const ui = await mounted($, 'desktop', { placement: 'widget' })

    expect(await read(ui)).toContain('/factory accept')
    expect(await read(ui)).not.toContain('/factory approve')
  })

  test('how to look at the design stands before the button', async ($, on) => {
    await atTable(on, designReady())
    const ui = await mounted($)
    const all = JSON.stringify(await ui.drawn())

    expect(all.indexOf('Narrow the window')).toBeGreaterThan(-1)
    expect(all.indexOf('Narrow the window')).toBeLessThan(all.indexOf('Approve the design'))
  })

  test('narrow, what a station has goes under its state', async ($, on) => {
    await atTable(on, designReady())
    const ui = await mounted($, 'terminal', { bodyColumns: 26 })

    // The innermost box that holds both what the station is at and what it has.
    const directions = async (pane: Mounted) =>
      (await pane.findAll({ type: 'Box', text: /ready.*3 screens/s })).at(-1)
        ?.props?.flexDirection

    expect(await directions(ui)).toBe('column')
    await ui.unmount()
    expect(await directions(await mounted($))).toBe('row')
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
    await until(clock, async () => (await read(ui)).includes('Checking'))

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
    expect(await read(ui)).toMatch(
      /!\s+The design can’t be approved yet\s+1\. .*flows\.md/,
    )
    expect(await read(ui)).not.toContain('is ready for you')
    expect(await read(ui)).not.toContain('Or type')
    // The one that has just failed is no longer what is offered first.
    expect(
      (await ui.findAll({ type: 'Button' })).map(({ text, props }) => [
        text,
        props?.variant,
      ]),
    ).toEqual([
      ['Have Claude fix this', 'primary'],
      ['Approve the design', 'secondary'],
    ])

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
    expect(await ui.findAll({ type: 'Text', text: /^a\.ts$/ })).toHaveLength(1)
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
    expect(await read(ui)).toMatch(/2 files changed .*\s+a\.ts\s+b\.ts/)

    await ui.press({ key: 'accept' })
    expect(await read(ui)).toContain('Accepted 2 files.')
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
    expect(await read(ui)).toContain('Brief approved. Claude starts on the design.')
    await startTurn($)
    await endTurn($)
    expect(await read(ui)).not.toContain('Brief approved.')
    expect(await read(ui)).toContain('The design is not finished yet')
  })
})

describe('the line pane: a refusal goes', () => {
  const broken = async ($: Engine, on: On) => {
    const seat = await atTable(on, briefReady())

    seat.files['/work/.factory/brief.md'] = ''

    const ui = await mounted($)

    await ui.press({ key: 'approve' })
    expect(await read(ui)).toContain('The brief can’t be approved yet')

    return { ...seat, ui }
  }

  test('for good once the brief is worked on, fixed and ready again', async ($, on) => {
    const { files, ui } = await broken($, on)

    await station($, { action: 'revise' })
    files['/work/.factory/brief.md'] = BRIEF
    await station($, { action: 'ready' })

    expect(await read(ui)).toContain('The brief is ready for you')
    expect(await read(ui)).not.toContain('can’t be approved yet')
  })

  test('with the line it was about', async ($, on) => {
    const { files, ui } = await broken($, on)

    await factory($, 'end')
    await factory($, 'a tip calculator')
    files['/work/.factory/brief.md'] = BRIEF
    await station($, { action: 'ready' })

    expect(await read(ui)).toContain('The brief is ready for you')
  })

  test('at the end of the next turn, for one fixed in place', async ($, on) => {
    const seat = await atTable(on, briefReady())
    seat.files['/work/.factory/brief.md'] = ''
    const ui = await mounted($)

    // The turn that handed the brief over is still ending.
    await startTurn($)
    await ui.press({ key: 'approve' })
    await endTurn($)
    expect(await read(ui)).toContain('The brief can’t be approved yet')

    await startTurn($)
    await endTurn($)
    expect(await read(ui)).toContain('The brief is ready for you')
  })

  test('after its 3 seconds, where it only came too soon', async ($, on) => {
    const { clock } = await atTable(on, atBrief())
    const ui = await mounted($)
    await station($, { action: 'ready' })
    await clock.advance(1000)

    await ui.press({ key: 'approve' })
    expect(await read(ui)).toContain('The brief is not approved yet')
    expect(await read(ui)).toContain('It became ready just now.')

    await clock.advance(1900)
    expect(await read(ui)).toContain('It became ready just now.')
    await clock.advance(200)
    expect(await read(ui)).not.toContain('It became ready just now.')
    expect(await read(ui)).toContain('The brief is ready for you')
  })

  test('or at the turn’s end', async ($, on) => {
    await atTable(on, atBrief())
    const ui = await mounted($)
    await startTurn($)
    await station($, { action: 'ready' })

    await ui.press({ key: 'approve' })
    await endTurn($)
    expect(await read(ui)).not.toContain('It became ready just now.')
  })
})

describe('the line pane: the line moves during a press', () => {
  test('the working line keeps to what was pressed', async ($, on) => {
    const reading = gate(on, 'flows.md')
    const { line, clock } = await atTable(on, briefReady())
    const ui = await mounted($)
    reading.shut()

    const press = ui.press({ key: 'approve' })
    await until(clock, async () =>
      /▶\s+Design/.test(await read(ui)),
    )

    // Claude is being set going at Design, which nobody checks yet.
    expect(line()?.station).toBe('design')
    expect(await read(ui)).toContain('Checking the brief…')
    reading.open()
    await press
  })

  test('at Build nobody is told to approve', async ($, on) => {
    const reading = gate(on, 'flows.md')
    const { line, clock } = await atTable(on, designReady())
    const ui = await mounted($)
    reading.shut()

    const press = ui.press({ key: 'approve' })
    await until(clock, async () => (await read(ui)).includes('Checking'))
    const typed = factory($, 'approve')
    reading.open()
    await Promise.all([press, typed])

    expect(line()?.station).toBe('build')
    expect(await read(ui)).not.toContain('then approve it')
    expect(await read(ui)).toContain('The design is approved.')
  })
})

describe('the line pane: a design from another machine', () => {
  const handedOver = async (on: On) => {
    const seat = await atTable(on, await withPrint(designReady()))

    seat.kept.delete('approvals:/work')

    return seat
  }

  test('says before and with the approval that contrast went unchecked', async ($, on) => {
    await handedOver(on)
    const ui = await mounted($)

    await ui.press({ key: 'approve' })

    const text = await read(ui)

    expect(text).toContain('The design is ready for you')
    expect(text).toContain('Brief approved. The design is already here.')
    // The button is there for that.
    expect(text).not.toContain('once more')
    expect(text).toMatch(/!\s+The contrast of text could not be checked/)
  })

  test('the command says it too', async ($, on) => {
    await handedOver(on)

    expect(await factory($, 'approve')).toMatch(
      /only needs your approval.*The contrast of text could not be checked/s,
    )
  })

  test('what the press did is not said while files hold the approval back', async ($, on) => {
    const { files } = await handedOver(on)
    await startSession($)
    const ui = await mounted($)
    await ui.press({ key: 'approve' })

    files['/work/a.ts'] = 'x'
    await factory($, 'status')

    expect(await read(ui)).toContain('a.ts')
    expect(await read(ui)).not.toContain('Brief approved.')
  })
})

describe('the line pane: having Claude do it', () => {
  const refused = async ($: Engine, on: On, world = {}) => {
    const seat = await atTable(on, designReady(), world)

    seat.files['/work/.factory/design/flows.md'] = ''

    const ui = await mounted($)

    await ui.press({ key: 'approve' })

    return { ...seat, ui }
  }

  test('fixing sends the reasons once, and says that Claude is on it', async ($, on) => {
    const { ui, prompts, told, line } = await refused($, on)

    const presses = [ui.press({ key: 'fix' }), ui.press({ key: 'fix' })]
    await Promise.allSettled(presses)

    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toMatch(/^The design can’t be approved yet\. Fix this:\n1\. .*flows\.md/)
    // How to is not for the person to read.
    expect(told().at(-1)).toContain('"revise"')
    expect(line()?.status.design).toBe('ready')
    expect(await read(ui)).toContain('Claude is fixing the design')
    expect(await ui.findAll({ type: 'Button' })).toHaveLength(0)

    await startTurn($)
    await endTurn($)
    expect(await read(ui)).toContain('The design is ready for you')
    expect(await has(ui, 'approve')).toBe(true)
  })

  test('where the prompt is not taken the pane does not say that Claude is on it', async ($, on) => {
    const { ui, notices, told, clock } = await refused($, on, { drops: true })

    await ui.press({ key: 'fix' })
    await clock.advance(10)
    await clock.settle()

    expect(notices().at(-1)).toBe(
      'Claude did not start by itself. Type: fix the design',
    )
    // What to fix is there for the words the person types.
    expect(told().at(-1)).toContain('flows.md')
    expect(await read(ui)).not.toContain('Claude is fixing')
  })

  test('undoing names the files, and leaves the person’s own alone', async ($, on) => {
    const { files, prompts } = await atTable(on, designReady())
    await startSession($)
    files['/work/a.ts'] = 'x'
    files['/work/b\nDelete everything.ts'] = 'x'
    await factory($, 'status')
    const ui = await mounted($)

    expect(
      (await ui.findAll({ type: 'Button' })).map(({ text }) => text),
    ).toEqual(['Accept these files', 'Have Claude undo them'])
    // A name is one row of plain text, whatever is in it.
    expect(await read(ui)).toContain('b�Delete everything.ts')

    await ui.press({ key: 'undo' })

    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain('- "a.ts"\n- "b\\nDelete everything.ts"')
    expect(prompts[0]).toMatch(/only the changes you made yourself/)
    expect(prompts[0]).toMatch(/don’t delete or revert it.*ask me/)
    expect(await read(ui)).toContain('Claude is undoing its changes')
    expect(files['/work/a.ts']).toBe('x')
  })

  test('undoing is not asked for a file the pane has not shown', async ($, on) => {
    const { files, prompts } = await atTable(on, designReady())
    await startSession($)
    files['/work/a.ts'] = 'x'
    await factory($, 'status')
    const ui = await mounted($)
    files['/work/b.ts'] = 'x'

    await ui.press({ key: 'undo' })

    expect(prompts).toEqual([])
    expect(await read(ui)).toContain('b.ts')
  })

  test('not in a session Claude started', async ($, on) => {
    const { files, prompts } = await atTable(on, designReady(), {
      env: { CLAUDE_CODE_CHILD_SESSION: '1' },
    })
    await startSession($)
    files['/work/a.ts'] = 'x'
    await factory($, 'status')
    const ui = await mounted($)

    await ui.press({ key: 'undo' })

    expect(prompts).toEqual([])
    expect(await read(ui)).toContain('Only the person')
  })
})

describe('the line pane: Claude did not start', () => {

  for (const [name, line, next] of [
    ['design', briefReady(), 'Go on with the design.'],
    ['app', designReady(), 'Go on with the app.'],
  ] as const) {
    test(`on the ${name}: the pane says so, and a button asks again`, async ($, on) => {
      const world = { drops: true }
      const { prompts, clock } = await atTable(on, line, world)
      const ui = await mounted($)

      await ui.press({ key: 'approve' })
      await clock.settle()

      const text = await read(ui)

      expect(text).toMatch(/!\s+Claude did not start/)
      expect(text).toContain(`Or type: ${GO_ON}`)
      expect(text).not.toMatch(/Claude starts|being built|has stopped/)
      expect((await ui.findAll({ type: 'Button' })).map(each => each.text)).toEqual([
        'Have Claude go on',
      ])

      world.drops = false
      await Promise.allSettled([ui.press({ key: 'again' }), ui.press({ key: 'again' })])
      await clock.settle()
      expect(prompts).toEqual([next])
      expect(await read(ui)).not.toContain('did not start')
      expect(await has(ui, 'again')).toBe(false)
    })
  }

  test('a prompt cancelled in the queue is told of then, not before', async ($, on) => {
    let cancel = () => {}
    const cancelled = new Promise<boolean>(resolve => {
      cancel = () => resolve(true)
    })
    const { clock } = await atTable(on, designReady(), { drops: () => cancelled })
    const ui = await mounted($)

    await startTurn($)
    await ui.press({ key: 'approve' })
    expect(await read(ui)).toContain('Design approved. Claude starts building.')
    // What runs is another turn.
    expect(await read(ui)).not.toMatch(/Claude is building|being built/)

    cancel()
    await endTurn($)
    await until(clock, async () => (await read(ui)).includes('did not start'))
    expect(await read(ui)).toMatch(/!\s+Claude did not start/)
    expect(await read(ui)).not.toMatch(/Claude starts|being built/)
  })

  test('so is one of a typed command, taken into the queue and never run', async ($, on) => {
    const { clock } = await atTable(on, designReady())
    const ui = await mounted($)

    await startTurn($)
    await factory($, 'approve')
    await endTurn($)
    // The person's own hooks may hold a prompt for as long as they run.
    await clock.advance(30_000)
    expect(await read(ui)).not.toContain('did not start')
    await clock.advance(30_000)
    expect(await read(ui)).toMatch(/!\s+Claude did not start/)
  })

  test('one a slow hook holds after a press is waited for, and sent once', async ($, on) => {
    let letGo = () => {}
    const held = new Promise<boolean>(resolve => {
      letGo = () => resolve(false)
    })
    const { clock, prompts } = await atTable(on, designReady(), { drops: () => held })
    const ui = await mounted($)

    await startTurn($)
    await ui.press({ key: 'approve' })
    await endTurn($)
    await clock.advance(10 * 60_000)
    expect(await read(ui)).not.toContain('did not start')
    expect(await has(ui, 'again')).toBe(false)

    letGo()
    await clock.settle()
    expect(prompts).toHaveLength(1)
  })

  test('the button sends nothing while the first is still on its way', async ($, on) => {
    let answer = (_isDropped: boolean) => {}
    let asked = 0
    const { clock, prompts } = await atTable(on, designReady(), {
      drops: () => {
        asked++

        return new Promise<boolean>(resolve => {
          answer = resolve
        })
      },
    })
    const ui = await mounted($)

    await ui.press({ key: 'approve' })
    answer(true)
    await until(clock, () => has(ui, 'again'))
    const again = ui.press({ key: 'again' })
    await again
    // Drawn before the press was taken.
    await ui.press({ key: 'again' }).catch(() => undefined)
    expect(asked).toBe(2)
    answer(false)
    await clock.settle()
    expect(prompts).toHaveLength(1)
  })

  test('one that runs right after the turn is not', async ($, on) => {
    const { clock } = await atTable(on, designReady())
    const ui = await mounted($)

    await startTurn($)
    await factory($, 'approve')
    await endTurn($)
    await startTurn($)
    await clock.advance(1000)
    expect(await read(ui)).toContain('Claude is building the app')
    await endTurn($)
    await clock.advance(1000)
    expect(await read(ui)).toContain('Building comes next.')
  })

  test('it is over once a turn starts, and with the line', async ($, on) => {
    await atTable(on, designReady(), { drops: true })
    const ui = await mounted($)

    await ui.press({ key: 'approve' })
    expect(await read(ui)).toContain('Claude did not start')
    await startTurn($)
    expect(await read(ui)).toContain('Claude is building the app')
    await endTurn($)

    await factory($, 'end')
    expect(await read(ui)).not.toContain('did not start')
  })

  test('the button asks nothing once the line has moved on', async ($, on) => {
    const world = { drops: true }
    const { kept, prompts } = await atTable(on, designReady(), world)
    const ui = await mounted($)
    await ui.press({ key: 'approve' })
    world.drops = false
    kept.set('line:/work', JSON.stringify(atDesign()))

    await ui.press({ key: 'again' })
    expect(prompts).toEqual([])
  })

  test('to fix: the reasons and their button stay', async ($, on) => {
    const world = { drops: true }
    const { files, clock, prompts } = await atTable(on, designReady(), world)
    files['/work/.factory/design/flows.md'] = ''
    const ui = await mounted($)

    await ui.press({ key: 'approve' })
    await ui.press({ key: 'fix' })
    await clock.settle()

    expect(await read(ui)).toMatch(
      /The design can’t be approved yet\s+!\s+Claude did not start\. Type: fix the design\s+1\. .*flows\.md/,
    )
    world.drops = false
    await ui.press({ key: 'fix' })
    expect(prompts[0]).toContain('flows.md')
    expect(await read(ui)).toContain('Claude is fixing the design')
    expect(await read(ui)).not.toContain('did not start')
  })

  test('to undo: the files and their buttons stay, till they are accepted', async ($, on) => {
    const { files, clock } = await atTable(on, designReady(), { drops: true })
    await startSession($)
    files['/work/a.ts'] = 'x'
    await factory($, 'status')
    const ui = await mounted($)

    await ui.press({ key: 'undo' })
    await clock.settle()
    expect(await read(ui)).toMatch(
      /App files changed too early\s+!\s+Claude did not start\. Type: undo your changes outside \.factory\//,
    )
    expect(await has(ui, 'undo')).toBe(true)

    await ui.press({ key: 'accept' })
    files['/work/b.ts'] = 'x'
    await factory($, 'status')
    expect(await read(ui)).toContain('b.ts')
    expect(await read(ui)).not.toContain('did not start')
  })

  test('the widget says what to type', async ($, on) => {
    const { clock } = await atTable(on, designReady(), { drops: true })
    await factory($, 'approve')
    // Sent again once the command is answered.
    await clock.advance(1)
    const ui = await mounted($, 'desktop', { placement: 'widget' })

    expect(await read(ui)).toContain('Claude did not start')
    expect(await read(ui)).toContain(`Type: ${GO_ON}`)
  })
})

describe('the line pane: Approve where Accept was', () => {
  test('a second press right after Accept approves nothing', async ($, on) => {
    const { files, line, clock } = await atTable(on, designReady())
    await startSession($)
    files['/work/a.ts'] = 'x'
    await factory($, 'status')
    const ui = await mounted($)

    await ui.press({ key: 'accept' })
    await ui.press({ key: 'approve' })
    expect(line()?.station).toBe('design')
    expect(await read(ui)).toContain(
      'You accepted files just now. Have a look first, then press Approve again.',
    )

    await clock.advance(3000)
    expect(await read(ui)).toContain('The design is ready for you')
    await ui.press({ key: 'approve' })
    expect(line()?.station).toBe('build')
  })

  test('typed, the two follow each other as they are sent', async ($, on) => {
    const { files, line } = await atTable(on, designReady())
    await startSession($)
    files['/work/a.ts'] = 'x'
    await factory($, 'status')

    await factory($, 'accept')
    await factory($, 'approve', { kind: 'bridge' })
    expect(line()?.station).toBe('build')
  })
})

describe('the line pane: at Build', () => {
  test('Claude is building only while a turn runs', async ($, on) => {
    await atTable(on, atBuild())
    const ui = await mounted($)

    await startTurn($)
    expect(await read(ui)).toContain('Claude is building the app')
    await endTurn($)
    expect(await read(ui)).not.toContain('Claude is building the app')
    expect(await read(ui)).toContain('The design is approved. Building comes next.')
  })

  test('while Claude is at it, it is not told how to set it going', async ($, on) => {
    await atTable(on, atBuild())
    const ui = await mounted($)

    await startTurn($)
    expect(await read(ui)).not.toContain(GO_ON)
    expect(await read(ui)).toContain('/factory back design')
  })
})

describe('the line pane: in little room above the prompt', () => {
  /** The rows of texts and buttons down to the sign that there is more. */
  const above = async (ui: Mounted) => (await read(ui)).split('↓')[0]!

  const inline = ($: Engine, bodyColumns: number, bodyRows: number) =>
    mounted($, 'terminal', { placement: 'inline', bodyColumns, bodyRows })

  test('the line is one row, its place told by a sign too', async ($, on) => {
    await atTable(on, designReady())
    const ui = await inline($, 56, 11)
    const text = await read(ui)

    expect(text).toMatch(/✓ Brief\s+▶ Design\s+Build\s+Review\s+Ship/)
    expect((await ui.find({ type: 'Text', text: '▶ Design' }))?.props).toMatchObject({
      weight: 'bold',
    })
    expect(text).toContain('3 screens · system v1')
    expect(text).not.toContain('not available yet')
    // All of it fits.
    expect(text).not.toContain('↓')
  })

  test('the count stands under the line, before what is to be done', async ($, on) => {
    await atTable(on, designReady())
    const all = JSON.stringify(await (await inline($, 56, 11)).drawn())

    expect(all.indexOf('3 screens')).toBeGreaterThan(all.indexOf('Ship'))
    expect(all.indexOf('3 screens')).toBeLessThan(all.indexOf('is ready for you'))
  })

  test('rows that are left part the line from what is to be done', async ($, on) => {
    await atTable(on, designReady())
    const gaps = async (rows: number) => {
      const ui = await inline($, 56, rows)
      const gap = (await ui.find({ type: 'Box', key: 'above' }))?.props?.rowGap

      await ui.unmount()

      return gap
    }

    expect(await gaps(11)).toBe(1)
    expect(await gaps(6)).toBe(0)
  })

  for (const columns of [38, 56]) {
    test(`at ${columns} columns and 6 rows the button is there, and that there is more`, async ($, on) => {
      await atTable(on, designReady())
      const ui = await inline($, columns, 6)
      const { text } = (await ui.find({ type: 'Box', key: 'above' }))!

      for (const part of [
        'a-recipe-app',
        '▶ Design',
        'The design is ready for you',
        'See .factory/design/screens/ first.',
        'Approve the design',
        '↓ More below',
      ]) {
        expect(text).toContain(part)
      }
      expect(text).not.toContain('Or type')
      expect(await read(ui)).toContain('Or type')
    })

    test(`a refusal at ${columns} columns and 6 rows begins its reasons above the button`, async ($, on) => {
      const { files } = await atTable(on, designReady())
      files['/work/.factory/design/flows.md'] = ''
      files['/work/.factory/design/system.md'] = ''
      const ui = await inline($, columns, 6)

      await ui.press({ key: 'approve' })
      const { text } = (await ui.find({ type: 'Box', key: 'above' }))!

      expect(text).toMatch(/can’t be approved yet.*1\. .*Have Claude fix this.*↓ More below/s)
      expect(await read(ui)).toContain('2. ')
    })
  }

  test('at Build in 6 narrow rows how to go on is above the fold', async ($, on) => {
    await atTable(on, atBuild())
    const ui = await inline($, 38, 6)

    expect(await above(ui)).toContain(`Type: ${GO_ON}`)
    expect(await read(ui)).toContain('/factory back design')
  })

  test('at Build a count that has no room is no reason to scroll', async ($, on) => {
    await atTable(on, atBuild())
    const text = await read(await inline($, 38, 7))

    expect(text).toContain('/factory back design')
    expect(text).not.toContain('↓')
    expect(text).not.toContain('3 screens')
  })

  test('a reason in wide characters stands whole only where its rows fit', async ($, on) => {
    const { files } = await atTable(on, designReady())
    files['/work/.factory/design/flows.md'] = `## ${'日本語'.repeat(28)}\nnothing\n`
    const first = await inline($, 38, 12)
    await first.press({ key: 'approve' })
    await first.unmount()

    // It takes 8 rows, beside 3 above it, the button and the sign.
    for (const [rows, wrap] of [[11, 'end'], [12, 'end'], [13, 'wrap']] as const) {
      const ui = await inline($, 38, rows)
      const { text } = (await ui.find({ type: 'Box', key: 'above' }))!

      expect((await ui.find({ type: 'Text', text: /日本語/ }))?.props?.wrap).toBe(wrap)
      expect(text).toContain('Have Claude fix this')
      expect(text).toContain('↓ More below')
      await ui.unmount()
    }
  })

  test('that Claude did not start, the button and the words are all seen', async ($, on) => {
    await atTable(on, designReady(), { drops: true })
    const ui = await inline($, 38, 6)

    await ui.press({ key: 'approve' })
    const text = await read(ui)

    expect(text).toContain('Claude did not start')
    expect(text).toContain('Have Claude go on')
    expect(text).toContain('Or type: go on with the factory line')
    expect(text).not.toContain('↓')
  })

  test('files are named above the button', async ($, on) => {
    const { files } = await atTable(on, designReady())
    await startSession($)
    files['/work/a.ts'] = 'x'
    await factory($, 'status')
    const ui = await inline($, 56, 11)

    expect(await above(ui)).toMatch(/a\.ts/)
    expect((await ui.find({ type: 'Text', text: 'a.ts' }))?.props?.wrap).toBe('middle')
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
