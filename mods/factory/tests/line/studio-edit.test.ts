import type { EngineInterface } from 'claude-code'
import { describe, expect, test } from 'claude-code/testing'

import type { Line, Piece, PieceStyle, StudioEdit } from '../../types'
import { putBack, setPiece, setValue, stepPiece, stepValue } from '../../hooks/canvas/change'
import type { Studio } from '../../hooks/canvas/gather'
import { aimedOf, aimedToken } from '../../hooks/line/aim'
import { parseTokens } from '../../hooks/docs/tokens'
import { elementsIn } from '../../hooks/docs/markup'
import { act } from '../../hooks/line/act'
import { noteAsked } from '../../hooks/line/going'
import { fingerprint, readLine } from '../../hooks/line/keep'
import {
  NOTHING_BY_HAND,
  editDesign,
  historyOf,
  likeCount,
  redo,
  tokensFor,
  undo,
} from '../../hooks/line/studio-edit'
import { triedOf } from '../../hooks/line/tried'
import { press } from '../../hooks/panes/press'
import { CHROME, pictureOf } from '../fixtures/browser'
import { GOOD } from '../fixtures/design'
import { engineOver } from '../fixtures/files'
import { atBuild, atDesign, designReady, projectAt } from '../fixtures/lines'
import { aWhile } from '../fixtures/still'

const DESIGN = '/work/.factory/design'
const at = (name: string) => `${DESIGN}/screens/${name}.html`
const VARIANT = `${DESIGN}/variants/home-a.html`
const TOKENS = `${DESIGN}/tokens.css`

const page = (...sections: [state: string, inner: string][]) =>
  `<link rel="stylesheet" href="../tokens.css">${sections
    .map(([state, inner]) => `<section data-state="${state}">${inner}</section>`)
    .join('')}`

const PAGES = {
  [at('home')]: page([
    'default',
    '<h1>The bill</h1><button>Split it</button><button>Add</button>',
  ]),
  [at('split')]: page(
    ['default', '<h1>Who owes</h1><button>Split it</button>'],
    ['empty', '<h1>Nobody</h1><button>Add</button>'],
  ),
  [VARIANT]: page(['default', '<h1>Bill A</h1><button>Split it</button>']),
}

const place = { home: '/work', root: '/work', isWorktree: false }
const first = { station: 'design', systemVersion: 1 } as const

type Hooks = {
  /** Runs before a file is put in its place; what it throws, that throws. */
  onRename?: (to: string) => void
  env?: Record<string, string>
  links?: Record<string, string>
}

/** A design to be changed, with a browser that waits while `gate` is shut. */
async function studio(
  line: Line = designReady(),
  { onRename, env = {}, links }: Hooks = {},
) {
  const { files, store } = await projectAt(line, {
    ...GOOD,
    ...PAGES,
    [CHROME]: '',
  })
  const base = engineOver(files, new Map(Object.entries(store)), { links })
  const timers: { at: number; run: () => void }[] = []
  const looks = { count: 0, now: 0, most: 0 }
  let now = 0
  let gate: Promise<void> = Promise.resolve()
  const $ = {
    ...base,
    fs: {
      ...base.fs,
      rename: async (from: string, to: string) => {
        onRename?.(to)

        return base.fs.rename(from, to)
      },
    },
    env: {
      get: async (name: string) => ({ PATH: '/usr/bin', ...env })[name],
    },
    plugin: { name: 'factory', root: '/plugin' },
    process: {
      run: async () => {
        looks.count++
        looks.most = Math.max(looks.most, ++looks.now)
        await gate
        looks.now--

        return {
          exitCode: 0,
          stdout: JSON.stringify(pictureOf([{ s: 'x' }])),
          stderr: '',
          isStdoutTruncated: false,
          isStderrTruncated: false,
        }
      },
    },
    clock: {
      now: async () => now,
      after: (ms: number, run: () => void) => {
        timers.push({ at: now + ms, run })
      },
    },
    ui: { log: () => undefined },
  } as unknown as EngineInterface
  const kept = {
    canvas: { plugin: 'factory', key: 'canvas' },
    pressed: { plugin: 'factory', key: 'pressed' },
    view: { plugin: 'factory', key: 'view' },
    edits: { plugin: 'factory', key: 'edits' },
  } as const
  const canvas = async () => (await $.state.get(kept.canvas)).value
  const pressed = async () => (await $.state.get(kept.pressed)).value
  const view = async () => (await $.state.get(kept.view)).value
  const edits = async () => (await $.state.get(kept.edits)).value
  const lineNow = async () => {
    const kept = await readLine($, place)

    return kept.kind === 'line' ? kept.line : undefined
  }
  const until = async (is: () => boolean | Promise<boolean>) => {
    for (let tries = 0; tries < 2000; tries++) {
      if (await is()) return
      await aWhile(1)
    }
    throw new Error('it did not come to be')
  }

  return {
    $,
    files: files as Record<string, string>,
    looks,
    canvas,
    pressed,
    view,
    edits,
    lineNow,
    until,
    /** Lets time go by. */
    advance: async (ms: number) => {
      now += ms
      for (const due of timers.filter(each => each.at <= now)) {
        timers.splice(timers.indexOf(due), 1)
        due.run()
      }
      await aWhile(5)
    },
    isDone: () =>
      until(async () => (await canvas())?.is !== 'checking'),
    /** Has every look at a screen wait until the answer is called. */
    shut: () => {
      let open = () => {}
      gate = new Promise(resolve => {
        open = () => resolve()
      })

      return () => open()
    },
    seen: async () => {
      const { station, systemVersion } = (await lineNow())!

      return { station, systemVersion }
    },
    /** The edit of the nth such tag of a file, with what is asked of it. */
    of: (file: string, tag: string, nth = 0) => {
      const [folder, name] = file
        .slice(`${DESIGN}/`.length, -'.html'.length)
        .split('/') as ['screens', string]
      const found = elementsIn(files[file] as string).filter(
        each => each.tag === tag,
      )[nth]!

      return { folder, name, tag, at: found.at }
    },
  }
}

