import { describe, expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

import type { Line } from '../types'
import { filesIn } from './fixtures/files'
import type { Files } from './fixtures/files'
import { atBrief, atBuild, atDesign, projectAt } from './fixtures/lines'
import { endTurn, startSession, startTurn } from './fixtures/pane'
import { COPY, session } from './fixtures/session'
import type { World } from './fixtures/session'

const LINE = '/work/.factory/line.json'

const strayNote = (files: string, station = 'Design') =>
  `These files changed outside .factory/ while the line is at ${station}: ${files}. Undo them, or ask the person to run /factory accept.`

const foundNote = (files: string, station = 'Design') =>
  `These files outside .factory/ have changed since the last check, while the line is at ${station}: ${files}. If you changed them, undo them. If not, leave them and tell the person, who can run /factory accept.`

const enter = ($: Engine) => $.tool.call({ tool: 'EnterWorktree' })

const touch = (command: string, files: Files) => {
  const [verb, path = ''] = command.split(' ')
  if (verb === 'add') files[path] = 'x'
  if (verb === 'rm') delete files[path]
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

  test('a line that arrives as a file is kept before Claude can act', async ($, on) => {
    const { files } = await session(on, {
      files: { [LINE]: JSON.stringify(atBrief()) },
    })

    await startSession($)
    delete files[LINE]
    expect(said(await write($, '/work/src/a.ts'))).toMatch(/at Brief/)
  })

  test('it is kept at a turn’s start too', async ($, on) => {
    const { files } = await session(on, {
      files: { [LINE]: JSON.stringify(atBrief()) },
    })

    await startTurn($)
    delete files[LINE]
    expect(said(await write($, '/work/src/a.ts'))).toMatch(/at Brief/)
  })

  test('with no start seen, the first command or edit keeps it', async ($, on) => {
    const { files } = await session(on, {
      files: { [LINE]: JSON.stringify(atBrief()) },
      shell: touch,
    })

    await bash($, `rm ${LINE}`)
    expect(files[LINE]).toBe(undefined)
    expect(said(await write($, '/work/src/a.ts'))).toMatch(/at Brief/)
  })

  test('a damaged one is kept as it is, until the line is ended', async ($, on) => {
    const { files } = await session(on, { files: { [LINE]: '{"version":1,' } })

    await startTurn($)
    delete files[LINE]
    expect(said(await write($, '/work/src/a.ts'))).toMatch(/run \/factory end/)
    files[LINE] = JSON.stringify(atBuild())
    expect(said(await write($, '/work/src/a.ts'))).toMatch(/run \/factory end/)
  })

  test('an outside write as the first event of a turn is a stray', async ($, on) => {
    const { files } = await session(on, {
      files: { [LINE]: JSON.stringify(atBrief()), '/work/readme.md': '' },
    })
    const { appended } = mock.session(on)

    await startTurn($)
    files['/work/mcp.ts'] = 'x'
    await endTurn($)
    expect(textsOf(appended())).toEqual([foundNote('mcp.ts', 'Brief')])
  })

  test('an outside write before the first command is a stray', async ($, on) => {
    const { files } = await session(on, { line: atDesign() })

    await startSession($)
    files['/work/mcp.ts'] = 'x'
    expect((await bash($, 'ls')).context).toEqual([foundNote('mcp.ts')])
  })

  test('a file written by an edit’s own turn is not in its baseline', async ($, on) => {
    const { files } = await session(on, { line: atDesign() })

    await write($, '/work/.factory/design/a.md')
    files['/work/later.ts'] = 'x'
    expect((await bash($, 'ls')).context).toEqual([foundNote('later.ts')])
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
    on('session.id', () => ({ value: 's1' }))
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

    expect((await bash($, 'add /work/a.ts')).context?.[0]).toMatch(
      /App code is still not allowed while the line is at Design/,
    )
    expect(kept).toContainEqual({ paths: [], isWatchOff: true })
  })
})

