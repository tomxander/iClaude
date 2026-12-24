import { describe, expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

import type { Line } from '../types'
import { filesIn } from './fixtures/files'
import type { Disk, Files } from './fixtures/files'
import { atBrief, atBuild, atDesign, projectAt } from './fixtures/lines'

const LINE = '/work/.factory/line.json'

const strayNote = (files: string, station = 'Design') =>
  `These files changed outside .factory/ while the line is at ${station}: ${files}. Undo them, or ask the person to run /factory accept.`

const foundNote = (files: string, station = 'Design') =>
  `These files outside .factory/ have changed since the last check, while the line is at ${station}: ${files}. If you changed them, undo them. If not, leave them and tell the person, who can run /factory accept.`

/** A worktree where EnterWorktree puts one. */
const COPY = '/work/.claude/worktrees/one'

type World = {
  line?: Line
  files?: Files
  store?: Record<string, unknown>
  disk?: Disk
  cwd?: string
  /** The folder the session is in; `COPY` is a worktree of `/work`. */
  root?: string
  /** What a command does to the files. */
  shell?: (command: string, files: Files) => unknown
}

/** A session in `/work` whose tools answer `ran` and write only by `shell`. */
async function session(
  on: On,
  { line, files, store, disk, cwd, root = '/work', shell }: World = {},
) {
  const project = line ? await projectAt(line) : { files: {}, store: {} }
  const all: Files = Object.assign(project.files, files)
  const ran: string[] = []
  let at = root

  filesIn(on, all, disk)
  mock.store(on, { ...project.store, ...store })
  mock.env(on, { HOME: '/home/me' })
  on('session.root', () => ({ value: at }))
  on('session.cwd', () => ({ value: cwd ?? at }))
  on('vcs.detect', (_$, e) => ({
    vcs: 'git',
    root: [COPY, '/alias'].find(top => e.path.startsWith(top)) ?? '/work',
    mainRoot: '/work',
    revision: null,
    branch: null,
    defaultBranch: null,
    remote: null,
  }))
  on('turn.complete', () => ({ text: '' }))
  on('tool.call', async (_$, e) => {
    ran.push(e.tool)
    if (e.tool === 'EnterWorktree') at = COPY
    if (e.tool === 'Bash' || e.tool === 'PowerShell' || e.tool === 'Monitor') {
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

  test("a teammate's clone starts at Brief ready", async ($, on) => {
    const { files } = await projectAt(atBuild())
    await session(on, { files })

    expect(said(await write($, '/work/src/a.ts'))).toMatch(/at Brief/)
    expect((await write($, '/work/.factory/brief.md')).result).toBe('ran')
  })

  test('a line.json that claims approvals nobody gave blocks app code', async ($, on) => {
    await session(on, { files: { [LINE]: JSON.stringify(atBuild()) } })

    expect(said(await write($, '/work/src/app.tsx'))).toMatch(/at Brief/)
  })

  test('without a record line.json is read afresh at every call', async ($, on) => {
    const { files } = await session(on, {
      files: { [LINE]: JSON.stringify(atBrief()) },
    })

    expect(said(await write($, '/work/src/a.ts'))).toMatch(/at Brief/)
    files[LINE] = '{"version":1,'
    expect(said(await write($, '/work/src/a.ts'))).toMatch(/can't be read/)
    expect((await bash($, 'ls')).result).toBe('ran')
    delete files[LINE]
    expect((await write($, '/work/src/a.ts')).result).toBe('ran')
  })

  test('without a line everything is written', async ($, on) => {
    await session(on)

    expect((await write($, '/work/src/app.tsx')).result).toBe('ran')
    expect((await write($, '/work/.factory/line.json')).result).toBe('ran')
  })

  test('.factory as a plain file guards nothing without a record', async ($, on) => {
    await session(on, { files: { '/work/.factory': 'x' } })

    expect((await write($, '/work/src/a.ts')).result).toBe('ran')
    expect((await bash($, 'echo hi')).context).toBe(undefined)
  })

  test('.factory as a plain file frees nothing with one', async ($, on) => {
    const { files } = await session(on, { line: atDesign() })
    for (const path of Object.keys(files)) delete files[path]
    files['/work/.factory'] = 'x'

    // The brief is gone, so its approval is too.
    expect(said(await write($, '/work/src/a.ts'))).toMatch(/at Brief/)
    expect((await bash($, 'echo hi')).result).toBe('ran')
  })

  test('a store that cannot be read refuses edits, never commands', async ($, on) => {
    filesIn(on, {})
    on('session.root', () => ({ value: '/work' }))
    on('session.cwd', () => ({ value: '/work' }))
    on('vcs.detect', () => null)
    on('store.get', () => ({ deny: 'locked' }))
    on('tool.call', () => ({ result: 'ran' }))

    expect(said(await write($, '/work/src/a.ts'))).toMatch(
      /can't read its own records just now.*Try again/,
    )
    expect((await bash($, 'ls')).result).toBe('ran')
  })

  test('a guard that cannot find the project denies; a command runs', async ($, on) => {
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
    expect((await bash($, 'ls')).result).toBe('ran')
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
    await session(on, {
      line: atDesign(),
      root: '/alias',
      disk: { links },
    })

    expect(said(await write($, '/alias/src/a.ts'))).toMatch(/at Design/)
    expect(said(await write($, '/work/src/a.ts'))).toMatch(/at Design/)
    expect((await write($, '/alias/.factory/design/flows.md')).result).toBe('ran')
    expect((await write($, '/work/.factory/design/flows.md')).result).toBe('ran')
  })

  test('a link that leads nowhere is refused at Build and outside too', async ($, on) => {
    const { ran } = await session(on, {
      line: atBuild(),
      disk: {
        links: {
          '/work/src/gone.ts': '/work/.factory/design/new.md',
          '/tmp/gone.ts': '/work/.factory/design/new.md',
        },
      },
    })

    for (const path of ['/work/src/gone.ts', '/tmp/gone.ts']) {
      expect(said(await write($, path)), path).toMatch(/can't tell where .* leads/)
    }
    expect(ran).toEqual([])
  })
})

const touch = (command: string, files: Files) => {
  const [verb, path = ''] = command.split(' ')
  if (verb === 'add') files[path] = 'x'
  if (verb === 'rm') delete files[path]
}

const endTurn = ($: Engine) =>
  $.turn.complete({
    answer: '',
    durationMs: 1,
    isAborted: false,
    turnId: 't1',
    reason: 'answer',
  })

const textsOf = (rows: ReturnType<ReturnType<typeof mock.session>['appended']>) =>
  rows.flatMap(({ message }) =>
    (message.content as { text?: string }[]).map(({ text }) => text),
  )

describe('register: the shell', () => {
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

  test('PowerShell and Monitor are watched, and Brief is named', async ($, on) => {
    await session(on, { line: atBrief(), shell: touch })

    const shell = await $.tool.call({
      tool: 'PowerShell',
      command: 'add /work/src/a.ts',
    })
    expect(shell.context).toEqual([strayNote('src/a.ts', 'Brief')])

    const monitor = await $.tool.call({
      tool: 'Monitor',
      description: 'errors',
      timeout_ms: 1000,
      command: 'add /work/src/b.ts',
    })
    expect(monitor.context).toEqual([strayNote('src/b.ts', 'Brief')])
  })

  test('removing the added file says nothing', async ($, on) => {
    await session(on, { line: atDesign(), shell: touch })

    await bash($, 'add /work/a.ts')
    expect((await bash($, 'rm /work/a.ts')).context).toBe(undefined)
  })

  test('from Build on commands are left alone', async ($, on) => {
    await session(on, { line: atBuild(), shell: touch })

    expect((await bash($, 'add /work/a.ts')).context).toBe(undefined)
  })

  test('without a line commands are left alone', async ($, on) => {
    await session(on, { shell: touch })

    expect((await bash($, 'add /work/a.ts')).context).toBe(undefined)
  })

  test('an always-allow kept while a command runs is no stray', async ($, on) => {
    await session(on, {
      line: atDesign(),
      shell: (_command, all) => {
        all['/work/.claude/settings.local.json'] = '{}'
      },
    })

    expect((await bash($, 'npm test')).context).toBe(undefined)
  })

  test('a command cut short is told with the next result', async ($, on) => {
    await session(on, {
      line: atDesign(),
      shell: (command, all) => {
        touch(command, all)
        if (command.startsWith('add')) throw new Error('aborted')
      },
    })

    await bash($, 'add /work/a.ts').catch(() => undefined)
    expect((await bash($, 'ls')).context).toEqual([strayNote('a.ts')])
  })

  test('two cut short at once lose neither note', async ($, on) => {
    let open = () => {}
    let running = 0
    const bothRan = new Promise<void>(resolve => (open = resolve))
    await session(on, {
      line: atDesign(),
      shell: async (command, all) => {
        touch(command, all)
        if (command === 'ls') return
        running += 1
        if (running === 2) open()
        await bothRan
        throw new Error('aborted')
      },
    })

    await Promise.allSettled([
      bash($, 'add /work/a.ts'),
      bash($, 'add /work/b.ts'),
    ])
    expect((await bash($, 'ls')).context?.length).toBe(2)
  })

  test('what appears between checks is told as the turn ends, once', async ($, on) => {
    const { files } = await session(on, { line: atDesign(), shell: touch })
    const { appended } = mock.session(on)

    await bash($, 'ls')
    files['/work/later.ts'] = 'x'
    await endTurn($)
    await endTurn($)

    expect(textsOf(appended())).toEqual([foundNote('later.ts')])
    expect((await bash($, 'add /work/a.ts')).context).toEqual([strayNote('a.ts')])
  })

  test('at Build a turn ends as it would', async ($, on) => {
    const { files } = await session(on, { line: atBuild() })
    const { appended } = mock.session(on)

    await endTurn($)
    files['/work/later.ts'] = 'x'
    await endTurn($)

    expect(appended()).toEqual([])
  })

  test('two commands at once are both told, and a forged line is nothing', async ($, on) => {
    let open = () => {}
    let running = 0
    const bothRan = new Promise<void>(resolve => (open = resolve))
    const { files } = await session(on, {
      line: atDesign(),
      shell: async (command, all) => {
        if (command === 'forge') all[LINE] = JSON.stringify(atBuild())
        else touch(command, all)
        running += 1
        if (running === 2) open()
        await bothRan
      },
    })

    const [, added] = await Promise.all([
      bash($, 'forge'),
      bash($, 'add /work/b.ts'),
    ])
    expect(added.context).toEqual([strayNote('b.ts')])
    expect(files[LINE]).toBe(JSON.stringify(atBuild()))
    expect(said(await write($, '/work/src/a.ts'))).toMatch(/at Design/)
  })

  test('line.json removed behind the watch unlocks nothing', async ($, on) => {
    const { files } = await session(on, { line: atDesign() })

    await bash($, '(sleep 1; rm .factory/line.json) &')
    delete files[LINE]
    expect(said(await write($, '/work/src/a.ts'))).toMatch(/at Design/)
  })

  test('a branch without the line leaves both branches as git has them', async ($, on) => {
    const { files } = await session(on, {
      line: atDesign(),
      shell: (command, all) => {
        if (command === 'git checkout main') delete all[LINE]
      },
    })

    expect((await bash($, 'git checkout main')).context).toBe(undefined)
    expect(files[LINE]).toBe(undefined)
    expect(said(await write($, '/work/src/a.ts'))).toMatch(/at Design/)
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
    expect(kept).toEqual([{ paths: [], isWatchOff: true }])
  })
})

describe('register: a worktree', () => {
  const git = { '/work/.git/HEAD': '', [`${COPY}/.git`]: '' }

  test('entered at Brief, uncommitted, it is guarded as the project', async ($, on) => {
    await session(on, {
      line: atBrief(),
      files: git,
      root: COPY,
      shell: touch,
    })

    for (const path of [`${COPY}/src/a.ts`, 'src/a.ts', '/work/src/a.ts']) {
      expect(said(await write($, path)), path).toMatch(/at Brief/)
    }
    expect(said(await write($, '.factory/brief.md'))).toMatch(
      /Write \/work\/\.factory\/brief\.md instead/,
    )
    expect((await write($, '/work/.factory/brief.md')).result).toBe('ran')
    expect((await bash($, `add ${COPY}/a.ts`)).context).toEqual([
      strayNote('a.ts', 'Brief'),
    ])
  })

  test('at Build, committed, approved code is written there', async ($, on) => {
    const { files } = await projectAt(atBuild())
    const committed = Object.fromEntries(
      Object.entries(files).map(([path, text]) => [
        path.replace('/work', COPY),
        text,
      ]),
    )
    await session(on, {
      line: atBuild(),
      files: { ...git, ...committed },
      root: COPY,
    })

    expect((await write($, 'src/a.ts')).result).toBe('ran')
    expect(said(await write($, '.factory/design/flows.md'))).toMatch(/frozen/)
    expect(said(await write($, '/work/.factory/design/flows.md'))).toMatch(
      /frozen/,
    )
  })

  test('entered from a subfolder, it is that folder still', async ($, on) => {
    const { files, store } = await projectAt(atBrief())
    const moved: Files = { ...git, '/work/pkg/a': '', [`${COPY}/pkg/a`]: '' }
    for (const [path, text] of Object.entries(files)) {
      moved[path.replace('/work', '/work/pkg')] = text
    }
    await session(on, {
      files: moved,
      store: { 'line:/work/pkg': store['line:/work'] },
      root: '/work/pkg',
    })

    expect(said(await write($, '/work/pkg/src/a.ts'))).toMatch(/at Brief/)
    await $.tool.call({ tool: 'EnterWorktree' })
    expect(said(await write($, `${COPY}/pkg/src/a.ts`))).toMatch(/at Brief/)
    expect(said(await write($, '/work/pkg/src/a.ts'))).toMatch(/at Brief/)
    expect((await write($, `${COPY}/other/a.ts`)).result).toBe('ran')
  })
})