type Table = Awaited<ReturnType<typeof studio>>

const inked = (
  table: Table,
  file = at('home'),
  tag = 'button',
  isAlike = true,
): StudioEdit => ({
  do: 'style',
  ...table.of(file, tag),
  style: { ink: '--color-accent' },
  isAlike,
})

const INK = 'style="color: var(--color-accent)"'
const countOf = (text: string, what: string) => text.split(what).length - 1

describe('a change on the canvas', () => {
  test('goes to every part like it, at once, and is checked by itself', async () => {
    const table = await studio()
    const { $, files } = table

    expect(await likeCount($, '/work', 'screens', 'home', table.of(at('home'), 'button').at, 'button'))
      .toEqual({ parts: 4, screens: 2 })
    expect(await editDesign($, place, first, inked(table))).toEqual({
      is: 'done',
      text: 'Colour of 4 parts on 2 screens.',
    })
    expect(countOf(files[at('home')]!, INK)).toBe(2)
    expect(countOf(files[at('split')]!, INK)).toBe(2)
    expect(countOf(files[VARIANT]!, INK)).toBe(0)
    expect((await table.lineNow())?.status.design).toBe('working')
    expect(await table.canvas()).toMatchObject({ is: 'checking' })
    expect((await triedOf($, '/work'))?.print).toBe(
      await fingerprint($, '/work', 'design'),
    )
    expect(Object.keys(files).some(name => name.endsWith('.new'))).toBe(false)

    await table.advance(899)
    expect(table.looks.count).toBe(0)
    await table.advance(1)
    await table.isDone()
    expect(await table.canvas()).toEqual({
      is: 'checked',
      text: 'Colour of 4 parts on 2 screens. The design is checked and waits for your approval.',
    })
    expect(await table.lineNow()).toMatchObject({
      status: { design: 'ready' },
      systemVersion: 2,
      readyPrint: await fingerprint($, '/work', 'design'),
    })
    expect(await triedOf($, '/work')).toBeUndefined()
  })

  test('goes to one alone where that is asked, and to a variant alone', async () => {
    const table = await studio()
    const { $, files } = table

    expect(
      await editDesign($, place, first, inked(table, at('home'), 'button', false)),
    ).toMatchObject({ text: 'Colour of Split it on home.' })
    expect(countOf(files[at('home')]!, INK)).toBe(1)

    await table.advance(900)
    await table.isDone()
    const line = await table.lineNow()
    expect(
      await editDesign($, place, await table.seen(), inked(table, VARIANT)),
    ).toMatchObject({ is: 'done' })
    expect(countOf(files[VARIANT]!, INK)).toBe(1)
    expect(countOf(files[at('split')]!, INK)).toBe(0)
    // No part of the design until it is chosen.
    expect(await table.lineNow()).toEqual(line)
    expect((await undo($, place, await table.seen())).text).toBe(
      'Undone: Split it: colour.',
    )
    expect(files[VARIANT]).toBe(PAGES[VARIANT]!)
  })

  test('of words goes to those that say the same', async () => {
    const table = await studio()
    const { $, files } = table
    const edit: StudioEdit = {
      do: 'words',
      ...table.of(at('home'), 'button'),
      from: 'Split it',
      to: 'Share & split',
      isAlike: true,
    }

    expect((await editDesign($, place, first, edit)).text).toBe(
      'Split it now says Share & split, in 2 parts on 2 screens.',
    )
    expect(files[at('home')]).toContain('<button>Share &amp; split</button><button>Add')
    expect(files[at('split')]).toContain('<button>Share &amp; split</button>')
    // The words it had are not there any more.
    expect(
      (await editDesign($, place, first, { ...edit, to: 'Else' })).text,
    ).toBe('The screen changed meanwhile. Pick it again.')
    expect(
      (await editDesign($, place, first, { ...edit, from: 'Share & split', to: ' ' })).is,
    ).toBe('failed')
  })

  test('of words finds them however the file writes them', async () => {
    const table = await studio()
    table.files[at('home')] = page(['default', '<p>&frac12; cup &hearts;1</p><p>&half; cup</p>'])
    for (const [nth, from] of ['½ cup ♥1', '½ cup'].entries()) {
      expect((await editDesign(table.$, place, first, {
        do: 'words', ...table.of(at('home'), 'p', nth), from, to: 'One cup', isAlike: false,
      })).is).toBe('done')
    }
  })

  test('is refused where the part is not there, or the token is none for it', async () => {
    const table = await studio()
    const { $, files } = table
    const edit = inked(table) as StudioEdit & { do: 'style' }
    const why = async (more: Partial<typeof edit>) => {
      const { is, text } = await editDesign($, place, first, { ...edit, ...more })
      expect(is).toBe('failed')

      return text
    }

    expect(await why({ at: edit.at + 1 })).toBe('The screen changed meanwhile. Pick it again.')
    expect(await why({ tag: 'a' })).toContain('Pick it again')
    expect(await why({ name: '../../brief' })).toContain('Pick it again')
    expect(await why({ style: { fill: '--color-gone' } })).toBe('There is no --color-gone in the design.')
    expect(await why({ style: { ink: '--space-1' } })).toBe('--space-1 is not a colour.')
    expect(await why({ style: { padding: '--color-ink' } })).toBe('--color-ink is not a space.')
    expect(files[at('home')]).toBe(PAGES[at('home')]!)
    expect((await table.lineNow())?.status.design).toBe('ready')
  })

  test('that changes nothing leaves the design ready', async () => {
    const table = await studio()
    expect(
      await editDesign(table.$, place, first, {
        ...(inked(table) as StudioEdit & { do: 'style' }),
        style: { ink: null },
      }),
    ).toEqual({ is: 'done', text: 'It is like that already.' })
    expect((await table.lineNow())?.status.design).toBe('ready')
  })

  test('only offers sizes that are sizes', () => {
    const token = (name: string, value: string) => ({ name, group: name.split('-')[2]!, value })
    expect(
      tokensFor('size', [
        token('--text-m', '17px'),
        token('--text-title', 'var(--text-m)'),
        token('--text-lead', '1.5'),
        token('--text-weight', '700'),
        token('--text-tracking', '0.02em'),
        token('--space-1', '4px'),
      ]).map(({ name }) => name),
    ).toEqual(['--text-m', '--text-title'])
  })

  test('of a token is one of the values typed, and warns as they do', async () => {
    const table = await studio()
    const { $, files } = table
    const edit = { do: 'token', name: '--color-ink', from: '#111', to: '#eee' } as const

    expect(await editDesign($, place, first, { ...edit, to: 'bluish' })).toMatchObject({ is: 'failed' })
    const made = await editDesign($, place, first, edit)
    expect(made).toMatchObject({ is: 'done', isWarning: true })
    expect(made.text).toContain('Main text is #eee now. Text in it is hard to read')
    expect(files[TOKENS]).toContain('--color-ink: #eee;')
    expect(await table.edits()).toEqual([{ name: '--color-ink', from: '#111', to: '#eee' }])
    expect((await undo($, place, first)).is).toBe('done')
    expect(files[TOKENS]).toBe(GOOD[TOKENS] as string)
    expect((await editDesign($, place, first, { ...edit, from: '#222' })).is).toBe('failed')
  })
})

