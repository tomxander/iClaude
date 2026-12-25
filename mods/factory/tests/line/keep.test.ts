import type { EngineInterface } from 'claude-code'
import { describe, expect, test } from 'claude-code/testing'

import {
  dropApprovals,
  endLine,
  fingerprint,
  lineFrom,
  readLine,
  recordApproval,
  writeLine,
} from '../../hooks/line/keep'
import type { Damage, Kept } from '../../hooks/line/keep'
import { approveStation, readyStation, startLine } from '../../hooks/line/moves'
import type { Moved } from '../../hooks/line/moves'
import type { Line } from '../../types'
import { engineOver, filesIn } from '../fixtures/files'
import type { Files } from '../fixtures/files'
import { projectAt } from '../fixtures/lines'

const ROOT = '/work'
const PLACE = { root: ROOT, home: ROOT, isWorktree: false }
const LINE = '/work/.factory/line.json'
const BRIEF = '/work/.factory/brief.md'
const TOKENS = '/work/.factory/design/tokens.css'
const HOME = '/work/.factory/design/screens/home.html'
const KEY = 'approvals:/work'

const damaged = (what: Damage) => ({ kind: 'damaged', what })

const now = async ($: EngineInterface) => (await readLine($, PLACE)).version

const lineOf = (moved: Moved): Line => {
  if ('refused' in moved) throw new Error(moved.refused)
  return moved.line
}

const through = (line: Line) => lineOf(approveStation(lineOf(readyStation(line))))
const atBrief = () => lineOf(startLine('A recipe app'))
const atDesign = () => through(atBrief())
const atBuild = () => through(atDesign())

const keptLine = (kept: Kept): Line => {
  if (kept.kind !== 'line') throw new Error(`read as ${kept.kind}`)
  return kept.line
}

const project = () => ({
  [BRIEF]: '# Brief\n',
  [TOKENS]: ':root { --ink: #000; }\n',
  [HOME]: '<main></main>\n',
})

/** A line at Build whose brief and design the person approved. */
async function approvedProject() {
  const files: Files = project()
  const store = new Map<string, unknown>()
  const $ = engineOver(files, store)

  await writeLine($, ROOT, atBuild(), await now($))
  await recordApproval($, ROOT, 'brief')
  await recordApproval($, ROOT, 'design')

  return { files, store, $ }
}

