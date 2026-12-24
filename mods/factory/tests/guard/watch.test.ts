import { describe, expect, test } from 'claude-code/testing'

import {
  ensureBaselines,
  freshStrays,
  resetBaseline,
  snapshot,
  strayFiles,
  watchCommand,
  watchTurn,
} from '../../hooks/guard/watch'
import { readLine, writeLine } from '../../hooks/line/keep'
import { engineOver } from '../fixtures/files'
import type { Files } from '../fixtures/files'
import { atBrief, atBuild, atDesign, projectAt } from '../fixtures/lines'

const ROOT = '/work'
const PLACE = { root: ROOT, home: ROOT, isWorktree: false }

describe('watch', () => {
  test('a snapshot holds each file by size and time', async () => {
    const $ = engineOver({ '/work/a.ts': 'one', '/work/src/b.ts': '' }, new Map(), {
      mtimes: { '/work/src/b.ts': 7 },
    })

    expect(await snapshot($, ROOT)).toEqual({ 'a.ts': '3:0', 'src/b.ts': '0:7' })
  })

  test('a snapshot skips git and packages at any depth', async () => {
    const $ = engineOver({
      '/work/.git/HEAD': '',
      '/work/.factory/line.json': '',
      '/work/node_modules/x/i.js': '',
      '/work/web/node_modules/x/i.js': '',
      '/work/web/.factory/app.ts': 'only the project has a line',
    })

    expect(Object.keys((await snapshot($, ROOT))!)).toEqual([
      'web/.factory/app.ts',
    ])
  })

  test('build output is skipped only at the root or beside a package', async () => {
    const $ = engineOver({
      '/work/dist/i.js': '',
      '/work/web/package.json': '',
      '/work/web/.next/i.js': '',
      '/work/web/build/i.js': '',
      '/work/src/build/i.ts': 'code in a folder of that name',
      '/work/build.ts': '',
    })

    expect(Object.keys((await snapshot($, ROOT))!).sort()).toEqual([
      'build.ts',
      'src/build/i.ts',
      'web/package.json',
    ])
  })

  test("Claude Code's own settings and worktrees are left out", async () => {
    const $ = engineOver({
      '/work/.claude/settings.json': '',
      '/work/.claude/settings.local.json': '',
      '/work/.claude/worktrees/one/src/a.ts': '',
      '/work/.claude/agents/a.md': '',
    })

    expect(Object.keys((await snapshot($, ROOT))!)).toEqual(['.claude/agents/a.md'])
  })

  test('a link is held and not followed', async () => {
    const $ = engineOver({ '/work/a.ts': '', '/else/b.ts': '' }, new Map(), {
      links: { '/work/lib': '/else' },
    })

    expect(Object.keys((await snapshot($, ROOT))!).sort()).toEqual(['a.ts', 'lib'])
  })

  test('an empty or missing folder has no files', async () => {
    expect(await snapshot(engineOver({}), ROOT)).toEqual({})
  })

  test('a folder that cannot be listed is passed over', async () => {
    const $ = engineOver({ '/work/a.ts': '', '/work/locked/b.ts': '' })
    const list = $.fs.list
    $.fs.list = async path => {
      if (path === '/work/locked') throw new Error('list failed: EACCES')
      return list(path)
    }

    expect(await snapshot($, ROOT)).toEqual({ 'a.ts': '0:0' })
  })

  test('past 5,000 files there is no snapshot', async () => {
    const files: Files = {}
    for (let at = 0; at < 5000; at++) files[`/work/${at % 50}/${at}.ts`] = ''

    expect(Object.keys((await snapshot(engineOver(files), ROOT))!).length).toBe(5000)
    files['/work/one-more.ts'] = ''
    expect(await snapshot(engineOver(files), ROOT)).toBe(null)
  })

  test('a snapshot skips Python’s own packages', async () => {
    const $ = engineOver({
      '/work/.venv/a.py': '',
      '/work/api/venv/a.py': '',
      '/work/api/main.py': '',
    })

    expect(Object.keys((await snapshot($, ROOT))!)).toEqual(['api/main.py'])
  })

  test('a snapshot skips a nested repository’s worktrees and git files', async () => {
    const $ = engineOver({
      '/work/inner/.claude/worktrees/one/a.ts': '',
      '/work/inner/.git': '',
      '/work/inner/a.ts': '',
    })

    expect(Object.keys((await snapshot($, ROOT))!)).toEqual(['inner/a.ts'])
  })

  test('a wide level stops being listed once there are too many', async () => {
    const files: Files = {}
    for (let at = 0; at < 20000; at++) files[`/work/${at % 2000}/${at}.ts`] = ''
    const $ = engineOver(files)
    const list = $.fs.list as (path: string) => Promise<unknown>
    let listed = 0
    $.fs.list = (async (path: string) => {
      listed += 1
      return list(path)
    }) as typeof $.fs.list

    expect(await snapshot($, ROOT)).toBe(null)
    expect(listed < 700).toBe(true)
  })

  test('stray files are the added, changed and removed, sorted', () => {
    expect(
      strayFiles(
        { same: '1:1', removed: '1:1', changed: '1:1' },
        { same: '1:1', changed: '1:2', added: '1:1' },
      ),
    ).toEqual(['added', 'changed', 'removed'])
  })

  test('a file named like an object member is a file', () => {
    expect(strayFiles({}, { constructor: '1:1' })).toEqual(['constructor'])
  })
})

