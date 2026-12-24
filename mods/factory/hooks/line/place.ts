import type { EngineInterface, FsStat } from 'claude-code'

/**
 * Where the project is. `home` is its folder in the main checkout, links
 * followed: the line, its approvals and its files are there, whichever copy
 * the session works in. `root` is the folder the session works in; it differs
 * from `home` only in a worktree, or by a link in its spelling.
 */
export type Place = { root: string; home: string; isWorktree: boolean }

const isWindows = (path: string) => /^([A-Za-z]:|\\\\)/.test(path)

/** An absolute path the engine gave, with `/` between its parts. */
export const slashed = (path: string) =>
  isWindows(path) ? path.replaceAll('\\', '/') : path

/**
 * The ways a path may be read: on Windows a backslash separates. Elsewhere it
 * is part of a name, and what it would separate is judged as well.
 */
export function readingsOf(path: string, root: string): string[] {
  const separated = path.replaceAll('\\', '/')

  if (!isWindows(root)) return [...new Set([path, separated])]

  // Git Bash spells C:\work as /c/work.
  return [separated.replace(/^\/([A-Za-z])(?=\/|$)/, '$1:')]
}

/**
 * The absolute path meant from `cwd`, `/` between its parts, with `.` and `..`
 * folded. `path` separates its parts by `/`; `cwd` is as the engine gives it.
 */
export function resolved(path: string, cwd: string): string {
  const base = slashed(cwd)
  const drive = /^[A-Za-z]:/.exec(base)?.[0] ?? ''
  const isAbsolute = path.startsWith('/')
  const hasDrive = drive !== '' && /^[A-Za-z]:/.test(path)
  const full = hasDrive ? path : isAbsolute ? drive + path : `${base}/${path}`
  const [start] = /^([A-Za-z]:)?/.exec(drive === '' ? '' : full) ?? ['']
  const parts: string[] = []

  for (const part of full.slice(start.length).split('/')) {
    if (part === '..') parts.pop()
    else if (part !== '' && part !== '.') parts.push(part)
  }

  // A network share keeps the two slashes that make it one.
  const lead = isWindows(cwd) && full.startsWith('//') ? '//' : '/'

  return start.toUpperCase() + lead + parts.join('/')
}

/** Where `path` is from `folder`, or null where it is outside it. */
export function within(path: string, folder: string): string | null {
  const base = resolved(slashed(folder), folder).replace(/\/$/, '')
  const full = resolved(slashed(path), folder)

  if (full === base) return ''

  return full.startsWith(`${base}/`) ? full.slice(base.length + 1) : null
}

/** What is at `path`, links followed; null where nothing is. */
export async function statOf(
  $: EngineInterface,
  path: string,
): Promise<FsStat | null> {
  try {
    return await $.fs.stat(path, { resolve: true })
  } catch (error) {
    // ENOTDIR: a folder on the way is a file.
    if (/ failed: (ENOENT|ENOTDIR)$/.test(String(error))) return null

    throw error
  }
}

async function realOf($: EngineInterface, path: string): Promise<string> {
  return slashed((await statOf($, path))?.realPath ?? path)
}

const under = (folder: string, path: string) =>
  path === '' ? folder : `${folder}/${path}`

/** The project folder a session left as it entered the worktree at `top`. */
const movedKey = (top: string) => `moved:${top}`

type Copy = { top: string; main: string }

/** The worktree `root` is in and its main checkout, or null in neither. */
async function worktreeOf(
  $: EngineInterface,
  root: string,
): Promise<Copy | null> {
  const copy = await $.vcs.detect({ path: root })

  if (!copy?.mainRoot) return null

  const top = await realOf($, copy.root)
  const main = await realOf($, copy.mainRoot)

  // A bare repository has no main checkout to keep the line in.
  const hasMain = top !== main && (await $.fs.exists(`${main}/.git`))

  return hasMain ? { top, main } : null
}

export async function placeOf($: EngineInterface): Promise<Place> {
  const root = await $.session.root()
  const real = await realOf($, root)
  const copy = await worktreeOf($, root)

  if (!copy) return { root, home: real, isWorktree: false }

  // A session moved into a worktree is at its top, whichever folder it left.
  const left = real === copy.top ? await $.store.get(movedKey(copy.top)) : null
  const inside =
    (typeof left === 'string' ? within(left, copy.main) : null) ??
    within(real, copy.top) ??
    ''

  return {
    root: under(copy.top, inside),
    home: under(copy.main, inside),
    isWorktree: true,
  }
}

/** Keeps which project a session that has just moved to a worktree is on. */
export async function keepMove(
  $: EngineInterface,
  { home }: Place,
): Promise<void> {
  const root = await $.session.root()
  const copy = await worktreeOf($, root)

  if (!copy || within(home, copy.main) === null) return
  if ((await placeOf($)).home === home) return

  await $.store.set(movedKey(copy.top), home)
}