describe('keeping the line', () => {
  test('a project with no line.json has no line', async () => {
    expect(await readLine(engineOver(project()), PLACE)).toMatchObject({ kind: 'none' })
  })

  test('a half-written line.json is damaged', async () => {
    const store = new Map<string, unknown>()
    const $ = engineOver({ [LINE]: '{"version":1,' }, store)

    expect(await readLine($, PLACE)).toMatchObject(damaged('record'))
    expect(store.get('line:/work')).toBe('{"version":1,')
  })

  test('a line.json that cannot be read is damaged, not absent', async () => {
    const $ = engineOver({ [LINE]: JSON.stringify(atBrief()) })
    $.fs.read = async () => {
      throw new Error('read failed: EACCES')
    }

    expect(await readLine($, PLACE)).toMatchObject(damaged('file'))
  })

  test('a line that cannot even be looked for is damaged, not absent', async () => {
    const $ = engineOver({})
    $.fs.stat = async () => {
      throw new Error('stat refused')
    }

    expect(await readLine($, PLACE)).toMatchObject(damaged('file'))
  })

  test('a store that cannot be read leaves the line damaged', async () => {
    const { $ } = await approvedProject()
    $.store.get = async () => {
      throw new Error('store is locked')
    }

    expect(await readLine($, PLACE)).toMatchObject(damaged('store'))
  })

  test('an approved file that cannot be read leaves the line damaged', async () => {
    const { $ } = await approvedProject()
    const read = $.fs.read as (...args: unknown[]) => Promise<unknown>
    $.fs.read = (async (path: string, options?: unknown) => {
      if (path === TOKENS) throw new Error('read failed: EACCES')
      return read(path, options)
    }) as typeof $.fs.read

    expect(await readLine($, PLACE)).toMatchObject(damaged('approved'))
  })

  test('a written line reads back the same', async () => {
    const $ = engineOver({})
    await writeLine($, ROOT, atBrief(), await now($))

    expect(await readLine($, PLACE)).toMatchObject({ kind: 'line', line: atBrief() })
  })

  test('approved work that has not changed stays approved', async () => {
    const { $ } = await approvedProject()

    expect(keptLine(await readLine($, PLACE))).toEqual(atBuild())
  })

  test('a brief claimed approved with no record waits at Brief', async () => {
    const $ = engineOver(project())
    await writeLine($, ROOT, atDesign(), await now($))

    const line = keptLine(await readLine($, PLACE))

    expect(line.station).toBe('brief')
    expect(line.status).toEqual({
      brief: 'ready',
      design: 'waiting',
      build: 'waiting',
      review: 'waiting',
      ship: 'waiting',
    })
  })

  test('a design edited after approval waits for the person again', async () => {
    const { files, $ } = await approvedProject()
    const written = files[LINE]
    files[TOKENS] = ':root { --ink: #111; }\n'

    const line = keptLine(await readLine($, PLACE))

    expect(line.station).toBe('design')
    expect(line.status.brief).toBe('approved')
    expect(line.status.design).toBe('ready')
    expect(line.status.build).toBe('waiting')
    expect(files[LINE]).toBe(written)
  })

  test('a design file added or removed after approval does the same', async () => {
    const added = await approvedProject()
    added.files['/work/.factory/design/screens/new.html'] = ''

    expect(keptLine(await readLine(added.$, PLACE)).station).toBe('design')

    const removed = await approvedProject()
    delete removed.files[HOME]

    expect(keptLine(await readLine(removed.$, PLACE)).station).toBe('design')
  })

  test('a broken brief approval wins over a broken design one', async () => {
    const { files, $ } = await approvedProject()
    files[BRIEF] = '# Another brief\n'
    files[TOKENS] = ''

    expect(keptLine(await readLine($, PLACE)).station).toBe('brief')
  })

  test('approvals belong to the project they were given in', async () => {
    const { files, store } = await approvedProject()
    const moved = Object.fromEntries(
      Object.entries(files).map(([path, text]) => [`/other${path}`, text]),
    )

    const kept = await readLine(engineOver(moved, store), {
      ...PLACE,
      root: '/other/work',
      home: '/other/work',
    })

    // A copy of the folder has the file and no record: a clone's start.
    expect(keptLine(kept).station).toBe('brief')
  })

  test('a line that arrives as a file is kept from the first look', async () => {
    const text = JSON.stringify(atBrief())
    const files: Files = { [LINE]: text }
    const store = new Map<string, unknown>()
    const $ = engineOver(files, store)

    expect((await readLine($, PLACE)).kind).toBe('line')
    expect(store.get('line:/work')).toBe(text)
    delete files[LINE]
    expect(await readLine($, PLACE)).toMatchObject({
      kind: 'line',
      line: atBrief(),
    })
  })

  test('a line written while a file is adopted wins', async () => {
    const store = new Map<string, unknown>()
    const $ = engineOver({ [LINE]: JSON.stringify(atBrief()) }, store)
    const read = $.fs.read as (path: string) => Promise<string>
    $.fs.read = (async (path: string) => {
      const text = await read(path)
      store.set('line:/work', JSON.stringify({ ...atBrief(), name: 'other' }))
      return text
    }) as typeof $.fs.read

    expect(keptLine(await readLine($, PLACE)).name).toBe('other')
  })

  test('a write over a line that moved since is refused', async () => {
    const store = new Map<string, unknown>()
    const files: Files = {}
    const $ = engineOver(files, store)
    const { version } = await readLine($, PLACE)

    expect(await writeLine($, ROOT, atBrief(), version)).toBe(true)
    const copy = files[LINE]
    expect(await writeLine($, ROOT, atDesign(), version)).toBe(false)
    expect(files[LINE]).toBe(copy)
    expect(await writeLine($, ROOT, atDesign(), await now($))).toBe(true)
  })

  const FULL =
    '$.store.set: the store would be 5242895 characters, over the 4194304 limit'

  test('a full store gives up baselines, the project’s own last', async () => {
    const own = 'baseline:/work\n/work'
    const other = 'baseline:/other\n/other'
    const run = async (isFull: (store: Map<string, unknown>) => boolean) => {
      const store = new Map<string, unknown>([[own, {}], [other, {}]])
      const $ = engineOver(project(), store)
      const set = $.store.set as (...args: unknown[]) => Promise<unknown>
      $.store.set = (async (...args: unknown[]) => {
        if (isFull(store)) throw new Error(FULL)
        return set(...args)
      }) as typeof $.store.set
      await writeLine($, ROOT, atBrief(), 0)
      await recordApproval($, ROOT, 'brief')
      return [...store.keys()].sort()
    }

    expect(await run(store => store.has(other))).toEqual([KEY, own, 'line:/work'])
    expect(await run(store => store.has(own))).toEqual([KEY, 'line:/work'])
    await expect(run(() => true)).rejects.toThrow(/over the/)
  })

  test('a write refused for another reason gives up no baseline', async () => {
    const other = 'baseline:/other\n/other'
    const run = async (reason: string, times: number) => {
      const store = new Map<string, unknown>([[other, {}]])
      const $ = engineOver(project(), store)
      const set = $.store.set as (...args: unknown[]) => Promise<unknown>
      let left = times
      $.store.set = (async (...args: unknown[]) => {
        if (left-- > 0) throw new Error(reason)
        return set(...args)
      }) as typeof $.store.set
      const isWritten = await writeLine($, ROOT, atBrief(), 0).catch(String)

      return { isWritten, isKept: store.has(other) }
    }

    expect(await run('locked', 1)).toEqual({ isWritten: true, isKept: true })
    expect(await run('locked', 9)).toEqual({
      isWritten: 'Error: locked',
      isKept: true,
    })
    const large =
      '$.store.set: the value is 5242882 characters, over the 4194304 limit'
    expect((await run(large, 9)).isKept).toBe(true)
  })

  test('the record is the line, whatever is done to its copy', async () => {
    const { files, $ } = await approvedProject()

    for (const text of ['{"version":1,', JSON.stringify(atBrief()), undefined]) {
      if (text === undefined) delete files[LINE]
      else files[LINE] = text

      expect(keptLine(await readLine($, PLACE))).toEqual(atBuild())
    }
  })

  test('.factory as a plain file is no line, and unlocks none', async () => {
    const files: Files = { '/work/.factory': 'x' }
    const $ = engineOver(files)
    expect(await readLine($, PLACE)).toMatchObject({ kind: 'none' })

    // The copy cannot be written, and the line stands without it.
    await writeLine($, ROOT, atBrief(), await now($))
    expect(await readLine($, PLACE)).toMatchObject({ kind: 'line', line: atBrief() })
  })

  test('line.json as a folder is no line', async () => {
    const $ = engineOver({ [`${LINE}/a`]: '' })

    expect(await readLine($, PLACE)).toMatchObject({ kind: 'none' })
  })

  test('a record that is no line is damaged', async () => {
    const store = new Map<string, unknown>([['line:/work', '{']])

    expect(await readLine(engineOver({}, store), PLACE)).toMatchObject(
      damaged('record'),
    )
  })

  test('only the past-Design moves drop the baselines', async () => {
    const store = new Map<string, unknown>([
      ['baseline:/work\n/work', {}],
      ['baseline:/work\n/wt', {}],
      ['baseline:/work-two\n/work-two', {}],
    ])
    const $ = engineOver({}, store)

    await writeLine($, ROOT, atDesign(), await now($))
    expect(store.size).toBe(4)
    await writeLine($, ROOT, atBuild(), await now($))
    expect([...store.keys()].sort()).toEqual([
      'baseline:/work-two\n/work-two',
      'line:/work',
    ])
  })
})