describe('changes in a row', () => {
  test('are all made, in turn, and checked once', async () => {
    const table = await studio()
    const { $, files } = table
    const made = await Promise.all([
      editDesign($, place, first, inked(table)),
      editDesign($, place, first, {
        do: 'token', name: '--space-1', from: '4px', to: '5px',
      }),
      editDesign($, place, first, {
        ...(inked(table, at('home'), 'h1') as StudioEdit & { do: 'style' }),
        style: { align: 'center' },
      }),
    ])

    expect(made.map(({ is }) => is)).toEqual(['done', 'done', 'done'])
    expect((await historyOf($))?.past.length).toBe(3)
    await table.advance(900)
    await table.isDone()
    // Four states of three screens, each at two widths.
    expect(table.looks.count).toBe(8)
    expect((await table.lineNow())?.systemVersion).toBe(2)

    // Drawn before the check was through, which changed no file.
    expect((await undo($, place, first)).text).toBe('Undone: The bill: alignment.')
    expect((await undo($, place, first)).is).toBe('done')
    expect((await undo($, place, first)).is).toBe('done')
    expect(files[at('home')]).toBe(PAGES[at('home')]!)
    expect((await undo($, place, first)).text).toBe('There is nothing to undo.')
    expect((await redo($, place, first)).text).toBe('Done again: Split it: colour.')
    expect(countOf(files[at('home')]!, INK)).toBe(2)
    expect((await redo($, place, first)).text).toBe('Done again: Space 1.')
    // A change of another kind ends what could be made again.
    await editDesign($, place, first, inked(table, at('home'), 'h1'))
    expect((await redo($, place, first)).text).toBe('There is nothing to redo.')
  })

  test('find their part where those before them moved it', async () => {
    const table = await studio()
    const { $, files } = table
    // Both asked of one drawing, of a part that stands after another like it.
    const edit = { ...inked(table), ...table.of(at('home'), 'button', 1) } as
      StudioEdit & { do: 'style' }
    const made = await Promise.all([
      editDesign($, place, first, edit),
      editDesign($, place, first, { ...edit, style: { weight: 700 }, isAlike: false }),
      editDesign($, place, first, { do: 'words', ...table.of(at('home'), 'button', 1), from: 'Add', to: 'More', isAlike: false }),
      undo($, place, first),
      editDesign($, place, first, { ...edit, style: { align: 'center' }, isAlike: false }),
    ])

    expect(made.map(({ is }) => is)).toEqual(['done', 'done', 'done', 'done', 'done'])
    expect(files[at('home')]).toContain(
      '<button style="color: var(--color-accent); font-weight: 700; text-align: center">Add</button>',
    )
    for (let left = 3; left > 0; left--) await undo($, place, first)
    expect(files[at('home')]).toBe(PAGES[at('home')]!)
  })

  test('of the picked part need no new drawing between them', async () => {
    const table = await studio()
    const { $, files } = table
    const old = table.of(at('home'), 'button', 1)
    const style = (change: PieceStyle): StudioEdit => ({
      do: 'style', ...old, style: change, isAlike: true,
    })

    await $.state.set(
      { plugin: 'factory', key: 'view' },
      { tab: 'screens', width: 390, state: 'default', pick: 'original', section: 0, piece: old.at },
    )
    for (const change of [{ ink: '--color-accent' }, { weight: 700 }, { align: 'center' }] as const) {
      expect((await editDesign($, place, first, style(change))).is).toBe('done')
    }
    expect(countOf(files[at('home')]!, 'font-weight: 700; text-align: center')).toBe(2)
    // Another part picked since is not taken for it.
    await $.state.set(
      { plugin: 'factory', key: 'view' },
      { ...(await table.view())!, piece: 1 },
    )
    expect((await editDesign($, place, first, style({ weight: 400 }))).is).toBe('failed')
  })

  test('one made while the check runs is made, and has a check of its own', async () => {
    const table = await studio()
    const { $ } = table
    const open = table.shut()

    await editDesign($, place, first, inked(table))
    await table.advance(900)
    await table.until(() => table.looks.now > 0)
    expect(await table.pressed()).toMatchObject({ working: {} })

    expect((await editDesign($, place, first, inked(table, at('home'), 'h1'))).is).toBe('done')
    const print = await fingerprint($, '/work', 'design')
    // Time for a second check comes, and the first is still at it.
    await table.advance(900)
    expect(table.looks.most).toBe(4)
    open()
    await table.until(async () => !(await table.pressed())?.working)
    // What it checked is not what is there.
    expect((await table.lineNow())?.status.design).toBe('working')
    expect((await table.pressed())?.answer).toBeUndefined()
    expect(await table.canvas()).toMatchObject({ is: 'checking' })
    expect(await act($, { do: 'approve' })).toContain('The design is not finished yet')

    await table.advance(900)
    await table.isDone()
    expect(await table.lineNow()).toMatchObject({
      status: { design: 'ready' },
      systemVersion: 2,
      readyPrint: print,
    })
    expect(table.looks.most).toBe(4)
  })

  test('can’t be approved before they are checked', async () => {
    const table = await studio()
    const { $ } = table

    await editDesign($, place, first, inked(table))
    expect(await act($, { do: 'approve' })).toContain('The design is not finished yet')
    await press($, 'design', { do: 'approve', seen: first })
    await table.until(async () => !(await table.pressed())?.working)
    expect((await table.lineNow())?.station).toBe('design')
    expect((await table.pressed())?.answer).toMatchObject({ is: 'refused' })
    await table.advance(900)
    await table.isDone()
    expect((await table.lineNow())?.status.design).toBe('ready')
  })

  test('that go back to what was unfit are checked again', async () => {
    const table = await studio()
    const { $, files } = table

    // Something of Claude's that no check lets through.
    files[at('history')] = '<p style="color: #123456">x</p>'
    await editDesign($, place, first, inked(table))
    await table.advance(900)
    await table.isDone()
    expect(await table.canvas()).toMatchObject({
      is: 'failed',
      text: expect.stringMatching(/^The design can’t be approved yet: \d things? to fix\.$/) as never,
    })
    await editDesign($, place, first, inked(table, at('home'), 'h1'))
    expect((await table.pressed())?.answer).toBeUndefined()
    await undo($, place, first)
    await table.advance(900)
    await table.isDone()
    expect(await table.canvas()).toMatchObject({ is: 'failed' })
    expect((await table.pressed())?.answer).toMatchObject({ is: 'unfit' })
  })
})

