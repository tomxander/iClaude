import type { EngineInterface, FsEntry, ResultOf } from 'claude-code'

import type { Strays } from '../../types'
import { lineFrom, lineText, putBack, readLine, writtenAt } from '../line/keep'
import { TITLES } from '../line/moves'

/** Each file's path from the root, and its `${size}:${mtimeMs}`. */
type Snapshot = Record<string, string>

/** Folders that hold no app code of the project's own, wherever they are. */
const SKIPPED = ['.git', 'node_modules', '.next', 'dist', 'build']

const MOST_FILES = 5000

/** Tries at keeping the strays while other commands keep theirs. */
const MOST_TRIES = 20

/** The most names one note to Claude lists. */
const MOST_NAMED = 20

const PUT_BACK =
  '.factory/line.json was changed by that command and has been put back. Only the factory moves the line.'

const NOT_PUT_BACK =
  '.factory/line.json was changed by that command and could not be put back. Tell the person: only the factory moves the line.'

/**
 * The project's files as they are, or null past 5,000 of them. A link is held
 * and not followed; a folder that cannot be listed is passed over.
 */
export async function snapshot(
  $: EngineInterface,
  root: string,
): Promise<Snapshot | null> {
  const files: [string, string][] = []
  let folders = ['']

  while (folders.length > 0) {
    const listed = await Promise.all(
      folders.map(async (folder): Promise<[string, FsEntry[]]> => [
        folder,
        await $.fs.list(`${root}/${folder}`.replace(/\/$/, '')).catch(() => []),
      ]),
    )
    folders = []

    for (const [folder, entries] of listed) {
      for (const { name, kind, size, mtimeMs } of entries) {
        const path = `${folder}${name}`
        const isSkipped = kind !== 'file' && SKIPPED.includes(name)

        if (isSkipped || path === '.factory') continue
        if (kind === 'dir') folders.push(`${path}/`)
        else files.push([path, `${size}:${mtimeMs}`])
      }
    }

    if (files.length > MOST_FILES) return null
  }

  return Object.fromEntries(files)
}

const printOf = (files: Record<string, string | null>, path: string) =>
  Object.hasOwn(files, path) ? files[path]! : null

/** The files added, changed or removed between two snapshots, sorted. */
export function strayFiles(before: Snapshot, after: Snapshot): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter(path => printOf(before, path) !== printOf(after, path))
    .sort()
}

/**
 * The strays once a command has run: those before it and those it made, each
 * with the fingerprint it was first seen by, less any that is back to it.
 */
export function settledStrays(
  first: Strays['first'],
  before: Snapshot,
  after: Snapshot,
): Strays['first'] {
  const paths = new Set([...Object.keys(first), ...strayFiles(before, after)])

  return Object.fromEntries(
    [...paths]
      .map((path): [string, string | null] => [
        path,
        Object.hasOwn(first, path) ? first[path]! : printOf(before, path),
      ])
      .filter(([path, print]) => printOf(after, path) !== print),
  )
}

/** Keeps what a command left, and answers the strays now standing. */
async function keepStrays(
  $: EngineInterface,
  before: Snapshot | null,
  after: Snapshot | null,
): Promise<Strays['first']> {
  for (let tries = 1; ; tries++) {
    const { value, version } = await $.state.get({
      plugin: 'factory',
      key: 'strays',
    })
    const held = value ?? { first: {}, isWatchOff: false }
    const isWatchOff = before === null || after === null
    const first = isWatchOff
      ? held.first
      : settledStrays(held.first, before, after)
    const strays = { first, isWatchOff }

    if (JSON.stringify(strays) === JSON.stringify(held)) return first

    // Another command may have ended meanwhile: a miss reads what it kept.
    const { isSet } = await $.state.set(
      { plugin: 'factory', key: 'strays' },
      strays,
      tries < MOST_TRIES ? { ifVersion: version } : {},
    )

    if (isSet || tries >= MOST_TRIES) return first
  }
}

const listOf = (paths: string[]) =>
  paths.length > MOST_NAMED
    ? `${paths.slice(0, MOST_NAMED).join(', ')} and ${paths.length - MOST_NAMED} more`
    : paths.join(', ')

/** Undoes what a command did to `line.json`, and says so. */
async function heldLine(
  $: EngineInterface,
  root: string,
  before: string,
  writtenBefore: ReturnType<typeof writtenAt>,
): Promise<string[]> {
  const now = await lineText($, root).catch(() => undefined)
  const written = writtenAt(root)
  // The factory may have moved the line while the command ran.
  const due = written === writtenBefore ? before : written!.text

  if (now === due || due === null) return []

  // A damaged line may be restored from git.
  const isRestored = !lineFrom(before) && !!now && lineFrom(now) !== null

  if (isRestored) return []

  return putBack($, root, due).then(
    () => [PUT_BACK],
    () => [NOT_PUT_BACK],
  )
}

/**
 * Runs a shell command and looks at what it did: `line.json` is put back at
 * every station, and at Brief and Design app files it touched are listed.
 */
export async function watchShell(
  $: EngineInterface,
  run: () => Promise<ResultOf['tool.call']>,
): Promise<ResultOf['tool.call']> {
  const root = await $.session.root()
  const text = await lineText($, root)

  if (text === null) return run()

  const kept = await readLine($, root)
  const written = writtenAt(root)
  const station = kept.kind === 'line' ? kept.line.station : undefined
  const isBlocking = station === 'brief' || station === 'design'
  const before = isBlocking ? await snapshot($, root) : null

  const look = async () => {
    const notes = await heldLine($, root, text, written)

    if (!isBlocking) return notes

    const after = before && (await snapshot($, root))
    const standing = await keepStrays($, before, after)
    const made = strayFiles(before ?? {}, after ?? {}).filter(path =>
      Object.hasOwn(standing, path),
    )

    if (after && made.length > 0) {
      notes.push(
        `These files changed outside .factory/ while the line is at ${TITLES[station]}: ${listOf(made)}. Undo them, or ask the person to run /factory accept.`,
      )
    }

    return notes
  }

  let ran: ResultOf['tool.call']

  try {
    ran = await run()
  } catch (error) {
    // One cut short may have written first.
    await look()
    throw error
  }

  const notes = await look()

  return ran.deny !== undefined || notes.length === 0
    ? ran
    : { ...ran, context: [...(ran.context ?? []), ...notes] }
}
