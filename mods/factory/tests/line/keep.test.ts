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
import type { Kept } from '../../hooks/line/keep'
import { approveStation, readyStation, startLine } from '../../hooks/line/moves'
import type { Moved } from '../../hooks/line/moves'
import type { Line } from '../../types'
import { engineOver, filesIn } from '../fixtures/files'

const ROOT = '/work'
const LINE = '/work/.factory/line.json'
const BRIEF = '/work/.factory/brief.md'
const TOKENS = '/work/.factory/design/tokens.css'
const HOME = '/work/.factory/design/screens/home.html'
const KEY = 'approvals:/work'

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
  const files: Record<string, string> = project()
  const store = new Map<string, unknown>()
  const $ = engineOver(files, store)

  await writeLine($, ROOT, atBuild())
  await recordApproval($, ROOT, 'brief')
  await recordApproval($, ROOT, 'design')

  return { files, store, $ }
}

describe('keeping the line', () => {
  test('a project with no line.json has no line', async () => {
    expect(await readLine(engineOver(project()), ROOT)).toEqual({ kind: 'none' })
  })

  test('a half-written line.json is damaged', async () => {
    const $ = engineOver({ [LINE]: '{"version":1,' })

    expect(await readLine($, ROOT)).toEqual({ kind: 'damaged' })
  })

  test('a line.json that cannot be read is damaged, not absent', async () => {
    const $ = engineOver({ [LINE]: JSON.stringify(atBrief()) })
    $.fs.read = async () => {
      throw new Error('read failed: EACCES')
    }

    expect(await readLine($, ROOT)).toEqual({ kind: 'damaged' })
  })

  test('a line that cannot even be looked for is damaged, not absent', async () => {
    const $ = engineOver({})
    $.fs.stat = async () => {
      throw new Error('stat refused')
    }

    expect(await readLine($, ROOT)).toEqual({ kind: 'damaged' })
  })

  test('a store that cannot be read leaves the line damaged', async () => {
    const { $ } = await approvedProject()
    $.store.get = async () => {
      throw new Error('store is locked')
    }

    expect(await readLine($, ROOT)).toEqual({ kind: 'damaged' })
  })

  test('an approved file that cannot be read leaves the line damaged', async () => {
    const { $ } = await approvedProject()
    const read = $.fs.read
    $.fs.read = (async (path: string) => {
      if (path === TOKENS) throw new Error('read failed: EACCES')
      return read(path)
    }) as typeof read

    expect(await readLine($, ROOT)).toEqual({ kind: 'damaged' })
  })

  test('a written line reads back the same', async () => {
    const $ = engineOver({})
    await writeLine($, ROOT, atBrief())

    expect(await readLine($, ROOT)).toEqual({ kind: 'line', line: atBrief() })
  })

  test('approved work that has not changed stays approved', async () => {
    const { $ } = await approvedProject()

    expect(keptLine(await readLine($, ROOT))).toEqual(atBuild())
  })

  test('a brief claimed approved with no record waits at Brief', async () => {
    const $ = engineOver(project())
    await writeLine($, ROOT, atDesign())

    const line = keptLine(await readLine($, ROOT))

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

    const line = keptLine(await readLine($, ROOT))

    expect(line.station).toBe('design')
    expect(line.status.brief).toBe('approved')
    expect(line.status.design).toBe('ready')
    expect(line.status.build).toBe('waiting')
    expect(files[LINE]).toBe(written)
  })

  test('a design file added or removed after approval does the same', async () => {
    const added = await approvedProject()
    added.files['/work/.factory/design/screens/new.html'] = ''

    expect(keptLine(await readLine(added.$, ROOT)).station).toBe('design')

    const removed = await approvedProject()
    delete removed.files[HOME]

    expect(keptLine(await readLine(removed.$, ROOT)).station).toBe('design')
  })

  test('a broken brief approval wins over a broken design one', async () => {
    const { files, $ } = await approvedProject()
    files[BRIEF] = '# Another brief\n'
    files[TOKENS] = ''

    expect(keptLine(await readLine($, ROOT)).station).toBe('brief')
  })

  test('approvals belong to the project they were given in', async () => {
    const { files, store } = await approvedProject()
    const moved = Object.fromEntries(
      Object.entries(files).map(([path, text]) => [`/other${path}`, text]),
    )

    const kept = await readLine(engineOver(moved, store), '/other/work')

    expect(keptLine(kept).station).toBe('brief')
  })
})

describe('the shape of line.json', () => {
  const textOf = (change: Record<string, unknown>) =>
    JSON.stringify({ ...atBrief(), ...change })

  test('a new line, at system version 0, is accepted', () => {
    expect(lineFrom(textOf({}))).toEqual(atBrief())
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

  test('a station ahead of the line cannot be approved already', () => {
    const status = { ...atBrief().status, design: 'approved' }

    expect(lineFrom(textOf({ status }))).toBeNull()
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

  test('dropping from Design keeps the brief; from Brief drops both', async () => {
    const { store, $ } = await approvedProject()

    await dropApprovals($, ROOT, 'design')

    expect(Object.keys(store.get(KEY) as object)).toEqual(['brief'])

    await recordApproval($, ROOT, 'design')
    await dropApprovals($, ROOT, 'brief')

    expect(store.has(KEY)).toBe(false)
  })

  test('ending a line removes it and its approvals, not its files', async () => {
    const { files, store, $ } = await approvedProject()

    await endLine($, ROOT)

    expect(files[LINE]).toBeUndefined()
    expect(files[BRIEF]).toBe('# Brief\n')
    expect(files[TOKENS]).toBeDefined()
    expect(store.has(KEY)).toBe(false)
    expect(await readLine($, ROOT)).toEqual({ kind: 'none' })

    await endLine($, ROOT)
  })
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

    expect(seen.slice(0, 5)).toEqual(['one', ['dir'], true, 'file', 'removed'])
    expect(String(seen[5])).toMatch(/ failed: ENOENT$/)
  },
)
