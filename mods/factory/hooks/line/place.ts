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

type Copy = { top: string; main: string }

/** The copy of a repository `path` is in; `main` is the folder all share. */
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

/** Tries at writing what other calls write too. */
const MOST_TRIES = 20

/** The place a session has been moved to, for when it is resumed. */
const sessionKey = (id: string) => `session:${id}`

/**
 * A move neither the state nor the store took: from which root, and to which
 * once that is known. Only this process can still tell of it.
 */
let lost: { from: string; to?: string; home: string } | null = null

const isLostAt = (at: string) =>
  lost !== null && (lost.to === undefined ? at !== lost.from : at === lost.to)

const isHeld = (value: unknown): value is Held => {
  const held = value as Partial<Held> | null | undefined

  return (
    typeof held?.at === 'string' &&
    typeof held.place?.root === 'string' &&
    typeof held.place.home === 'string' &&
    typeof held.place.isWorktree === 'boolean'
  )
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

    // Left by another way than Claude's: going back there is a new start.
    if (stored.at === held?.at) {
      await $.store.delete(key).catch(() => undefined)
    }
  }

  return lookedUp($, at)
}

/**
 * Where the session's project is. It is looked up once for each root the
 * session is at: what git says after that changes nothing.
 */
export async function placeOf($: EngineInterface): Promise<Place> {
  for (let tries = 1; ; tries++) {
    // Before the root: a move is marked first and made after.
    const { value: held, version } = await $.state.get({
      plugin: 'factory',
      key: 'place',
    })
    const at = await $.session.root()

    if (isLostAt(at)) {
      const root = await realOf($, at)

      return { root, home: lost!.home, isWorktree: true, isLost: true }
    }

    // Somewhere it can be told again.
    if (lost?.to !== undefined) lost = null
    if (held?.at === at) return held.place

    if (held?.isLeaving) {
      return {
        root: await realOf($, at),
        home: held.place.home,
        isWorktree: true,
      }
    }

    const place = await found($, at, held)

    if (place.isLost) return place

    const isKept = await $.state
      .set(
        { plugin: 'factory', key: 'place' },
        { at, place },
        { ifVersion: version },
      )
      .then(
        ({ isSet }) => isSet,
        // Looked up again at the next call, then.
        () => true,
      )

    if (isKept || tries >= MOST_TRIES) return place
  }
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
    const isOther = to && to.main !== from.main && to.main !== to.top
    const root = under(top, inside)

    if (isOther || (await statOf($, root))?.kind !== 'dir') return whole

    return { root, home: left.home, isWorktree: root !== left.home }
  } catch {
    return whole
  }
}

/**
 * Runs what moves the session to a worktree, and keeps the project it was on,
 * `left`; null where that could not be told, nor then can the project of where
 * it goes. Nothing the keeping meets stops the move or changes its answer.
 */
export async function keepThrough<T>(
  $: EngineInterface,
  left: Place | null,
  run: () => Promise<T>,
): Promise<T> {
  const ref = { plugin: 'factory', key: 'place' } as const
  const from = await $.session.root()
  const home = left?.home ?? from
  const mark = async (held: Held) => {
    try {
      await $.state.set(ref, held)

      return true
    } catch {
      return false
    }
  }
  const arrive = async () => {
    const at = await $.session.root()

    if (at === from) {
      if (left) await mark({ at, place: left })
      lost = null

      return
    }

    if (!left) {
      lost = { from, to: at, home }

      return
    }

    const place = await arrivedAt($, left, at)
    const isHeldNow = await mark({ at, place })
    const isStored = await keepPlace($, place).then(
      () => true,
      () => false,
    )

    lost = isHeldNow || isStored ? null : { from, to: at, home }
  }
  const isMarked =
    left !== null && (await mark({ at: from, place: left, isLeaving: true }))

  // Until it is known where to, for calls made meanwhile.
  if (!isMarked) lost = { from, home }

  try {
    return await run()
  } finally {
    await arrive().catch(() => undefined)
  }
}