describe('register: an approved file that a command changes', () => {
  const BRIEF = '/work/.factory/brief.md'
  const FLOWS = '/work/.factory/design/flows.md'
  const format = (command: string, files: Files) => {
    const [verb, path = ''] = command.split(' ')
    if (verb === 'format') files[path] = `${files[path]}\n`
    if (verb === 'restore') files[path] = '# Brief\n'
    touch(command, files)
  }
  const changed = (file: string, station: string) =>
    `An approved file changed: ${file}. The person's approval of the ${station} no longer holds, and app code is blocked until it does. If a command of yours did it (a formatter or a line-ending fix, say), put the file back exactly as it was, and the approval holds again; don't call the station tool with "revise". If you can't, or it was not you, tell the person, who has to approve the ${station} again. Keep formatters, linters and every other tool off .factory/.`
  const HOLDS =
    'The approved files under .factory/ are as the person approved them again, so the approval holds and app code may be written.'

  test('Claude is told at that command which file, and to put it back', async ($, on) => {
    await session(on, { line: atBuild(), shell: format })

    expect((await write($, '/work/src/a.ts')).result).toBe('ran')
    expect((await bash($, `format ${BRIEF}`)).context).toEqual([
      changed('.factory/brief.md', 'brief'),
    ])
    // Once: the next command has no more to say of it.
    expect((await bash($, 'ls')).context).toBe(undefined)
  })

  test('the write that is refused next says why, and how to mend it', async ($, on) => {
    await session(on, { line: atBuild(), shell: format })
    await bash($, `format ${FLOWS}`)

    const refusal = said(await write($, '/work/src/b.ts'))

    expect(refusal).toMatch(/^The factory line is at Design\./)
    expect(refusal).toContain(
      'The person had approved the design, but .factory/design/flows.md changed after that.',
    )
    expect(refusal).toContain('put it back exactly as it was')
    expect(refusal).toContain(`don't call the station tool with "revise"`)
  })

  test('putting it back brings the approval back, and Claude is told', async ($, on) => {
    const { files } = await session(on, { line: atBuild(), shell: format })

    await bash($, `format ${BRIEF}`)
    expect(said(await write($, '/work/src/b.ts'))).toMatch(/at Brief/)
    expect((await bash($, `restore ${BRIEF}`)).context).toEqual([HOLDS])
    expect(files[BRIEF]).toBe('# Brief\n')
    expect((await write($, '/work/src/b.ts')).result).toBe('ran')
    // And app files made while it was blocked are no strays later.
    await bash($, `format ${BRIEF}`)
    expect((await bash($, 'add /work/src/c.ts')).context).toEqual([
      strayNote('src/c.ts', 'Brief'),
    ])
  })

  test('put back by Write, that call’s own result says that it holds', async ($, on) => {
    await session(on, {
      line: atBuild(),
      shell: format,
      writes: (path, files) => {
        files[path] = '# Brief\n'
      },
    })

    await bash($, `format ${BRIEF}`)
    expect((await write($, BRIEF)).context).toEqual([HOLDS])
    // Said once, and app code goes on.
    expect((await bash($, 'ls')).context).toBe(undefined)
    expect((await write($, '/work/src/b.ts')).result).toBe('ran')
  })

  test('a write there that puts nothing back says nothing', async ($, on) => {
    await session(on, { line: atDesign(), shell: format })

    expect((await write($, '/work/.factory/design/flows.md')).context).toBe(undefined)
  })

  test('a file added to or taken from the approved design is named too', async ($, on) => {
    await session(on, { line: atBuild(), shell: format })

    expect((await bash($, 'add /work/.factory/design/screens/new.html')).context).toEqual([
      changed('.factory/design/screens/new.html', 'design'),
    ])
  })

  test('several at once are all named, in a sentence that fits them', async ($, on) => {
    await session(on, {
      line: atBuild(),
      shell: (_command, files) => {
        files[BRIEF] += '\n'
        files[FLOWS] += '\n'
      },
    })

    const [note] = (await bash($, 'npx prettier --write .')).context!

    expect(note).toMatch(
      /^Approved files changed: \.factory\/brief\.md, \.factory\/design\/flows\.md\. The person's approval of the brief no longer holds/,
    )
    expect(note).toContain('put the files back exactly as they were')

    const refusal = said(await write($, '/work/src/b.ts'))

    expect(refusal).toContain(
      'but .factory/brief.md, .factory/design/flows.md changed after that. If a command of yours changed them, put them back exactly as they were, and the approval holds again',
    )
  })

  const AT_DESIGN =
    'An approved file changed: .factory/brief.md. The person\'s approval of the brief no longer holds. If a command of yours did it (a formatter or a line-ending fix, say), put the file back exactly as it was, and the approval holds again; don\'t call the station tool with "revise". If you can\'t, or it was not you, tell the person, who has to approve the brief again. Keep formatters, linters and every other tool off .factory/.'
  const BRIEF_HOLDS =
    'The brief is as the person approved it again, so that approval holds. The design still waits for their approval, and app code with it.'
  /** The app files the project's baseline has, which are no strays. */
  const inBaseline = (kept: Map<string, unknown>) =>
    Object.keys(
      ([...kept].find(([key]) => key.startsWith('baseline:'))?.[1] ?? {}) as object,
    )

  test('at Design the approved brief is watched the same, with no word on app code', async ($, on) => {
    await session(on, { line: atDesign(), shell: format })

    expect((await bash($, `format ${BRIEF}`)).context).toEqual([AT_DESIGN])
  })

  test('at Design, put back by a command: the brief holds, and an early app file is a stray still', async ($, on) => {
    const { kept } = await session(on, { line: atDesign(), shell: format })

    expect((await bash($, 'add /work/src/app.ts')).context).toEqual([
      strayNote('src/app.ts'),
    ])
    await bash($, `format ${BRIEF}`)
    expect((await bash($, `restore ${BRIEF}`)).context).toEqual([BRIEF_HOLDS])
    expect(said(await write($, '/work/src/b.ts'))).toMatch(/at Design/)
    // Neither forgotten nor taken for what was there before.
    expect(inBaseline(kept)).not.toContain('src/app.ts')
    expect((await bash($, 'add /work/src/c.ts')).context).toEqual([
      strayNote('src/c.ts'),
    ])
    expect(inBaseline(kept)).not.toContain('src/app.ts')
  })

  test('at Design, put back by an edit: the same', async ($, on) => {
    const { kept } = await session(on, {
      line: atDesign(),
      shell: format,
      writes: (path, files) => {
        files[path] = '# Brief\n'
      },
    })

    await bash($, 'add /work/src/app.ts')
    await bash($, `format ${BRIEF}`)
    expect((await write($, BRIEF)).context).toEqual([BRIEF_HOLDS])
    expect([...kept.keys()].some(key => key.startsWith('baseline:'))).toBe(true)
    expect(inBaseline(kept)).not.toContain('src/app.ts')
  })

  test('what no result showed is told as the turn ends, once', async ($, on) => {
    const { files } = await session(on, { line: atBuild(), shell: format })
    const { appended } = mock.session(on)

    await startTurn($)
    files[FLOWS] += '\n'
    await endTurn($)
    await endTurn($)

    expect(textsOf(appended())).toEqual([
      changed('.factory/design/flows.md', 'design'),
    ])
  })

  test('a command cut short has it told as the turn ends', async ($, on) => {
    await session(on, {
      line: atBuild(),
      shell: (command, all) => {
        format(command, all)
        throw new Error('aborted')
      },
    })
    const { appended } = mock.session(on)

    await bash($, `format ${BRIEF}`).catch(() => undefined)
    await endTurn($)

    expect(textsOf(appended())).toEqual([changed('.factory/brief.md', 'brief')])
  })

  test('a change from before this session is not put down to a command', async ($, on) => {
    const { files } = await projectAt(atBuild())
    const { appended } = mock.session(on)

    files[BRIEF] += '\n'
    await session(on, { line: atBuild(), files, shell: format })
    await startTurn($)

    expect((await bash($, 'ls')).context).toBe(undefined)
    await endTurn($)
    expect(textsOf(appended())).toEqual([])
  })

  test('an approval the person gives anew is no news', async ($, on) => {
    const { files, kept } = await session(on, { line: atBuild(), shell: format })

    await bash($, `format ${BRIEF}`)
    // As /factory approve leaves it: the record is of the files as they are.
    const again = await projectAt(atBuild(), {
      [BRIEF]: files[BRIEF]!,
      [FLOWS]: files[FLOWS]!,
    })
    for (const [key, value] of Object.entries(again.store)) {
      if (key.startsWith('approvals:')) kept.set(key, value)
    }

    expect((await bash($, 'ls')).context).toBe(undefined)
    expect((await bash($, `format ${BRIEF}`)).context).toEqual([
      changed('.factory/brief.md', 'brief'),
    ])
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

  /** The project moved to `/work/pkg`, its own copies as `more` has them. */
  async function inFolder(folder: string, more: Files = {}) {
    const { files, store } = await projectAt(atBrief())
    const moved: Files = { ...git, ...more }
    for (const [path, text] of Object.entries(files)) {
      moved[path.replace('/work', folder)] = text
    }
    return { files: moved, store: { [`line:${folder}`]: store['line:/work'] } }
  }

  test('entered from a subfolder, it is that folder still', async ($, on) => {
    await session(on, {
      ...(await inFolder('/work/pkg', { [`${COPY}/pkg/a`]: '' })),
      root: '/work/pkg',
    })

    expect(said(await write($, '/work/pkg/src/a.ts'))).toMatch(/at Brief/)
    await enter($)
    expect(said(await write($, `${COPY}/pkg/src/a.ts`))).toMatch(/at Brief/)
    expect(said(await write($, '/work/pkg/src/a.ts'))).toMatch(/at Brief/)
    expect((await write($, `${COPY}/other/a.ts`)).result).toBe('ran')
  })

  test('where the subfolder is not in the copy, all of it is guarded', async ($, on) => {
    await session(on, {
      ...(await inFolder('/work/pkg', { [`${COPY}/a`]: '' })),
      root: '/work/pkg',
    })

    await enter($)
    expect(said(await write($, `${COPY}/other/a.ts`))).toMatch(/at Brief/)
  })

  const INNER = '/work/pkg/inner'
  const elsewhere: [string, World][] = [
    // A nested repository or a submodule, whose own worktree has a pkg/ too.
    [
      'a nested repository',
      { git: { '/work': '/work', [INNER]: INNER, '/in-copy': INNER } },
    ],
    [
      'a worktree of a bare repository',
      { git: { '/work': '/bare', '/in-copy': '/bare' } },
    ],
    ['a copy a hook made', { git: { '/work': '/work' } }],
  ]
  for (const [what, world] of elsewhere) {
    test(`${what} keeps the line`, async ($, on) => {
      await session(on, {
        ...(await inFolder('/work/pkg', { '/in-copy/pkg/a': '' })),
        root: '/work/pkg',
        enters: '/in-copy',
        ...world,
      })

      await enter($)
      expect(said(await write($, '/in-copy/pkg/src/a.ts'))).toMatch(/at Brief/)
      const other = await write($, '/in-copy/src/a.ts')
      // Another repository's folder of the same name is not the line's.
      if (what === 'a nested repository') expect(said(other)).toMatch(/at Brief/)
      else expect(other.result).toBe('ran')
    })
  }

  const moving = { git: { '/work': '/work' }, enters: '/in-copy' }

  test('a move that is still being made is guarded as the line', async ($, on) => {
    let during: Awaited<ReturnType<typeof write>> | undefined
    await session(on, {
      line: atBrief(),
      files: { '/in-copy/a': '' },
      ...moving,
      asItMoves: async () => {
        during = await write($, '/in-copy/src/a.ts')
      },
    })

    await enter($)
    expect(said(during!)).toMatch(/at Brief/)
  })

  test('what git says later changes nothing', async ($, on) => {
    const known: Record<string, string> = { '/work': '/work', [COPY]: '/work' }
    await session(on, {
      line: atBrief(),
      files: { ...git, [`${COPY}/a`]: '' },
      git: known,
      root: COPY,
    })

    await startTurn($)
    known[COPY] = COPY
    expect(said(await write($, `${COPY}/src/a.ts`))).toMatch(/at Brief/)
  })

  test('leaving it, or a move of the person’s, is looked up afresh', async ($, on) => {
    const { moveTo } = await session(on, {
      ...(await inFolder('/work/pkg', { [`${COPY}/pkg/a`]: '', '/free/a': '' })),
      root: '/work/pkg',
    })

    await enter($)
    await write($, `${COPY}/pkg/a`)
    await $.tool.call({ tool: 'ExitWorktree', action: 'keep' })
    expect(said(await write($, '/work/pkg/a.ts'))).toMatch(/at Brief/)
    moveTo('/free')
    expect((await write($, '/free/a.ts')).result).toBe('ran')
    // Not the move that was left: this folder has a line of its own, or none.
    moveTo(COPY)
    expect((await write($, `${COPY}/other/a.ts`)).result).toBe('ran')
    expect((await write($, `${COPY}/pkg/a.ts`)).result).toBe('ran')
  })

  test('a resumed session is where Claude moved it, by its own id', async ($, on) => {
    const held = (id: string) => ({
      [`session:${id}`]: {
        at: '/in-copy',
        place: { root: '/in-copy', home: '/work', isWorktree: true },
      },
    })
    const { store } = await projectAt(atBrief())
    const { moveTo } = await session(on, {
      line: atBrief(),
      files: { '/in-copy/a': '' },
      store: { ...store, ...held('s1') },
      git: { '/work': '/work' },
    })

    // The start may come before the session is back in its worktree.
    await startSession($)
    moveTo('/in-copy')
    expect(said(await write($, '/in-copy/src/a.ts'))).toMatch(/at Brief/)
  })

  test('another session’s move is not this one’s', async ($, on) => {
    await session(on, {
      line: atBrief(),
      files: { '/in-copy/a': '' },
      store: {
        'session:s2': {
          at: '/in-copy',
          place: { root: '/in-copy', home: '/work', isWorktree: true },
        },
      },
      git: { '/work': '/work' },
      root: '/in-copy',
    })

    expect((await write($, '/in-copy/src/a.ts')).result).toBe('ran')
  })

  test('a move is kept in the store under the session’s id', async ($, on) => {
    const { kept } = await session(on, {
      line: atBrief(),
      files: { '/in-copy/a': '' },
      ...moving,
    })

    await enter($)
    expect(kept.get('session:s1')).toEqual({
      at: '/in-copy',
      place: { root: '/in-copy', home: '/work', isWorktree: true },
    })
  })

  test('a store that refuses the move loses nothing', async ($, on) => {
    await session(on, {
      line: atBrief(),
      files: { '/in-copy/a': '' },
      ...moving,
      refuses: /^session:/,
    })

    await enter($)
    expect(said(await write($, '/in-copy/src/a.ts'))).toMatch(/at Brief/)
  })

  test('a move neither the store nor the state takes is still known', async ($, on) => {
    await session(on, {
      line: atBrief(),
      files: { '/in-copy/a': '' },
      ...moving,
      refuses: /^session:/,
    })
    on('state.set', (_$, e, next) =>
      e.key === 'place' ? { deny: 'no' } : next(e),
    )

    await enter($)
    expect(said(await write($, '/in-copy/src/a.ts'))).toMatch(/at Brief/)
    await $.tool.call({ tool: 'ExitWorktree', action: 'keep' })
    expect(said(await write($, '/work/src/a.ts'))).toMatch(/at Brief/)
  })

  test('/clear keeps the worktree’s line, and a later move is fresh', async ($, on) => {
    const { clear, moveTo } = await session(on, {
      line: atBrief(),
      files: { '/in-copy/a': '', '/free/a': '' },
      ...moving,
    })

    await enter($)
    clear()
    expect(said(await write($, '/in-copy/src/a.ts'))).toMatch(/at Brief/)
    moveTo('/free')
    expect((await write($, '/free/a.ts')).result).toBe('ran')
    moveTo('/in-copy')
    expect((await write($, '/in-copy/a.ts')).result).toBe('ran')
  })

  test('the files are taken as they are on arrival', async ($, on) => {
    const { files } = await session(on, {
      line: atBrief(),
      files: { '/in-copy/a': '' },
      ...moving,
    })

    await enter($)
    files['/in-copy/mcp.ts'] = 'x'
    expect((await bash($, 'ls')).context).toEqual([foundNote('mcp.ts', 'Brief')])
  })

  const OWN = `${COPY}/.factory/line.json`

  test('a line only a worktree has holds in every copy, for a session there', async ($, on) => {
    const AGENT = `${COPY}/.claude/worktrees/agent-1`
    const { files, kept, moveTo } = await session(on, {
      files: {
        ...git,
        [OWN]: JSON.stringify(atBrief()),
        '/sibling/a': '',
        '/agent/a': '',
        [`${AGENT}/a`]: '',
        '/else/a': '',
        '/tmp/a': '',
        '/home/me/.claude/a': '',
      },
      git: {
        '/work': '/work',
        [COPY]: '/work',
        '/sibling': '/work',
        '/agent': '/work',
        [AGENT]: '/work',
        '/else': '/else',
      },
    })
    const byAgent = { agentId: 'a1' }

    // Whichever way it is entered, and before Claude can act there.
    await enter($)
    delete files[OWN]
    for (const path of [COPY, '/work', '/sibling']) {
      expect(said(await write($, `${path}/src/a.ts`)), path).toMatch(/at Brief/)
    }
    for (const path of ['/agent', AGENT]) {
      expect(said(await write($, `${path}/src/a.ts`, byAgent)), path).toMatch(
        /at Brief/,
      )
    }
    expect((await write($, `${COPY}/.factory/brief.md`)).result).toBe('ran')
    for (const path of ['/work', '/sibling']) {
      expect(said(await write($, `${path}/.factory/brief.md`)), path).toBe(
        `The factory's files are in ${COPY}/.factory/. Write ${COPY}/.factory/brief.md instead. An agent that may not write there hands the text back to the session that started it.`,
      )
    }
    for (const path of ['/else/a.ts', '/tmp/a.ts', '~/.claude/a.md']) {
      expect((await write($, path)).result, path).toBe('ran')
    }
    expect(kept.has('line:/work')).toBe(false)

    // The main checkout has no line, so a session there is held by none.
    moveTo('/work')
    expect((await write($, '/work/src/a.ts')).result).toBe('ran')
    moveTo(COPY)
    expect(said(await write($, `${COPY}/src/a.ts`))).toMatch(/at Brief/)
  })

  test('where the main checkout has a line a worktree follows that', async ($, on) => {
    const { kept } = await session(on, {
      line: atBuild(),
      files: { ...git, [OWN]: JSON.stringify(atBrief()) },
      root: COPY,
    })

    expect((await write($, `${COPY}/src/a.ts`)).result).toBe('ran')
    expect(kept.has(`line:${COPY}`)).toBe(false)
  })

  test('a store that fails once does not lose the move', async ($, on) => {
    let isLocked = true
    const { files, store } = await projectAt(atBrief())
    const place = { root: '/in-copy', home: '/work', isWorktree: true }
    const kept = new Map<string, unknown>([
      ...Object.entries(store),
      ['session:s1', { at: '/in-copy', place }],
    ])
    filesIn(on, { ...files, '/in-copy/a': '' })
    on('session.root', () => ({ value: '/in-copy' }))
    on('session.cwd', () => ({ value: '/in-copy' }))
    on('session.id', () => ({ value: 's1' }))
    on('vcs.detect', () => null)
    on('store.get', (_$, e) =>
      isLocked && e.key.startsWith('session:')
        ? { deny: 'locked' }
        : { value: kept.get(e.key), version: 1 },
    )
    on('store.keys', () => ({ value: [] }))
    on('store.set', () => ({ value: { isSet: true, version: 2 } }))
    on('tool.call', () => ({ result: 'ran' }))

    expect(said(await write($, '/in-copy/a.ts'))).toMatch(/can't tell which/)
    isLocked = false
    expect(said(await write($, '/in-copy/a.ts'))).toMatch(/at Brief/)
  })

  /** Where git fails the first `times` it is asked of `/broken`. */
  const broken = (times: number): World => {
    const known: Record<string, string> = { '/work': '/work' }
    let left = times
    Object.defineProperty(known, '/broken', {
      enumerable: true,
      get: () => {
        if (left-- > 0) throw new Error('git failed')
        return '/broken'
      },
    })
    return {
      files: { '/broken/a': '', '/in-copy/a': '' },
      git: known,
      root: '/broken',
      enters: '/in-copy',
    }
  }

  test('a move from a folder nothing can tell of blocks too', async ($, on) => {
    const { goTo, moveTo } = await session(on, {
      line: atBrief(),
      ...broken(99),
    })

    await enter($)
    expect(said(await write($, '/in-copy/a.ts'))).toMatch(/can't tell which/)
    // Going on from there tells no more.
    goTo('/in-copy-2')
    await enter($)
    expect(said(await write($, '/in-copy-2/a.ts'))).toMatch(/can't tell which/)
    moveTo('/free')
    expect((await write($, '/free/a.ts')).result).toBe('ran')
  })

  test('with no line anywhere it blocks nothing', async ($, on) => {
    await session(on, broken(99))

    await enter($)
    expect((await write($, '/in-copy/a.ts')).result).toBe('ran')
  })

  test('the folder left is looked up again after the move', async ($, on) => {
    const { files, store } = await projectAt(atBrief())
    const world = broken(1)
    await session(on, {
      ...world,
      files: { ...world.files, '/broken/.factory/line.json': files[LINE]! },
      store: { 'line:/broken': store['line:/work'] },
    })

    await enter($)
    expect(said(await write($, '/in-copy/a.ts'))).toMatch(/at Brief/)
  })

  test('entered with no line, nothing is kept or guarded', async ($, on) => {
    const { kept } = await session(on, { files: { '/in-copy/a': '' }, ...moving })

    await enter($)
    expect((await write($, '/in-copy/src/a.ts')).result).toBe('ran')
    expect([...kept.keys()]).toEqual([])
  })
})

describe('register: the project’s other worktrees', () => {
  const AGENT = '/work/.claude/worktrees/agent-1'

  async function agents(line: Line, main = '/work'): Promise<World> {
    const { files, store } = await projectAt(line)
    const moved: Files = {
      '/work/.git': '',
      [`${AGENT}/pkg/a`]: '',
      '/else/pkg/a': '',
      '/none/pkg/a': '',
    }
    for (const [path, text] of Object.entries(files)) {
      moved[path.replace('/work', '/work/pkg')] = text
    }
    return {
      files: moved,
      store: Object.fromEntries(
        Object.entries(store).map(([key, value]) => [
          key.replace('/work', '/work/pkg'),
          value,
        ]),
      ),
      git: { '/work': main, [AGENT]: main, '/else': '/else' },
      root: '/work/pkg',
    }
  }

  const byAgent = ($: Engine, path: string) => write($, path, { agentId: 'a1' })

  test('app code is refused in one, by its folder there', async ($, on) => {
    await session(on, await agents(atDesign()))

    expect(said(await byAgent($, `${AGENT}/pkg/src/new/a.ts`))).toMatch(
      /at Design/,
    )
    expect(said(await byAgent($, `${AGENT}/pkg/.factory/design/a.md`))).toMatch(
      /Write \/work\/pkg\/\.factory\/design\/a\.md instead/,
    )
    for (const path of [`${AGENT}/other/a.ts`, '/else/pkg/a.ts', '/none/pkg/a.ts']) {
      expect((await byAgent($, path)).result, path).toBe('ran')
    }
  })

  test('so it is where the repository is bare', async ($, on) => {
    await session(on, await agents(atDesign(), '/bare'))

    expect(said(await byAgent($, `${AGENT}/pkg/src/a.ts`))).toMatch(/at Design/)
  })

  // What git answers in a submodule, and with a git folder of its own.
  const apart: [string, string, string, Files][] = [
    [
      'a submodule',
      '/super/vend/lib',
      '/super/.git/modules/vend/lib',
      { '/super/vend/lib/.git': 'gitdir: ../../.git/modules/vend/lib\n' },
    ],
    [
      'a git folder kept elsewhere',
      '/sep',
      '/sepgit',
      { '/sep/.git': 'gitdir: /sepgit\n' },
    ],
  ]
  for (const [what, main, shared, dotGit] of apart) {
    test(`so it is with ${what}`, async ($, on) => {
      const { files, store } = await projectAt(atDesign())
      const moved: Files = {
        ...dotGit,
        '/hand/.git': `gitdir: ${shared}/worktrees/hand\n`,
        [`${shared}/worktrees/hand/commondir`]: '../..\n',
        '/hand/pkg/a': '',
        '/else/.git/HEAD': '',
      }
      for (const [path, text] of Object.entries(files)) {
        moved[path.replace('/work', `${main}/pkg`)] = text
      }
      await session(on, {
        files: moved,
        store: { [`line:${main}/pkg`]: store['line:/work'] },
        git: { [main]: main, '/hand': shared, '/else': '/else' },
        root: `${main}/pkg`,
        enters: '/hand',
      })

      // Its approvals are not in this store, so it is at Brief.
      expect(said(await byAgent($, '/hand/pkg/src/a.ts'))).toMatch(/at Brief/)
      expect((await byAgent($, '/hand/other/a.ts')).result).toBe('ran')
      expect((await byAgent($, '/else/pkg/a.ts')).result).toBe('ran')
      await enter($)
      expect(said(await write($, '/hand/pkg/src/a.ts'))).toMatch(/at Brief/)
      expect((await write($, '/hand/other/a.ts')).result).toBe('ran')
    })
  }

  test('at Build it is written there, and the design is frozen', async ($, on) => {
    await session(on, await agents(atBuild()))

    expect((await byAgent($, `${AGENT}/pkg/src/a.ts`)).result).toBe('ran')
    expect(said(await byAgent($, `${AGENT}/pkg/.factory/design/a.md`))).toMatch(
      /frozen/,
    )
  })

  test('without a line git is not asked', async ($, on) => {
    const { asked } = await session(on, {
      files: { '/else/a': '' },
      git: { '/else': '/else' },
    })

    expect((await write($, '/else/a.ts')).result).toBe('ran')
    expect(asked.includes('/else')).toBe(false)
  })
})

describe('register: copies seen from the main checkout', () => {
  const AT_BRIEF =
    'The factory line is at Brief. App code starts once the person approves the brief and then the design, each with /factory approve. Until then, write only under .factory/.'
  const AT_DESIGN =
    'The factory line is at Design. App code starts once the person approves the design with /factory approve. Until then, write only under .factory/.'
  const LINE_FILE =
    ".factory/line.json is the factory's own file. Only the factory moves the line."
  const BRIEF_FROZEN =
    'The brief is approved and frozen. The person can reopen it with /factory back brief.'
  const DESIGN_FROZEN =
    'The design is approved and frozen. The person can reopen it with /factory back design.'

  for (const folder of ['', '/pkg']) {
    const home = `/work${folder}`
    const NESTED = `${home}/.claude/worktrees/agent-1`
    const INNER = `${home}/.factory/wt`
    const VENDOR = `${home}/vendor/lib`
    const where = folder === '' ? 'the repository root' : 'a subfolder'
    const redirect = (path: string) =>
      `The factory's files are in ${home}/.factory/. Write ${home}/${path} instead. An agent that may not write there hands the text back to the session that started it.`

    const at = async (on: On, line: Line) => {
      const { files, store } = await projectAt(line)
      const rehomed = (key: string) => key.replace('/work', home)
      const moved = <T>(from: Record<string, T>) =>
        Object.fromEntries(
          Object.entries(from).map(([key, value]) => [rehomed(key), value]),
        )

      return session(on, {
        files: {
          ...moved(files),
          '/work/.git/HEAD': '',
          [`${home}/src/deep/a`]: '',
          ...Object.fromEntries(
            [NESTED, INNER, '/beside'].flatMap(top => [
              [`${top}/.git`, ''],
              [`${top}${folder}/a`, ''],
            ]),
          ),
          [`${VENDOR}/.git/HEAD`]: '',
        },
        store: moved(store),
        git: {
          '/work': '/work',
          [NESTED]: '/work',
          [INNER]: '/work',
          '/beside': '/work',
          [VENDOR]: VENDOR,
        },
        root: home,
      })
    }
    const told = async ($: Engine, path: string) =>
      said(await write($, path, { agentId: 'a1' }))

    test(`at Brief, the line at ${where}`, async ($, on) => {
      await at(on, atBrief())

      for (const top of [NESTED, INNER, '/beside']) {
        const project = `${top}${folder}`
        const expected = {
          '.factory/notes.md': redirect('.factory/notes.md'),
          '.factory/brief.md': redirect('.factory/brief.md'),
          '.factory/line.json': LINE_FILE,
          'src/a.ts': AT_BRIEF,
        }
        for (const [path, text] of Object.entries(expected)) {
          expect(await told($, `${project}/${path}`), `${top} ${path}`).toBe(text)
        }
      }
    })

    test(`at Design, the line at ${where}`, async ($, on) => {
      await at(on, atDesign())

      for (const top of [NESTED, INNER, '/beside']) {
        const project = `${top}${folder}`
        const expected = {
          '.factory/design/x.md': redirect('.factory/design/x.md'),
          '.factory/brief.md': BRIEF_FROZEN,
          '.factory/line.json': LINE_FILE,
          'src/a.ts': AT_DESIGN,
        }
        for (const [path, text] of Object.entries(expected)) {
          expect(await told($, `${project}/${path}`), `${top} ${path}`).toBe(text)
        }
      }
    })

    test(`at Build, the line at ${where}`, async ($, on) => {
      await at(on, atBuild())

      for (const top of [NESTED, '/beside']) {
        const project = `${top}${folder}`
        const expected = {
          '.factory/design/x.md': DESIGN_FROZEN,
          '.factory/brief.md': BRIEF_FROZEN,
          '.factory/line.json': LINE_FILE,
        }
        for (const [path, text] of Object.entries(expected)) {
          expect(await told($, `${project}/${path}`), `${top} ${path}`).toBe(text)
        }
        for (const path of ['src/a.ts', '.factory/notes.md']) {
          const { result } = await write($, `${project}/${path}`)
          expect(result, `${top} ${path}`).toBe('ran')
        }
      }
    })

    test(`another repository inside stays the project’s, the line at ${where}`, async ($, on) => {
      await at(on, atBrief())

      for (const path of ['src/a.ts', '.factory/notes.md', '.factory/line.json']) {
        expect(await told($, `${VENDOR}/${path}`), path).toBe(AT_BRIEF)
      }
    })

    test(`a worktree the session is in, the line at ${where}`, async ($, on) => {
      const { moveTo } = await at(on, atDesign())
      moveTo(`${NESTED}${folder}`)

      expect(said(await write($, '.factory/design/x.md'))).toBe(
        `The factory's files are in ${home}/.factory/. Write ${home}/.factory/design/x.md instead. If this session may not write there, leave the worktree first with ExitWorktree.`,
      )
      expect(said(await write($, '.factory/brief.md'))).toBe(BRIEF_FROZEN)
      expect(said(await write($, 'src/a.ts'))).toBe(AT_DESIGN)
      expect((await write($, `${home}/.factory/design/x.md`)).result).toBe('ran')
    })
  }

  test('what is outside the project in a nested copy is free', async ($, on) => {
    const NESTED = '/work/pkg/.claude/worktrees/agent-1'
    const { files, store } = await projectAt(atBrief())
    await session(on, {
      files: {
        '/work/pkg/.factory/line.json': files[LINE]!,
        '/work/.git/HEAD': '',
        [`${NESTED}/other/a`]: '',
      },
      store: { 'line:/work/pkg': store['line:/work'] },
      git: { '/work': '/work', [NESTED]: '/work' },
      root: '/work/pkg',
      disk: { links: { '/work/pkg/.factory/out': `${NESTED}/other` } },
    })

    expect((await write($, `${NESTED}/other/b.ts`)).result).toBe('ran')
    // Not by a link under .factory/, which may lead nowhere else.
    expect(said(await write($, '.factory/out/b.ts'))).toBe(AT_BRIEF)
    expect(said(await write($, `${NESTED}/pkg/b.ts`))).toBe(AT_BRIEF)
  })

  test('git is asked only where a copy would be judged otherwise', async ($, on) => {
    const deep = { '/work/.git/HEAD': '', '/work/src/deep/a': '' }
    const brief = await session(on, { line: atBrief(), files: deep })

    await write($, 'src/deep/b.ts')
    await write($, '.factory/notes.md')
    expect(brief.asked.includes('/work/src/deep')).toBe(false)
    expect(brief.asked.includes('/work/.factory')).toBe(false)
  })

  test('nor is it for app code at Build', async ($, on) => {
    const deep = { '/work/src/deep/a': '' }
    const { asked } = await session(on, { line: atBuild(), files: deep })

    expect((await write($, 'src/deep/b.ts')).result).toBe('ran')
    expect(asked.includes('/work/src/deep')).toBe(false)
  })
})

describe('register: the standing instructions', () => {
  const typed = ($: Engine) =>
    $.prompt.submit({ text: 'hi', wait: false, origin: { kind: 'composer' } })
  const entered = (_$: unknown, e: { text: string; context?: readonly string[] }) =>
    ({ text: e.text, context: e.context })

  test('ride on a prompt while there is a line', async ($, on) => {
    await session(on, { line: atDesign() })
    on('prompt.submit', entered)

    const { context } = await typed($)
    expect(context).toHaveLength(1)
    expect(context?.[0]).toMatch(/at Design.*Only the person approves/s)
  })

  test('without a line a prompt is left as it is', async ($, on) => {
    await session(on)
    on('prompt.submit', entered)

    expect((await typed($)).context).toBeUndefined()
  })

  test('failing to read the project never holds a prompt back', async ($, on) => {
    on('session.root', () => {
      throw new Error('no root')
    })
    on('prompt.submit', entered)

    expect((await typed($)).text).toBe('hi')
  })
})

describe('register: when the factory itself fails', () => {
  test('/factory says so, and does nothing', async ($, on) => {
    on('env.get', () => {
      throw new Error('no env')
    })

    expect(
      (
        await $.command.run({
          command: 'factory',
          args: 'approve',
          origin: { kind: 'sdk' },
          presentation: { isFullscreen: false, columns: 80 },
        })
      ).text,
    ).toMatch(/could not/)
  })
})

describe('register: the row of a critique', () => {
  const row = (isExpanded?: boolean) => ({
    component: 'ToolUse' as const,
    surface: 'terminal' as const,
    requestId: 'c1',
    viewport: { columns: 100, rows: 40 },
    props: {
      tool_use_id: 'c1',
      tool: 'mcp__factory__station',
      input: { action: 'critique', critique: { scores: {}, findings: [] } },
      isRunning: false,
      isErrored: false,
      isInterrupted: false,
      ...(isExpanded !== undefined && { isExpanded }),
    },
  })

  test('says that it is one, and shows its data only where all is shown', async ($, on) => {
    const drawn: unknown[] = []
    on('ui.render', { component: 'ToolUse' }, (_$, e) => {
      drawn.push(e.props.input)
      return { type: 'Text', props: {}, children: ['row'] }
    })

    await $.ui.render(row())
    await $.ui.render(row(true))
    expect(drawn).toEqual([{ action: 'critique' }, row().props.input])
  })
})
