import type { EngineInterface, FsStat, PluginState } from 'claude-code'

import type { Place } from '../../types'

export type { Place }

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

/** The text the factory last wrote to `line.json`: the line itself. */
export const lineKey = (home: string) => `line:${home}`

/** A change of the person's own that is not checked yet, or not fit. */
export const triedKey = (home: string) => `tried:${home}`

/** The last critique of the line's design. */
export const critiqueKey = (home: string) => `critique:${home}`

/** Set where a line is ended and its `line.json` may be there still. */
export const endedKey = (home: string) => `ended:${home}`

export const lineFile = (folder: string) => `${folder}/.factory/line.json`

/** One copy of a repository, and what git calls its main one. */
type Copy = { top: string; main: string }

/** The copy of a repository `path` is in. */
export async function copyAt(
  $: EngineInterface,
  path: string,
): Promise<Copy | null> {
  const copy = await $.vcs.detect({ path })

  if (!copy?.mainRoot) return null

  return {
    top: await realOf($, copy.root),
    main: await realOf($, copy.mainRoot),
  }
}

/** The git folder the copies of a repository share, as this copy's `.git` says. */
async function gitFolderOf(
  $: EngineInterface,
  top: string,
): Promise<string | null> {
  const dotGit = `${top}/.git`
  const found = await statOf($, dotGit)

  if (found?.kind === 'dir') return realOf($, dotGit)
  if (!found) return null

  const named = /^gitdir: (.+?)\s*$/.exec(await $.fs.read(dotGit))?.[1]

  if (named === undefined) return null

  const folder = resolved(slashed(named), top)
  const common = `${folder}/commondir`
  // Only a worktree's folder has this, with where the shared one is.
  const shared = (await statOf($, common)) ? await $.fs.read(common) : '.'

  return realOf($, resolved(slashed(shared.trim()), folder))
}

/**
 * Whether two copies are of one repository. The main copy of a submodule, or
 * of one whose git folder is elsewhere, answers another `main` than its
 * worktrees do, so there the git folder tells.
 */
export async function isSameRepository(
  $: EngineInterface,
  one: Copy,
  other: Copy,
): Promise<boolean> {
  if (one.main === other.main) return true

  const folder = await gitFolderOf($, one.top)

  return folder !== null && folder === (await gitFolderOf($, other.top))
}

/** The place at `root` as git has it. */
async function lookedUp($: EngineInterface, root: string): Promise<Place> {
  const real = await realOf($, root)
  const copy = await copyAt($, root)

  // A bare repository has no main checkout to keep the line in.
  if (
    !copy ||
    copy.top === copy.main ||
    !(await $.fs.exists(`${copy.main}/.git`))
  ) {
    return { root, home: real, isWorktree: false }
  }

  const inside = within(real, copy.top) ?? ''

  return {
    root: under(copy.top, inside),
    home: under(copy.main, inside),
    isWorktree: true,
  }
}

type Held = PluginState['factory']['place']

const SESSION = 'session:'

/** The place a session has been moved to, for when it is resumed. */
const sessionKey = (id: string) => SESSION + id

const isHeld = (value: unknown): value is Held => {
  const held = value as Partial<Held> | null | undefined

  return (
    typeof held?.at === 'string' &&
    typeof held.place?.root === 'string' &&
    typeof held.place.home === 'string' &&
    typeof held.place.isWorktree === 'boolean'
  )
}

/**
 * The place this process holds. `/clear` empties the state and changes the
 * session's id, and a full store takes neither; the state is for a reload of
 * this code, and the store for a resume.
 */
let carried: Held | undefined

async function hold($: EngineInterface, held: Held): Promise<void> {
  carried = held
  await $.state
    .set({ plugin: 'factory', key: 'place' }, held)
    .catch(() => undefined)
}

/** The stored place where the session is back at it, else the one git has. */
async function found(
  $: EngineInterface,
  at: string,
  held: Held | undefined,
): Promise<Place> {
  const key = sessionKey(await $.session.id())
  let stored: unknown

  try {
    stored = await $.store.get(key)
  } catch {
    // It may say that the session was moved here from another folder.
    return { ...(await lookedUp($, at)), isLost: true }
  }

  if (isHeld(stored)) {
    if (stored.at === at) return stored.place

    // Left, by ExitWorktree or by the person: going back is a new start.
    if (stored.at === held?.at) {
      await $.store.delete(key).catch(() => undefined)
    }
  }

  return lookedUp($, at)
}