describe('what a change is refused for', () => {
  const same = async (table: Table) => {
    expect(table.files[at('home')]).toBe(PAGES[at('home')]!)
    expect(await historyOf(table.$)).toBeNull()
  }

  test('Claude at work on the design, or about to be', async () => {
    const table = await studio(atDesign())
    const seen = await table.seen()

    await table.$.state.set({ plugin: 'factory', key: 'turn' }, { count: 1, isRunning: true })
    expect((await editDesign(table.$, place, seen, inked(table))).text).toBe(
      'Claude is at work on the design. Try again once it is done.',
    )
    await same(table)

    const other = await studio()
    await noteAsked(other.$, 'design', {
      what: 'wish',
      typed: 'x',
      wish: { what: 'your change', doing: 'Claude is changing it', sent: 'x' },
    })
    expect((await editDesign(other.$, place, first, inked(other))).text).toContain('Claude is at work')
    await same(other)
  })

  test('another session on it, or one that Claude started', async () => {
    const table = await studio(atDesign())
    expect((await editDesign(table.$, place, await table.seen(), inked(table))).text).toContain(
      'Another session may be at work on the design.',
    )
    await same(table)

    const child = await studio(designReady(), { env: { CLAUDE_CODE_CHILD_SESSION: '1' } })
    expect((await editDesign(child.$, place, first, inked(child))).is).toBe('failed')
    await same(child)
  })

  test('another press at work, and a line that moved on', async () => {
    const table = await studio()
    const open = table.shut()

    void press(table.$, 'design', {
      do: 'token', seen: first, name: '--space-1', from: '4px', to: '6px',
    })
    await table.until(() => table.looks.now > 0)
    expect((await editDesign(table.$, place, first, inked(table))).text).toBe(
      'The factory is still at what you pressed last. Try again in a moment.',
    )
    open()
    await table.until(async () => !(await table.pressed())?.working)
    expect((await editDesign(table.$, place, first, inked(table))).text).toContain('The line moved meanwhile')
    await same(table)
  })

  test('a design that is approved', async () => {
    const table = await studio(atBuild())

    for (const seen of [first, await table.seen()]) {
      expect((await editDesign(table.$, place, seen, inked(table))).is).toBe(
        'failed',
      )
    }
    await same(table)
    expect((await table.lineNow())?.station).toBe('build')
  })

  test('a link out of the design', async () => {
    const table = await studio(designReady(), { links: { [at('split')]: '/else/split.html' } })
    table.files['/else/split.html'] = table.files[at('split')]!
    expect((await editDesign(table.$, place, first, inked(table))).text).toContain('A link leads out')
    await same(table)
    expect((await table.lineNow())?.status.design).toBe('ready')
  })

  test('a file that would not be written as it was', async () => {
    const table = await studio()
    const html = (table.files[at('split')] = `${PAGES[at('split')]}\ufffd`)
    expect((await editDesign(table.$, place, first, inked(table))).text).toContain('can’t be read')
    expect(table.files[at('split')]).toBe(html)
    await same(table)
    expect((await table.lineNow())?.status.design).toBe('ready')
  })

  test('a write that fails midway, with every file as it was', async () => {
    let isFull = true
    const table = await studio(designReady(), {
      onRename: to => {
        if (isFull && to === at('split')) throw new Error('the disk is full')
      },
    })

    expect(await editDesign(table.$, place, first, inked(table))).toEqual({
      is: 'failed',
      text: 'The design is as it was: the files could not be written. Try again.',
    })
    expect(table.files[at('split')]).toBe(PAGES[at('split')]!)
    expect(Object.keys(table.files).some(name => name.endsWith('.new'))).toBe(false)
    expect(await table.lineNow()).toMatchObject({ status: { design: 'ready' }, systemVersion: 1 })
    expect(await triedOf(table.$, '/work')).toBeUndefined()
    await same(table)
    isFull = false
    expect((await editDesign(table.$, place, first, inked(table))).is).toBe('done')
  })
})

