import { describe, expect, test } from 'claude-code/testing'

import { settledStrays, snapshot, strayFiles } from '../../hooks/guard/watch'
import { engineOver } from '../fixtures/files'
import type { Files } from '../fixtures/files'

const ROOT = '/work'

describe('watch', () => {
  test('a snapshot holds each file by size and time', async () => {
    const $ = engineOver({ '/work/a.ts': 'one', '/work/src/b.ts': '' }, new Map(), {
      mtimes: { '/work/src/b.ts': 7 },
    })

    expect(await snapshot($, ROOT)).toEqual({ 'a.ts': '3:0', 'src/b.ts': '0:7' })
  })

  test('a snapshot skips what is not the app, at any depth', async () => {
    const $ = engineOver({
      '/work/.git/HEAD': '',
      '/work/.factory/line.json': '',
      '/work/node_modules/x/i.js': '',
      '/work/web/node_modules/x/i.js': '',
      '/work/web/.next/i.js': '',
      '/work/dist/i.js': '',
      '/work/web/build/i.js': '',
      '/work/build': 'a file of that name is the app',
      '/work/web/.factory/app.ts': 'only the project root has a line',
    })

    expect(Object.keys((await snapshot($, ROOT))!).sort()).toEqual([
      'build',
      'web/.factory/app.ts',
    ])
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
    expect(settledStrays({}, {}, { constructor: '1:1' })).toEqual({
      constructor: null,
    })
  })

  test('strays keep their first fingerprint and drop off when back to it', () => {
    const one = settledStrays({}, { kept: '1:1' }, { kept: '2:2', added: '1:1' })
    expect(one).toEqual({ kept: '1:1', added: null })

    const two = settledStrays(
      one,
      { kept: '2:2', added: '1:1' },
      { kept: '3:3', added: '1:1' },
    )
    expect(two).toEqual({ kept: '1:1', added: null })

    const three = settledStrays(two, { kept: '3:3', added: '1:1' }, { kept: '1:1' })
    expect(three).toEqual({})
  })
})