/** Where the session is, looked up once for each root it is at. */
async function located($: EngineInterface): Promise<Place> {
  for (;;) {
    // Before the root: a move is marked first and made after.
    const before = carried
    const held =
      before ?? (await $.state.get({ plugin: 'factory', key: 'place' })).value
    const at = await $.session.root()

    if (held?.at === at) {
      carried ??= held

      return held.place
    }

    if (held?.isLeaving) {
      return {
        root: await realOf($, at),
        home: held.place.home,
        isWorktree: true,
      }
    }

    const place = await found($, at, held)

    if (place.isLost) return place

    // Else the session was moved meanwhile.
    if (carried === before) {
      await hold($, { at, place })

      return place
    }
  }
}

/** Whether `folder` has a line, or may have one that cannot be read now. */
async function hasLine($: EngineInterface, folder: string): Promise<boolean> {
  try {
    if ((await $.store.get(lineKey(folder))) !== undefined) return true
    if ((await $.store.get(endedKey(folder))) === true) return false

    const file = await statOf($, lineFile(folder))

    return file !== null && file.kind !== 'dir'
  } catch {
    return true
  }
}

/**
 * Where the session's project is. What git says after the first look changes
 * nothing. A line that only a worktree has, on its own branch say, has its
 * home there: it holds for sessions in that worktree, wherever they write, and
 * not for one in the main checkout.
 */
export async function placeOf($: EngineInterface): Promise<Place> {
  const place = await located($)
  const { root, home, isWorktree, isLost } = place
  const isHomeHere =
    isWorktree &&
    !isLost &&
    !(await hasLine($, home)) &&
    (await hasLine($, root))

  return isHomeHere ? { root, home: root, isWorktree: false } : place
}

/** Keeps a worktree's place for the session to be resumed with. */
export async function keepPlace(
  $: EngineInterface,
  place: Place,
): Promise<void> {
  if (!place.isWorktree || place.isLost) return

  const key = sessionKey(await $.session.id())
  const held: Held = { at: await $.session.root(), place }

  if (JSON.stringify(await $.store.get(key)) !== JSON.stringify(held)) {
    await $.store.set(key, held)
  }
}

/** Forgets the places of sessions whose worktree is gone. */
export async function prunePlaces($: EngineInterface): Promise<void> {
  for (const key of await $.store.keys()) {
    if (!key.startsWith(SESSION)) continue

    const held = await $.store.get(key)

    if (!isHeld(held) || (await statOf($, held.at)) === null) {
      await $.store.delete(key)
    }
  }
}

/** Where `left`'s project is in the copy at `at`: its folder there, or all. */
async function arrivedAt(
  $: EngineInterface,
  left: Place,
  at: string,
): Promise<Place> {
  const top = await realOf($, at)
  const whole = { root: top, home: left.home, isWorktree: top !== left.home }

  try {
    const from = await copyAt($, left.root)
    const inside = from && within(await realOf($, left.root), from.top)

    if (!inside) return whole

    const to = await copyAt($, at)
    // A worktree of another repository, one nested in the project say, has
    // nothing of the project's at that path.
    const isOther =
      to && to.main !== to.top && !(await isSameRepository($, from, to))
    const root = under(top, inside)

    if (isOther || (await statOf($, root))?.kind !== 'dir') return whole

    return { root, home: left.home, isWorktree: root !== left.home }
  } catch {
    return whole
  }
}

/** The place at `from`, looked up again; null where it still can't be told. */
async function lookedUpAgain(
  $: EngineInterface,
  from: string,
): Promise<Place | null> {
  const place = await found($, from, undefined).catch(() => null)

  return place?.isLost ? null : place
}

/** Whether any project has a line, or that cannot be told. */
async function isAnyLine($: EngineInterface): Promise<boolean> {
  try {
    return (await $.store.keys()).some(key => key.startsWith(lineKey('')))
  } catch {
    return true
  }
}

/**
 * Runs what moves the session to a worktree, and keeps the project it was on,
 * where that has a line. Nothing this meets stops the move.
 */
export async function keepThrough<T>(
  $: EngineInterface,
  run: () => Promise<T>,
): Promise<T> {
  const from = await $.session.root()
  const left = await placeOf($).catch(() => null)
  const known = left?.isLost ? null : left
  const stay = carried
  const isOnLine = known !== null && (await hasLine($, known.home))

  if (isOnLine) await hold($, { at: from, place: known, isLeaving: true })

  try {
    return await run()
  } finally {
    await arrive().catch(() => undefined)
  }

  async function arrive() {
    const at = await $.session.root()

    if (at === from) {
      if (isOnLine && stay) await hold($, stay)

      return
    }

    if (known && !isOnLine) return

    // One that was not known when the session came to it is not known now.
    const place =
      known ?? (stay?.place.isLost ? null : await lookedUpAgain($, from))

    if (place) {
      if (known || (await hasLine($, place.home))) {
        await hold($, { at, place: await arrivedAt($, place, at) })
      }
    } else if (await isAnyLine($)) {
      const root = await realOf($, at)

      await hold($, {
        at,
        place: { root, home: root, isWorktree: false, isLost: true },
      })
    }
  }
}