describe('undo', () => {
  test('is over once Claude changed the design', async () => {
    const table = await studio()
    const { $, files } = table

    await editDesign($, place, first, inked(table))
    await table.advance(900)
    await table.isDone()
    files[at('history')] = files[at('history')]!.replace('>x<', '>Claude<')
    const now = { ...files }

    expect(await undo($, place, await table.seen())).toEqual({
      is: 'failed',
      text: 'Claude changed the design since, so there is nothing of yours to undo.',
    })
    expect(files).toEqual(now)
    expect(await historyOf($)).toBeNull()
  })

  test('keeps the picked part picked, both ways', async () => {
    const table = await studio()
    const { $ } = table
    const add = () => table.of(at('home'), 'button', 1).at
    const before = add()

    await $.state.set(
      { plugin: 'factory', key: 'view' },
      { tab: 'screens', width: 390, state: 'default', pick: 'original', section: 0, piece: before },
    )
    await editDesign($, place, first, inked(table))
    expect((await table.view())?.piece).toBe(add())
    expect(add()).toBe(before + INK.length + 1)
    await undo($, place, first)
    expect((await table.view())?.piece).toBe(before)
  })

  test('holds no more than there is room for', async () => {
    const table = await studio()
    const { $ } = table

    for (let step = 0; step < 103; step++) {
      await editDesign($, place, first, {
        do: 'token', name: '--space-1', from: `${step + 4}px`, to: `${step + 5}px`,
      })
    }
    expect((await historyOf($))?.past.length).toBe(100)
  })
})