describe('the shape of line.json', () => {
  const textOf = (change: Record<string, unknown>) =>
    JSON.stringify({ ...atBrief(), ...change })

  test('a new line, at system version 0, is accepted', () => {
    expect(lineFrom(textOf({}))).toEqual(atBrief())
  })

  test('the print of the approved brief is kept, and may be missing', () => {
    const briefPrint = 'a1'.repeat(32)

    expect(lineFrom(textOf({ briefPrint }))).toEqual({
      ...atBrief(),
      briefPrint,
    })
    // Only a claim to compare with, so a broken one is as good as none.
    for (const broken of [null, 7, '', 'abc', {}]) {
      expect(lineFrom(textOf({ briefPrint: broken }))).toEqual(atBrief())
    }
  })

  test('so is the print a station became ready with', () => {
    const readyPrint = 'b2'.repeat(32)

    expect(lineFrom(textOf({ readyPrint }))).toEqual({ ...atBrief(), readyPrint })
    for (const broken of [null, 7, '', 'abc', {}]) {
      expect(lineFrom(textOf({ readyPrint: broken }))).toEqual(atBrief())
    }
  })

  test('a wrong shape is refused', () => {
    const { ship: _ship, ...short } = atBrief().status
    const wrong = [
      'null',
      '[]',
      '"line"',
      textOf({ version: 2 }),
      textOf({ name: '' }),
      textOf({ idea: 3 }),
      textOf({ station: 'deploy' }),
      textOf({ station: 'toString' }),
      textOf({ status: null }),
      textOf({ status: short }),
      textOf({ status: { ...atBrief().status, ship: 'skipped' } }),
      textOf({ systemVersion: -1 }),
      textOf({ systemVersion: 1.5 }),
      textOf({ systemVersion: '1' }),
    ]

    for (const text of wrong) expect(lineFrom(text)).toBeNull()
  })

  test('a line past a station that is not approved is refused', () => {
    const status = atBuild().status

    for (const station of ['brief', 'design']) {
      for (const claimed of ['waiting', 'working', 'ready', 'done']) {
        const text = textOf({
          station: 'build',
          status: { ...status, [station]: claimed },
        })

        expect(lineFrom(text)).toBeNull()
      }
    }
  })

  test('a station ahead of the line must still be waiting', () => {
    for (const later of ['design', 'build', 'ship']) {
      for (const claimed of ['working', 'ready', 'approved', 'done']) {
        const status = { ...atBrief().status, [later]: claimed }

        expect(lineFrom(textOf({ status }))).toBeNull()
      }
    }
  })

  test('the current station is being worked, ready or done', () => {
    const at = (claimed: string) =>
      lineFrom(textOf({ status: { ...atBrief().status, brief: claimed } }))

    for (const claimed of ['working', 'ready', 'done']) {
      expect(at(claimed)).not.toBeNull()
    }
    for (const claimed of ['waiting', 'approved']) {
      expect(at(claimed)).toBeNull()
    }
  })

  test('a shipped line, its last station approved, is accepted', () => {
    const shipped = through(through(through(atBuild())))

    expect(shipped.status.ship).toBe('approved')
    expect(lineFrom(JSON.stringify(shipped))).toEqual(shipped)
  })

  test('every name startLine gives is accepted', () => {
    const ideas = [
      "Cook's To-Do, v2!",
      'Café menu',
      'İstanbul हिन्दी guide',
      `${'b'.repeat(39)} cooks`,
      '𝐀 𝐁',
      '?!',
    ]

    for (const idea of ideas) {
      const line = lineOf(startLine(idea))

      expect(lineFrom(JSON.stringify(line))).toEqual(line)
    }
  })

  test('a name that is not short kebab-case is refused', () => {
    const names = [
      'My App',
      'My-app',
      '../x',
      'a/b',
      '-a',
      'a-',
      'a--b',
      'a'.repeat(41),
    ]

    for (const name of names) expect(lineFrom(textOf({ name }))).toBeNull()
  })
})

