import { mock } from 'claude-code/testing'
import type { On } from 'claude-code'

import type { Line } from '../../types'
import { copyOf, filesIn, versioned } from './files'
import type { Disk, Files } from './files'
import { projectAt } from './lines'

/** A worktree where EnterWorktree puts one. */
export const COPY = '/work/.claude/worktrees/one'

export type World = {
  line?: Line
  files?: Files
  store?: Record<string, unknown>
  disk?: Disk
  cwd?: string
  /** The folder the session is in; `COPY` is a worktree of `/work`. */
  root?: string
  id?: string
  /** The copies git knows, each with its main; may be changed as it goes. */
  git?: Record<string, string>
  /** Where EnterWorktree puts the session. */
  enters?: string
  env?: Record<string, string>
  /** The store keys no write is taken for. */
  refuses?: RegExp
  /** Whether a write of this store key finds the key moved meanwhile. */
  misses?: (key: string) => boolean
  /** Whether the store can't be read now. */
  isLocked?: () => boolean
  /** What happens while EnterWorktree runs, the session already moved. */
  asItMoves?: () => Promise<unknown>
  /** What a command does to the files. */
  shell?: (command: string, files: Files) => unknown
  /** What an editing tool does to them, which else it leaves as they are. */
  writes?: (path: string, files: Files) => unknown
}

/** A session in `/work` whose tools answer `ran` and write only by `shell`. */
export async function session(
  on: On,
  {
    line,
    files,
    store,
    disk,
    cwd,
    root = '/work',
    id = 's1',
    git = { '/work': '/work', '/alias': '/work', [COPY]: '/work' },
    enters = COPY,
    env,
    refuses,
    misses,
    isLocked,
    asItMoves,
    shell,
    writes,
  }: World = {},
) {
  const project = line ? await projectAt(line) : { files: {}, store: {} }
  const all: Files = Object.assign(project.files, files)
  const ran: string[] = []
  const tools: { name: string; inputSchema?: unknown; isDeferred?: boolean }[] = []
  const commands: { name: string; immediate?: true }[] = []
  const reads: string[] = []
  let at = root

  filesIn(on, all, disk, reads)
  const kept = new Map(Object.entries({ ...project.store, ...store }))
  const asked: string[] = []
  const held = versioned(kept)
  on('store.get', (_$, e) =>
    isLocked?.()
      ? { deny: 'locked' }
      : e.isVersioned ? held.read(e.key) : { value: kept.get(e.key) },
  )
  on('store.set', (_$, e) =>
    refuses?.test(e.key)
      ? { deny: 'full' }
      : misses?.(e.key)
        ? { value: { isSet: false, version: 9 } }
        : { value: held.write(e.key, e.value, e) },
  )
  on('store.delete', (_$, e) => {
    kept.delete(e.key)
    return { value: undefined }
  })
  on('store.keys', () => ({ value: [...kept.keys()] }))
  mock.env(on, { HOME: '/home/me', ...env })
  on('session.root', () => ({ value: at }))
  on('session.cwd', () => ({ value: cwd ?? at }))
  let isCleared = false
  let target = enters
  on('session.id', () => ({ value: isCleared ? 'cleared' : id }))
  on('state.get', (_$, e, next) =>
    isCleared && e.key === 'place'
      ? { value: { value: undefined, version: 0 } }
      : next(e),
  )
  on('vcs.detect', (_$, e) => {
    asked.push(e.path)
    return copyOf(git, e.path)
  })
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => {
    commands.push(e)
    return { value: { command: e.name } }
  })
  on('tool.register', (_$, e) => {
    tools.push(e)
    return { value: { tool: `mcp__factory__${e.name}` } }
  })
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('tool.call', async (_$, e) => {
    ran.push(e.tool)
    if (e.tool === 'EnterWorktree') {
      at = target
      await asItMoves?.()
    }
    if (e.tool === 'ExitWorktree') at = root
    if (e.tool === 'Bash' || e.tool === 'PowerShell' || e.tool === 'Monitor') {
      await shell?.(String(e.command), all)
    }
    if (e.tool === 'Write' || e.tool === 'Edit') {
      await writes?.(String(e.file_path), all)
    }

    return { result: 'ran' }
  })

  return {
    files: all,
    ran,
    /** The tools the mod registered. */
    tools,
    commands,
    /** Each file read as text. */
    reads,
    kept,
    versionOf: (key: string) => held.read(key).version,
    /** Writes a store key as another session does: its version moves. */
    writeKept: (key: string, value: unknown) => held.write(key, value),
    /** The paths git was asked of. */
    asked,
    /** Puts the session in another folder, as the person's own move does. */
    moveTo: (folder: string) => {
      at = folder
    },
    /** Where the next EnterWorktree puts it. */
    goTo: (folder: string) => {
      target = folder
    },
    /** What /clear does: another id, no state, and no session.start. */
    clear: () => {
      isCleared = true
    },
  }
}