describe('a value of the person\'s own', () => {
  const HAND = '/* by hand */'
  const css = (table: Table, nth = 0, file = at('home')) =>
    /style="([^"]*)"/.exec(
      table.files[file]!.slice(table.of(file, 'button', nth).at).split('>')[0]!,
    )?.[1] ?? ''
  const style = (table: Table, its: PieceStyle, isAlike = true) =>
    editDesign(table.$, place, first, {
      ...(inked(table, at('home'), 'button', isAlike) as StudioEdit & { do: 'style' }),
      style: its,
    })

  test('goes to all alike or to one, is checked, undone and done again', async () => {
    const table = await studio()
    const { $, files } = table

    expect(await style(table, { padding: { left: '14', right: '14px' }, radius: '50%' })).toEqual({
      is: 'done',
      text: 'Space inside (left and right) and corners of 4 parts on 2 screens.',
    })
    const set = `padding-right: 14px ${HAND}; padding-left: 14px ${HAND}; border-radius: 50% ${HAND}`
    expect(css(table)).toBe(set)
    expect(countOf(files[at('split')]!, set)).toBe(2)
    await table.advance(900)
    await table.isDone()
    // Its own value is no fault of the design.
    expect(await table.canvas()).toMatchObject({ is: 'checked' })
    expect((await table.lineNow())?.status.design).toBe('ready')

    const made = { ...files }
    expect((await undo($, place, await table.seen())).text).toBe(
      'Undone: Split it: space inside (left and right) and corners.',
    )
    expect(files[at('home')]).toBe(PAGES[at('home')]!)
    await redo($, place, await table.seen())
    expect(files[at('home')]).toBe(made[at('home')]!)

    await style(table, { radius: { topLeft: '3' } }, false)
    expect(css(table)).toBe(`${set}; border-top-left-radius: 3px ${HAND}`)
    expect(css(table, 1)).toBe(set)
    expect(await style(table, { padding: { left: null } }, false)).toMatchObject({
      text: 'Space inside (left) of Split it on home, as it was.',
    })
    await style(table, { padding: null, radius: null })
    expect(files[at('home')]).toBe(PAGES[at('home')]!)
  })

  test('is any of the settings, and a token where one has it', async () => {
    const table = await studio()
    const all: [PieceStyle, string][] = [
      [{ size: '1.5rem' }, `font-size: 1.5rem ${HAND}`],
      [{ weight: '350' }, 'font-weight: 350'],
      [{ leading: '1.4' }, `line-height: 1.4 ${HAND}`],
      [{ margin: '-6' }, `margin: -6px ${HAND}`],
      [{ margin: { bottom: '8' } }, 'margin-bottom: var(--space-2)'],
      [{ padding: '16' }, 'padding: var(--space-3)'],
      [{ gap: '5' }, `gap: 5px ${HAND}`],
      [{ radius: { bottomLeft: '7' } }, `border-bottom-left-radius: 7px ${HAND}`],
      [{ fill: 'TEAL' }, `background: #008080 ${HAND}`],
      [{ ink: '#a00' }, 'color: var(--color-accent)'],
    ]

    for (const [its, text] of all) {
      expect((await style(table, its)).is).toBe('done')
      expect(css(table)).toBe(text)
      await undo(table.$, place, first)
      expect(table.files[at('home')]).toBe(PAGES[at('home')]!)
    }
  })

  test('refused, changes nothing', async () => {
    const table = await studio()

    for (const its of [
      { size: 'x' }, { size: '0' }, { padding: '-1' }, { padding: { left: '1px;color:red' } },
      { weight: 50 }, { weight: '1000' }, { gap: '50%' }, { fill: 'url(x)' }, { radius: { topLeft: '200%' } },
    ] as PieceStyle[]) {
      expect((await style(table, its)).is, JSON.stringify(its)).toBe('failed')
    }
    expect(table.files[at('home')]).toBe(PAGES[at('home')]!)
    expect((await table.lineNow())?.status.design).toBe('ready')
  })

  test('for a token keeps its unit', async () => {
    const table = await studio()
    const { $, files } = table
    files[TOKENS] = files[TOKENS]!.replace('--space-3: 16px', '--space-3: 1rem; --text-big: clamp(1rem, 4vw, 2rem)')
    const token = (name: string, from: string, to: string) =>
      editDesign($, place, first, { do: 'token', name, from, to })

    expect(await token('--space-3', '1rem', '15')).toEqual({ is: 'done', text: 'Space 3 is 15px now.' })
    expect(files[TOKENS]).toContain('--space-3: 0.9375rem;')
    expect((await token('--space-3', '0.9375rem', '15px')).text).toBe('It is like that already.')
    expect((await token('--space-1', '4px', '-2')).text).toBe('A space can’t be less than 0.')
    expect((await token('--space-1', '4px', 'wide')).is).toBe('failed')
    expect((await token('--text-big', 'clamp(1rem, 4vw, 2rem)', 'clamp(1rem, 5vw, 2rem)')).is).toBe('done')
    expect(files[TOKENS]).toContain('--text-big: clamp(1rem, 5vw, 2rem)')
  })

  /** What the panel holds of the first button of home, as it was drawn. */
  const panel = (table: Table, more: Partial<Piece> = {}, view = {}): Studio =>
    ({
      home: '/work',
      seen: first,
      screen: 'home',
      view: { ...view },
      like: { parts: 4, screens: 2 },
      piece: {
        ...table.of(at('home'), 'button'),
        size: 16, weight: 400, padding: [4, 6, 4, 6], radius: 0, corners: [0, 0, 0, 0],
        margin: [0, 0, 0, 0],
        ...more,
      },
      mayEdit: true,
      isUnsure: false,
      byHand: css(table),
      notNow: 'Not now.',
      system: { tokens: parseTokens(table.files[TOKENS]!).tokens },
    }) as unknown as Studio
  const FILE = '/work/design/screens/home.html'

  test('goes up by presses in a row: none is lost, all are one step', async () => {
    const table = await studio()
    const { $, files } = table
    const studioNow = panel(table)
    const presses = [1, 1, 1, -1, 1].map(by => stepPiece($, studioNow, 'size', by))

    // Seen before any file is written.
    for (let tries = 0; tries < 50; tries++) await aWhile(0)
    const came = await Promise.all(presses)
    expect(came.map(({ is }) => is)).toEqual(Array(5).fill('done'))
    expect(css(table)).toBe(`font-size: 19px ${HAND}`)
    expect(aimedOf(FILE, studioNow.piece!.at, 0)).toEqual({ size: 19 })
    // From the same drawing still, a little later.
    await table.advance(500)
    await stepPiece($, studioNow, 'size', 1)
    expect(css(table)).toBe(`font-size: 20px ${HAND}`)
    expect((await historyOf($))?.past).toHaveLength(1)

    expect((await undo($, place, await table.seen())).is).toBe('done')
    expect(files[at('home')]).toBe(PAGES[at('home')]!)
    expect(files[at('split')]).toBe(PAGES[at('split')]!)
    // It counts on from what is there again.
    expect(aimedOf(FILE, studioNow.piece!.at, 500)).toEqual({})
    await redo($, place, await table.seen())
    expect(css(table)).toBe(`font-size: 20px ${HAND}`)
    await stepPiece($, panel(table, { size: 20 }), 'size', 1)
    expect((await historyOf($))?.past).toHaveLength(2)
  })

  test('is another step after a while, for another setting or for other parts', async () => {
    const table = await studio()
    const { $ } = table

    await stepPiece($, panel(table), 'weight', 1)
    expect(css(table)).toBe('font-weight: 500')
    await stepPiece($, panel(table, { weight: 500 }), 'gap', 1).then(({ is }) => expect(is).toBe('failed'))
    await stepPiece($, panel(table, { weight: 500 }), 'padding', 1, ['left', 'right'])
    expect(css(table)).toContain(`padding-right: 7px ${HAND}; padding-left: 7px ${HAND}`)
    await stepPiece($, panel(table), 'padding', 1)
    expect(css(table)).toContain('padding-top: 5px')
    // All of them at eight are the token for that.
    expect(css(table)).toContain('padding-right: var(--space-2)')
    expect((await historyOf($))?.past).toHaveLength(3)
    await stepPiece($, panel(table, {}, { isOne: true }), 'padding', 1)
    expect((await historyOf($))?.past).toHaveLength(4)
    await table.advance(1000)
    await table.isDone()
    await stepPiece($, { ...panel(table, { padding: [6, 9, 6, 9] }, { isOne: true }), seen: await table.seen() }, 'padding', 1)
    expect((await historyOf($))?.past).toHaveLength(5)
  })

  test('there and back leaves nothing to undo, and stops at its least', async () => {
    const table = await studio()
    const { $ } = table

    await stepPiece($, panel(table, { radius: 1, corners: [1, 1, 1, 1] }), 'radius', -5)
    expect(css(table)).toBe(`border-radius: 0 ${HAND}`)
    expect((await stepPiece($, panel(table), 'radius', -1)).is).toBe('done')
    await stepPiece($, panel(table), 'margin', -2, ['top'])
    expect(css(table)).toContain(`margin-top: -2px ${HAND}`)
    await style(table, { margin: null, radius: null })

    const before = (await historyOf($))!.past.length
    await table.advance(1000)
    await table.isDone()
    const seen = await table.seen()
    await stepValue($, { ...panel(table), seen }, { name: '--space-1', group: 'space', value: '4px' }, 1)
    await stepValue($, { ...panel(table), seen }, { name: '--space-1', group: 'space', value: '4px' }, -1)
    expect((await historyOf($))!.past.length).toBe(before)
  })

  test('typed ends the presses before it', async () => {
    const table = await studio()
    const { $ } = table
    const drawn = panel(table)
    const came = await Promise.all([
      stepPiece($, drawn, 'size', 1),
      setPiece($, drawn, { size: '30' }),
    ])

    expect(came.map(({ is }) => is)).toEqual(['done', 'done'])
    expect(css(table)).toBe(`font-size: 30px ${HAND}`)
    await stepPiece($, panel(table, { size: 30 }), 'size', 1)
    expect(css(table)).toBe(`font-size: 31px ${HAND}`)
    expect((await putBack($, panel(table))).is).toBe('done')
    expect(css(table)).toBe('')
    expect(await putBack($, panel(table))).toEqual({ is: 'failed', text: NOTHING_BY_HAND })
  })

  test('a press after a typed one counts from what was typed', async () => {
    const table = await studio()
    const { $ } = table
    const drawn = panel(table)
    const typed = setPiece($, drawn, { size: '30' })
    // Before the first is written, and drawn from what was before it.
    const pressed = stepPiece($, drawn, 'size', 1)

    expect((await Promise.all([typed, pressed])).map(({ is }) => is)).toEqual(['done', 'done'])
    expect(css(table)).toBe(`font-size: 31px ${HAND}`)
  })

  test('put back is what the design had, not nothing', async () => {
    const table = await studio()
    const { $, files } = table
    const own = files[at('home')]!.replace('<button>', '<button style="font-size: 18px; color: red">')
    files[at('home')] = own
    await setPiece($, { ...panel(table), seen: await table.seen() }, { size: '30' })
    expect(css(table)).toContain('font-size: 30px')
    await putBack($, { ...panel(table), seen: await table.seen() })
    expect(files[at('home')]).toBe(own)
  })

  test('of the app goes by steps as well, each told the one before', async () => {
    const table = await studio()
    const { $, files } = table
    files[TOKENS] = files[TOKENS]!.replace('--space-3: 16px', '--space-3: 1rem')
    const drawn = panel(table)
    const token = drawn.system.tokens.find(({ name }) => name === '--space-3')!
    const came = await Promise.all([1, 1, 1].map(by => stepValue($, drawn, token, by)))

    expect(came.map(({ is }) => is)).toEqual(['done', 'done', 'done'])
    expect(files[TOKENS]).toContain('--space-3: 1.1875rem;')
    expect(aimedToken('/work/design/tokens.css', '--space-3', 0)).toBe('1.1875rem')
    await stepValue($, drawn, token, 1)
    expect(files[TOKENS]).toContain('--space-3: 1.25rem;')
    expect((await historyOf($))?.past).toHaveLength(1)
    await undo($, place, first)
    expect(files[TOKENS]).toContain('--space-3: 1rem;')
    expect((await setValue($, panel(table), token, '20')).is).toBe('done')
    expect(files[TOKENS]).toContain('--space-3: 1.25rem;')
  })

  test('not taken, the next counts from what is there', async () => {
    const table = await studio()
    const { $ } = table
    const drawn = panel(table)

    await $.state.set({ plugin: 'factory', key: 'pressed' }, {
      working: { action: 'fix', station: 'design', by: 'x' },
    } as never)
    const came = await stepPiece($, drawn, 'size', 1)
    if (came.is === 'failed') expect(aimedOf(FILE, drawn.piece!.at, 0)).toEqual({})
    expect((await stepPiece($, { ...drawn, mayEdit: false }, 'size', 1)).text).toBe('Not now.')
  })
})