describe('approvals', () => {
  test('a fingerprint of nothing does not throw or match real files', async () => {
    const empty = engineOver({})
    const full = engineOver(project())

    for (const station of ['brief', 'design'] as const) {
      const nothing = await fingerprint(empty, ROOT, station)

      expect(nothing).toMatch(/^[0-9a-f]{64}$/)
      expect(await fingerprint(full, ROOT, station)).not.toBe(nothing)
    }
  })

  test('a renamed design file changes the fingerprint', async () => {
    const one = engineOver({ '/work/.factory/design/a.md': 'x' })
    const two = engineOver({ '/work/.factory/design/b.md': 'x' })

    expect(await fingerprint(one, ROOT, 'design')).not.toBe(
      await fingerprint(two, ROOT, 'design'),
    )
  })

  test('what an editor or the system leaves is not the design', async () => {
    const { files, $ } = await approvedProject()

    for (const name of ['.DS_Store', 'flows.md~', '.flows.md.swp', 'a.swo']) {
      files[`/work/.factory/design/${name}`] = 'x'
      files[`/work/.factory/design/screens/${name}`] = 'x'
    }

    expect(keptLine(await readLine($, PLACE))).toEqual(atBuild())
  })

  test('dropping from Design keeps the brief; from Brief drops both', async () => {
    const { store, $ } = await approvedProject()

    await dropApprovals($, ROOT, 'design')

    expect(Object.keys(store.get(KEY) as object)).toEqual(['brief'])

    await recordApproval($, ROOT, 'design')
    await dropApprovals($, ROOT, 'brief')

    expect(store.has(KEY)).toBe(false)
  })

  test('a changed byte that is not UTF-8 changes the fingerprint', async () => {
    const PNG = '/work/.factory/design/logo.png'
    const files: Files = { [PNG]: new Uint8Array([0x89, 0x80]) }
    const $ = engineOver(files)
    const before = await fingerprint($, ROOT, 'design')

    files[PNG] = new Uint8Array([0x89, 0x81])

    expect(await fingerprint($, ROOT, 'design')).not.toBe(before)
  })

  // Encoding 4 MiB takes seconds, near the default limit on a slow machine.
  const SLOW = { timeoutMs: 30_000 }

  test('a file over one read is fingerprinted to its last byte', SLOW, async () => {
    const BIG = '/work/.factory/design/big.bin'
    const bytes = new Uint8Array(4 * 1024 * 1024 + 1)
    const files: Files = { [BIG]: bytes }
    const $ = engineOver(files)
    const before = await fingerprint($, ROOT, 'design')

    bytes[bytes.length - 1] = 1

    expect(await fingerprint($, ROOT, 'design')).not.toBe(before)
  })

  test('two files cannot pass for one holding both', async () => {
    const two = engineOver({
      '/work/.factory/design/a': 'x',
      '/work/.factory/design/b': 'y',
    })
    const one = engineOver({ '/work/.factory/design/a': 'x\0design/b\ny' })

    expect(await fingerprint(one, ROOT, 'design')).not.toBe(
      await fingerprint(two, ROOT, 'design'),
    )
  })

  test('dropping from Design with no brief record leaves no record', async () => {
    const store = new Map<string, unknown>()
    const $ = engineOver(project(), store)
    await recordApproval($, ROOT, 'design')

    await dropApprovals($, ROOT, 'design')

    expect(store.has(KEY)).toBe(false)
  })

  test('ending a line removes it and its approvals, not its files', async () => {
    const { files, store, $ } = await approvedProject()

    await endLine($, PLACE)

    expect(files[LINE]).toBeUndefined()
    expect(files[BRIEF]).toBe('# Brief\n')
    expect(files[TOKENS]).toBeDefined()
    expect(store.size).toBe(0)
    expect(await readLine($, PLACE)).toMatchObject({ kind: 'none' })

    await endLine($, PLACE)
  })

  test('ending works where line.json cannot be removed', async () => {
    for (const text of ['{"version":1,', JSON.stringify(atBrief())]) {
      const store = new Map<string, unknown>()
      const $ = engineOver({ [LINE]: text }, store)
      $.fs.remove = (async () => {
        throw new Error('remove failed: EACCES')
      }) as typeof $.fs.remove

      await endLine($, PLACE)
      expect(await readLine($, PLACE)).toMatchObject({ kind: 'none' })

      await writeLine($, ROOT, atBrief(), await now($))
      expect(await readLine($, PLACE)).toMatchObject({ kind: 'line', line: atBrief() })
    }
  })

  test('ending works where .factory is a file, and in a worktree', async () => {
    const wt = '/wt/.factory/line.json'
    const files: Files = { '/work/.factory': 'x', [wt]: '{' }
    const store = new Map<string, unknown>([['baseline:/work\n/wt', {}]])
    const $ = engineOver(files, store)
    const place = { root: '/wt', home: ROOT, isWorktree: true }

    await writeLine($, ROOT, atBrief(), await now($))
    await endLine($, place)

    expect(files[wt]).toBeUndefined()
    expect(store.size).toBe(0)
    // What a worktree alone has is not read as the main checkout's.
    files[wt] = JSON.stringify(atBrief())
    expect(await readLine($, place)).toMatchObject({ kind: 'none' })
  })
})