describe('strays', () => {
  /** A project at Design and its store, which every session shares. */
  async function atWork(line = atDesign()) {
    const { files, store } = await projectAt(line)
    const mtimes: Record<string, number> = {}
    const shared = new Map(Object.entries(store))
    files['/work/readme.md'] = 'r'

    return {
      files,
      mtimes,
      store: shared,
      session: () => engineOver(files, shared, { mtimes }),
    }
  }

  const strays = (...paths: string[]) => ({ paths, isWatchOff: false })
  const never = () => false

  test('they differ from the baseline, in a new session too', async () => {
    const { files, mtimes, session } = await atWork()
    await resetBaseline(session(), PLACE)
    expect(await freshStrays(session(), PLACE)).toEqual(strays())

    files['/work/a.ts'] = ''
    mtimes['/work/readme.md'] = 5
    expect(await freshStrays(session(), PLACE)).toEqual(
      strays('a.ts', 'readme.md'),
    )

    delete files['/work/a.ts']
    mtimes['/work/readme.md'] = 0
    expect(await freshStrays(session(), PLACE)).toEqual(strays())
  })

  test('a reset takes the files as they are', async () => {
    const { files, session } = await atWork()
    const $ = session()
    await resetBaseline($, PLACE)
    files['/work/a.ts'] = ''
    await freshStrays($, PLACE)
    await resetBaseline($, PLACE)

    expect(await freshStrays($, PLACE)).toEqual(strays())
    expect((await $.state.get({ plugin: 'factory', key: 'strays' })).value).toEqual(
      strays(),
    )
  })

  test('a baseline too large for the store turns the watch off', async () => {
    const { session } = await atWork()
    const $ = session()
    $.store.set = (async () => {
      throw new Error('the store is over 4 MiB')
    }) as typeof $.store.set

    expect((await freshStrays($, PLACE)).isWatchOff).toBe(true)
  })

  const run = async () => ({ result: 'ran' })
  const crowd = (files: Files) => {
    for (let at = 0; at <= 5000; at++) files[`/work/many/${at}.ts`] = ''
  }
  const listsOf = ($: ReturnType<typeof engineOver>) => {
    const list = $.fs.list as (path: string) => Promise<unknown>
    const listed: string[] = []
    $.fs.list = (async (path: string) => {
      listed.push(path)
      return list(path)
    }) as typeof $.fs.list
    return listed
  }

  test('going off is told once, with the strays known by then', async () => {
    const { files, session } = await atWork()
    const $ = session()
    await resetBaseline($, PLACE)
    files['/work/a.ts'] = ''
    await watchCommand($, run, never)
    crowd(files)

    const { context } = await watchCommand($, run, never)
    expect(context?.length).toBe(1)
    expect(context?.[0]).toMatch(
      /can no longer .* App code is still not allowed while the line is at Design\..*a\.ts/,
    )
    expect((await watchCommand($, run, never)).context).toBe(undefined)
    expect((await $.state.get({ plugin: 'factory', key: 'strays' })).value).toEqual({
      paths: ['a.ts'],
      isWatchOff: true,
    })
  })

  test('a folder with too many files is not listed again until asked', async () => {
    const { files, session } = await atWork()
    crowd(files)
    const $ = session()
    await watchCommand($, run, never)
    const listed = listsOf($)
    await watchCommand($, run, never)
    await ensureBaselines($, PLACE)
    expect(listed).toEqual([])

    for (const path of Object.keys(files)) {
      if (path.startsWith('/work/many/')) delete files[path]
    }
    expect(await freshStrays($, PLACE)).toEqual(strays())
    files['/work/a.ts'] = ''
    expect((await watchCommand($, run, never)).context?.[0]).toMatch(/: a\.ts/)

    crowd(files)
    await watchCommand($, run, never)
    for (const path of Object.keys(files)) {
      if (path.startsWith('/work/many/')) delete files[path]
    }
    await resetBaseline($, PLACE)
    files['/work/b.ts'] = ''
    expect((await watchCommand($, run, never)).context?.[0]).toMatch(/: b\.ts/)
  })

  test('looking after never takes a baseline', async () => {
    const { store, session } = await atWork()
    const $ = session()
    $.session.append = (async () => ({})) as never

    await watchTurn($)
    expect([...store.keys()].some(key => key.startsWith('baseline:'))).toBe(false)
  })

  test('an approval while files are listed leaves no baseline', async () => {
    const { files, store, session } = await atWork(atBrief())
    const { store: built } = await projectAt(atBuild())
    files['/work/.factory/design/flows.md'] = '# Flows\n'
    const $ = session()
    const list = $.fs.list as (path: string) => Promise<unknown>
    $.fs.list = (async (path: string) => {
      for (const [key, value] of Object.entries(built)) store.set(key, value)
      return list(path)
    }) as typeof $.fs.list

    await ensureBaselines($, PLACE)
    expect([...store.keys()].some(key => key.startsWith('baseline:'))).toBe(false)
  })

  test('of two first commands the older baseline is the one kept', async () => {
    const { files, session } = await atWork()
    const [one, two] = [session(), session()]
    const set = two.store.set as (...args: unknown[]) => Promise<unknown>
    two.store.set = (async (...args: unknown[]) => {
      // The other session is through its look, its baseline and its command.
      await watchCommand(
        one,
        async () => {
          files['/work/a.ts'] = ''
          return { result: 'ran' }
        },
        never,
      )
      two.store.set = set as typeof two.store.set
      return set(...args)
    }) as typeof two.store.set
    // Its listing already has the other's file.
    const list = two.fs.list as (path: string) => Promise<unknown>
    two.fs.list = (async (path: string) => {
      const had = '/work/a.ts' in files
      files['/work/a.ts'] = ''
      const listed = await list(path)
      if (!had) delete files['/work/a.ts']
      return listed
    }) as typeof two.fs.list

    await ensureBaselines(two, PLACE)
    expect(await freshStrays(session(), PLACE)).toEqual(strays('a.ts'))
  })

  test('the watch’s state is written again after a miss', async () => {
    const { files, session } = await atWork()
    const $ = session()
    await resetBaseline($, PLACE)
    const set = $.state.set as (...args: unknown[]) => Promise<unknown>
    let misses = 0
    $.state.set = (async (...args: unknown[]) => {
      const [{ key }] = args as [{ key: string }]
      if (key === 'watch' && misses === 0) {
        misses += 1
        const held = { told: [], notes: ['other'], off: [], isOffTold: false }
        await set({ plugin: 'factory', key: 'watch' }, held)
      }
      return set(...args)
    }) as typeof $.state.set

    await watchCommand(
      $,
      async () => {
        files['/work/a.ts'] = ''
        throw new Error('aborted')
      },
      never,
    ).catch(() => undefined)
    const { context } = await watchCommand($, run, never)
    expect(misses).toBe(1)
    expect(context?.[0]).toBe('other')
    expect(context?.[1]).toMatch(/: a\.ts\. Undo/)
  })

  test('taking a baseline forgets those of folders that are gone', async () => {
    const { store, session } = await atWork()
    store.set('baseline:/gone\n/gone', {})
    store.set('baseline:/work\n/work/.claude/worktrees/gone', {})
    store.set('baseline:/work\n/work/.factory', {})
    const place = { root: '/x', home: '/work', isWorktree: true }
    store.set('session:gone', { at: '/gone', place })
    store.set('session:there', { at: '/work/.factory', place })

    await ensureBaselines(session(), PLACE)
    expect([...store.keys()].filter(key => key.startsWith('baseline:')).sort()).toEqual([
      'baseline:/work\n/work',
      'baseline:/work\n/work/.factory',
    ])
    expect([...store.keys()].filter(key => key.startsWith('session:'))).toEqual([
      'session:there',
    ])
  })

  test('a worktree and its main checkout are both watched', async () => {
    const { files, session } = await atWork()
    const place = { root: '/wt', home: ROOT, isWorktree: true }
    files['/wt/readme.md'] = ''
    await resetBaseline(session(), place)
    files['/wt/a.ts'] = ''
    files['/work/b.ts'] = ''

    expect(await freshStrays(session(), place)).toEqual(
      strays('a.ts', '/work/b.ts'),
    )
  })

  test('a new session is told once of what an earlier one left', async () => {
    const { files, session } = await atWork()
    await resetBaseline(session(), PLACE)
    files['/work/old.ts'] = ''
    const $ = session()

    const first = await watchCommand($, run, never)
    expect(first.context?.length).toBe(1)
    expect(first.context?.[0]).toMatch(
      /^These files outside \.factory\/ have changed since the last check, .*: old\.ts\. If you/,
    )
    expect((await watchCommand($, run, never)).context).toBe(undefined)
  })

  test('notes from a command cut short go with the next result', async () => {
    const { files, session } = await atWork(atBrief())
    const $ = session()

    await watchCommand(
      $,
      async () => {
        files['/work/a.ts'] = ''
        throw new Error('aborted')
      },
      never,
    ).catch(() => undefined)
    const cut = await watchCommand(
      $,
      async () => {
        files['/work/b.ts'] = ''
        return { result: 'cut' }
      },
      () => true,
    )
    expect(cut.context).toBe(undefined)

    const { context } = await watchCommand($, run, never)
    expect(context?.length).toBe(2)
    expect(context?.[0]).toMatch(/at Brief: a\.ts\. Undo/)
    expect(context?.[1]).toMatch(/at Brief: b\.ts\. Undo/)
    expect((await watchCommand($, run, never)).context).toBe(undefined)
  })

  test('a move made while a command runs is the one that counts', async () => {
    const { files, session } = await atWork()
    const $ = session()
    const ran = await watchCommand(
      $,
      async () => {
        files['/work/a.ts'] = ''
        await resetBaseline($, PLACE)
        return { result: 'ran' }
      },
      never,
    )
    expect(ran.context).toBe(undefined)

    await writeLine($, ROOT, atBrief(), (await readLine($, PLACE)).version)
    files['/work/b.ts'] = ''
    $.session.append = (async () => ({ deny: 'no' })) as never
    await watchTurn($)
    const { value } = await $.state.get({ plugin: 'factory', key: 'watch' })
    expect(value?.notes[0]).toMatch(/at Brief: b\.ts/)
  })
})
