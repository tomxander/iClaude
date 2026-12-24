import { describe, expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { EngineInterface, On } from 'claude-code'

import { watchShell } from '../hooks/guard/watch'
import { writeLine } from '../hooks/line/keep'
import type { Line } from '../types'
import { engineOver, filesIn } from './fixtures/files'
import type { Disk, Files } from './fixtures/files'
import { atBrief, atBuild, atDesign, projectAt } from './fixtures/lines'

const LINE = '/work/.factory/line.json'

const PUT_BACK =
  '.factory/line.json was changed by that command and has been put back. Only the factory moves the line.'

const strayNote = (files: string, station = 'Design') =>
  `These files changed outside .factory/ while the line is at ${station}: ${files}. Undo them, or ask the person to run /factory accept.`

type World = {
  line?: Line
  files?: Files
  disk?: Disk
  cwd?: string
  /** What a command does to the files. */
  shell?: (command: string, files: Files) => unknown
}

/** A session in `/work` whose tools answer `ran` and write only by `shell`. */
async function session(on: On, { line, files, disk, cwd, shell }: World = {}) {
  const project = line ? await projectAt(line) : { files: {}, store: {} }
  const all: Files = Object.assign(project.files, files)
  const ran: string[] = []

  filesIn(on, all, disk)
  mock.store(on, project.store)
  mock.env(on, { HOME: '/home/me' })
  on('session.root', () => ({ value: '/work' }))
  on('session.cwd', () => ({ value: cwd ?? '/work' }))
  on('tool.call', async (_$, e) => {
    ran.push(e.tool)
    if (e.tool === 'Bash' || e.tool === 'PowerShell') {
      await shell?.(String(e.command), all)
    }

    return { result: 'ran' }
  })

  return { files: all, ran }
}

const write = ($: Engine, file_path: string, more: { agentId?: string } = {}) =>
  $.tool.call({ tool: 'Write', file_path, content: 'x', ...more })

const bash = ($: Engine, command: string) => $.tool.call({ tool: 'Bash', command })

// The engine answers a refused call as an errored result whose text is why.
const said = (answer: { deny?: string; text?: string }) =>
  answer.deny ?? answer.text ?? ''

describe('register: the editing tools', () => {
  test('at Design an app file is refused and a design file is written', async ($, on) => {
    const { ran } = await session(on, { line: atDesign() })

    expect(said(await write($, '/work/src/app.tsx'))).toMatch(
      /The factory line is at Design/,
    )
    expect(ran).toEqual([])
    expect((await write($, '/work/.factory/design/flows.md')).result).toBe('ran')
  })

  test('Edit and NotebookEdit are held as Write is', async ($, on) => {
    const { ran } = await session(on, { line: atBrief() })

    const edited = await $.tool.call({
      tool: 'Edit',
      file_path: '/work/a.ts',
      old_string: 'a',
      new_string: 'b',
    })
    const noted = await $.tool.call({
      tool: 'NotebookEdit',
      notebook_path: '/work/a.ipynb',
      new_source: '',
    })

    expect(said(edited)).toMatch(/at Brief/)
    expect(said(noted)).toMatch(/at Brief/)
    expect(ran).toEqual([])
  })

  test("a subagent's call is refused too", async ($, on) => {
    const { ran } = await session(on, { line: atDesign() })

    expect(said(await write($, '/work/src/a.ts', { agentId: 'a1' }))).toMatch(
      /at Design/,
    )
    expect(ran).toEqual([])
  })

  test('at Build app files are written and the design is frozen', async ($, on) => {
    await session(on, { line: atBuild() })

    expect((await write($, '/work/src/app.tsx')).result).toBe('ran')
    expect(said(await write($, '/work/.factory/design/flows.md'))).toMatch(
      /The design is approved and frozen/,
    )
  })

  test('a line.json that claims approvals nobody gave blocks app code', async ($, on) => {
    await session(on, { files: { [LINE]: JSON.stringify(atBuild()) } })

    expect(said(await write($, '/work/src/app.tsx'))).toMatch(/at Brief/)
  })

  test('the line is read afresh at every call', async ($, on) => {
    const { files } = await session(on, { line: atDesign() })

    expect(said(await write($, '/work/src/a.ts'))).toMatch(/at Design/)
    files[LINE] = '{"version":1,'
    expect(said(await write($, '/work/src/a.ts'))).toMatch(/can't be read/)
    delete files[LINE]
    expect((await write($, '/work/src/a.ts')).result).toBe('ran')
  })

  test('without a line everything is written', async ($, on) => {
    await session(on)

    expect((await write($, '/work/src/app.tsx')).result).toBe('ran')
    expect((await write($, '/work/.factory/line.json')).result).toBe('ran')
  })

  test('a guard that throws denies', async ($, on) => {
    const ran: string[] = []
    on('session.root', () => ({ value: '/work' }))
    on('fs.read', () => {
      throw new Error('the disk is gone')
    })
    on('fs.stat', () => ({ deny: 'the disk is gone' }))
    on('tool.call', (_$, e) => {
      ran.push(e.tool)
      return { result: 'ran' }
    })

    expect(said(await write($, '/work/src/a.ts'))).not.toBe('')
    expect(said(await bash($, 'ls'))).toMatch(/could not check/)
    expect(ran).toEqual([])
  })

  test('a guard that cannot find the project denies', async ($, on) => {
    on('session.root', () => {
      throw new Error('no root')
    })
    on('tool.call', () => ({ result: 'ran' }))

    expect(said(await write($, '/work/src/a.ts'))).toMatch(/could not check/)
    expect(
      said(
        await $.tool.call({
          tool: 'NotebookEdit',
          notebook_path: '/work/a.ipynb',
          new_source: '',
        }),
      ),
    ).toMatch(/could not check/)
    expect(said(await bash($, 'ls'))).toMatch(/could not check/)
  })

  test('~ and a padded path are read as the tools read them', async ($, on) => {
    await session(on, {
      line: atDesign(),
      cwd: '/tmp',
      disk: { links: { '/home/me/work': '/work' } },
    })

    expect(said(await write($, '~/work/src/a.ts'))).toMatch(/at Design/)
    expect(said(await write($, ' /work/src/a.ts'))).toMatch(/at Design/)
  })
})

describe('register: links', () => {
  const links = {
    '/work/.factory/out': '/work/src',
    '/work/.factory/away': '/else',
    '/work/.factory/app.ts': '/work/src/app.ts',
    '/work/.factory/gone': '/else/nothing',
    '/work/.factory/notes': '/work/.factory/design',
    '/alias': '/work',
  }
  const files = () => ({ '/work/src/app.ts': '', '/else/a.ts': '' })

  test('at Design a link under .factory/ that leads out is refused', async ($, on) => {
    const { ran } = await session(on, {
      line: atDesign(),
      files: files(),
      disk: { links },
    })

    for (const path of ['out/new/a.ts', 'away/a.ts', 'away/new.ts', 'app.ts']) {
      expect(said(await write($, `/work/.factory/${path}`)), path).toMatch(
        /at Design/,
      )
    }
    expect(said(await write($, '/work/.factory/gone'))).toMatch(/where .* leads/)
    expect(said(await write($, '/alias/src/new.ts'))).toMatch(/at Design/)
    expect(ran).toEqual([])
    expect((await write($, '/work/.factory/notes/a.md')).result).toBe('ran')
    expect((await write($, '/work/.factory/new/deep/a.md')).result).toBe('ran')
  })

  test('at Build a link does not reach the frozen design', async ($, on) => {
    await session(on, { line: atBuild(), files: files(), disk: { links } })

    expect(said(await write($, '/work/.factory/notes/a.md'))).toMatch(/frozen/)
    expect((await write($, '/work/.factory/away/a.ts')).result).toBe('ran')
  })

  test('a project reached through a link is guarded as itself', async ($, on) => {
    const project = await projectAt(atDesign())
    const moved = Object.fromEntries(
      Object.entries(project.files).map(([path, text]) => [`/real${path}`, text]),
    )
    // Reads name the link, so the fixture holds the files under both.
    await session(on, {
      line: atDesign(),
      files: moved,
      disk: { links: { '/work': '/real/work' } },
    })

    expect(said(await write($, '/real/work/src/a.ts'))).toMatch(/at Design/)
    expect((await write($, '/work/.factory/design/flows.md')).result).toBe('ran')
  })
})

describe('register: the shell', () => {
  const touch = (command: string, files: Files) => {
    const [verb, path = ''] = command.split(' ')
    if (verb === 'add') files[path] = 'x'
    if (verb === 'rm') delete files[path]
  }

  test('a command that adds an app file has it listed, with no .git', async ($, on) => {
    await session(on, { line: atDesign(), shell: touch })

    expect((await bash($, 'add /work/src/a.ts')).context).toEqual([
      strayNote('src/a.ts'),
    ])
    expect((await bash($, 'ls')).context).toBe(undefined)
    expect((await bash($, 'add /work/.factory/design/b.md')).context).toBe(
      undefined,
    )
  })

  test('PowerShell is watched, and Brief is named', async ($, on) => {
    await session(on, { line: atBrief(), shell: touch })

    const ran = await $.tool.call({
      tool: 'PowerShell',
      command: 'add /work/src/a.ts',
    })
    expect(ran.context).toEqual([strayNote('src/a.ts', 'Brief')])
  })

  test('removing the added file says nothing', async ($, on) => {
    await session(on, { line: atDesign(), shell: touch })

    await bash($, 'add /work/a.ts')
    expect((await bash($, 'rm /work/a.ts')).context).toBe(undefined)
  })

  test('a command that fails is still watched', async ($, on) => {
    const { files } = await session(on, {
      line: atDesign(),
      shell: (_command, all) => {
        delete all[LINE]
        throw new Error('aborted')
      },
    })
    const text = files[LINE]

    await bash($, 'boom').catch(() => undefined)
    expect(files[LINE]).toBe(text)
  })

  test('line.json removed or changed is put back at every station', async ($, on) => {
    const { files } = await session(on, {
      line: atDesign(),
      shell: (command, all) => {
        if (command === 'forge') all[LINE] = JSON.stringify(atBuild())
        else touch(command, all)
      },
    })
    const text = files[LINE]

    for (const command of [`rm ${LINE}`, 'forge', `add ${LINE}`]) {
      expect((await bash($, command)).context, command).toEqual([PUT_BACK])
      expect(files[LINE]).toBe(text)
    }
  })

  test('from Build on only line.json is watched', async ($, on) => {
    const { files } = await session(on, { line: atBuild(), shell: touch })
    const text = files[LINE]

    expect((await bash($, 'add /work/src/a.ts')).context).toBe(undefined)
    expect((await bash($, `rm ${LINE}`)).context).toEqual([PUT_BACK])
    expect(files[LINE]).toBe(text)
  })

  test('a damaged line can be restored by a command, not removed', async ($, on) => {
    const whole = JSON.stringify(atBrief())
    const { files } = await session(on, {
      files: { [LINE]: '{"version":1,' },
      shell: (command, all) => {
        if (command === 'git checkout') all[LINE] = whole
        else touch(command, all)
      },
    })

    expect((await bash($, `rm ${LINE}`)).context).toEqual([PUT_BACK])
    expect(files[LINE]).toBe('{"version":1,')
    expect((await bash($, 'git checkout')).context).toBe(undefined)
    expect(files[LINE]).toBe(whole)
  })

  test('without a line a command is left alone', async ($, on) => {
    const { files } = await session(on, { shell: touch })

    expect((await bash($, 'add /work/src/a.ts')).context).toBe(undefined)
    expect((await bash($, `add ${LINE}`)).context).toBe(undefined)
    expect(files[LINE]).toBe('x')
  })

  test('two commands at once lose neither stray', async ($, on) => {
    let open = () => {}
    let running = 0
    const bothRan = new Promise<void>(resolve => (open = resolve))
    await session(on, {
      line: atDesign(),
      shell: async (command, all) => {
        touch(command, all)
        running += 1
        if (running === 2) open()
        await bothRan
      },
    })
    const kept: unknown[] = []
    let misses = 0
    on('state.set', async (_$, e, next) => {
      const set = await next(e)
      if (set.value?.isSet) kept.push(e.value)
      else misses += 1

      return set
    })

    await Promise.all([bash($, 'add /work/a.ts'), bash($, 'add /work/b.ts')])

    expect(misses).toBe(1)
    expect(kept.at(-1)).toEqual({
      first: { 'a.ts': null, 'b.ts': null },
      isWatchOff: false,
    })
  })

  test('past 5,000 files the watch is off, and says so in the state', async ($, on) => {
    const files: Files = {}
    for (let at = 0; at <= 5000; at++) files[`/work/${at}.ts`] = ''
    await session(on, { line: atDesign(), files, shell: touch })
    const kept: unknown[] = []
    on('state.set', (_$, e, next) => {
      kept.push(e.value)
      return next(e)
    })

    expect((await bash($, 'add /work/a.ts')).context).toBe(undefined)
    expect(kept).toEqual([{ first: {}, isWatchOff: true }])
  })

  test("the factory's own move during a command stands", async () => {
    const { files, store } = await projectAt(atDesign())
    const $ = Object.assign(engineOver(files, new Map(Object.entries(store))), {
      session: { root: async () => '/work' },
      state: {
        get: async () => ({ version: 0 }),
        set: async () => ({ isSet: true, version: 1 }),
      },
    }) as unknown as EngineInterface
    const moved = { ...atDesign(), name: 'moved' }

    const ran = await watchShell($, async () => {
      await writeLine($, '/work', moved)
      return { result: 'ran' }
    })

    expect(ran.context).toBe(undefined)
    expect(JSON.parse(files[LINE] as string)).toEqual(moved)

    const undone = await watchShell($, async () => {
      await writeLine($, '/work', atDesign())
      delete files[LINE]
      return { result: 'ran' }
    })

    expect(undone.context).toEqual([PUT_BACK])
    expect(JSON.parse(files[LINE] as string)).toEqual(atDesign())
  })
})