test('a guard that reads while the line is ended keeps nothing of it', async () => {
  const { files, store } = await projectAt(atBrief())
  const shared = new Map(Object.entries(store))
  const $ = engineOver(files, shared)
  const guard = engineOver(files, shared)
  const seen: string[] = []
  const watched = <T extends object>(on: T, name: keyof T) => {
    const work = on[name] as (...args: unknown[]) => Promise<unknown>
    on[name] = (async (...args: unknown[]) => {
      const answer = await work(...args)
      seen.push((await readLine(guard, PLACE)).kind)
      return answer
    }) as T[keyof T]
  }
  watched($.store, 'set')
  watched($.store, 'delete')
  watched($.fs, 'remove')

  await endLine($, PLACE)
  expect(seen.includes('none')).toBe(true)
  expect(files[LINE]).toBe(undefined)
  expect([...shared.keys()]).toEqual([])
})

test(
  'filesIn answers the calls a plugin makes on $.fs',
  {
    plugins: [
      {
        name: 'reader',
        register(on) {
          on('command.run', { command: 'probe' }, async $ => {
            await $.fs.write('/w/d/a', 'one')
            const seen = [
              await $.fs.read('/w/d/a'),
              await $.fs.read('/w/d/a', { as: 'bytes', offset: 1, length: 9 }),
              (await $.fs.list('/w')).map(entry => entry.kind),
              await $.fs.exists('/w/d'),
              (await $.fs.stat('/w/d/a')).kind,
              await $.fs.remove('/w/d/a').then(() => 'removed'),
              await $.fs.read('/w/d/a').catch((e: Error) => e.message),
            ]

            return { text: JSON.stringify(seen) }
          })
        },
      },
    ],
  },
  async ($, on) => {
    filesIn(on, {})

    const run = await $.command.run({ command: 'probe', args: '' } as never)
    const seen = JSON.parse((run as { text: string }).text) as unknown[]

    expect(seen.slice(0, 6)).toEqual([
      'one',
      { base64: btoa('ne') },
      ['dir'],
      true,
      'file',
      'removed',
    ])
    expect(String(seen[6])).toMatch(/ failed: ENOENT$/)
  },
)
