import type { EngineInterface, FsEntry, ResultOf } from 'claude-code'

import type { Strays } from '../../types'
import { baselineKey, dropBaselines, readLine } from '../line/keep'
import { TITLES } from '../line/moves'
import { placeOf } from '../line/place'
import type { Place } from '../line/place'

/** Each file's path from the folder, and its `${size}:${mtimeMs}`. */
type Snapshot = Record<string, string>

/** One folder of the project as it is; `files` null where it has too many. */
type Seen = { folder: string; prefix: string; files: Snapshot | null }

/** What a watched command is compared with: the files before it ran. */
type Before = { place: Place; seen: Seen[] }

type Ran = ResultOf['tool.call']

const MOST_FILES = 5000

/** The most names one note to Claude lists. */
const MOST_NAMED = 20

/** Tries at writing what other commands write too. */
const MOST_TRIES = 20

/** Never the app's own, wherever they are. */
const NOT_APP = ['.git', 'node_modules']

/** What a build leaves, beside the package it built. */
const BUILT = ['dist', 'build', '.next']

/** What the factory and Claude Code themselves write in the project. */
const NOT_WATCHED = [
  '.factory',
  '.claude/settings.json',
  '.claude/settings.local.json',
  '.claude/worktrees',
]

/**
 * The folder's files as they are, or null past 5,000 of them. A link is held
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
      const isPackage =
        folder === '' || entries.some(({ name }) => name === 'package.json')
      const skipped = isPackage ? [...NOT_APP, ...BUILT] : NOT_APP

      for (const { name, kind, size, mtimeMs } of entries) {
        const path = `${folder}${name}`

        if (kind !== 'file' && skipped.includes(name)) continue
        if (NOT_WATCHED.includes(path)) continue
        if (kind === 'dir') folders.push(`${path}/`)
        else files.push([path, `${size}:${mtimeMs}`])
      }
    }

    if (files.length > MOST_FILES) return null
  }

  return Object.fromEntries(files)
}

const printOf = (files: Snapshot, path: string) =>
  Object.hasOwn(files, path) ? files[path] : undefined

/** The files added, changed or removed between two snapshots, sorted. */
export function strayFiles(before: Snapshot, after: Snapshot): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter(path => printOf(before, path) !== printOf(after, path))
    .sort()
}

/** The project's folders as they are: a worktree, and its main checkout. */
async function look($: EngineInterface, place: Place): Promise<Seen[]> {
  const { root, home, isWorktree } = place
  const folders = isWorktree
    ? [
        { folder: root, prefix: '' },
        { folder: home, prefix: `${home}/` },
      ]
    : [{ folder: home, prefix: '' }]

  return Promise.all(
    folders.map(async each => ({
      ...each,
      files: await snapshot($, each.folder),
    })),
  )
}

/**
 * The files a folder is compared with, `files` themselves where it has no
 * baseline yet; null where they cannot be kept.
 */
async function baselineOf(
  $: EngineInterface,
  { home }: Place,
  folder: string,
  files: Snapshot,
): Promise<Snapshot | null> {
  const key = baselineKey(home, folder)
  const kept = await $.store.get(key)

  if (kept !== undefined) return kept as Snapshot

  try {
    // Another command may have been first, and its baseline is the older.
    const { isSet } = await $.store.set(key, files, { ifVersion: 0 })

    return isSet ? files : ((await $.store.get(key)) as Snapshot)
  } catch {
    return null
  }
}

/** Every difference from the baselines, taking those there are not yet. */
async function straysIn(
  $: EngineInterface,
  place: Place,
  seen: Seen[],
): Promise<Strays> {
  const strays: Strays = { paths: [], isWatchOff: false }

  for (const { folder, prefix, files } of seen) {
    const baseline = files && (await baselineOf($, place, folder, files))

    if (files && baseline) {
      strays.paths.push(
        ...strayFiles(baseline, files).map(path => prefix + path),
      )
    } else {
      strays.isWatchOff = true
    }
  }

  return strays
}

/** Puts the strays where the panes read them. */
async function showStrays($: EngineInterface, strays: Strays): Promise<void> {
  const { value } = await $.state.get({ plugin: 'factory', key: 'strays' })

  if (JSON.stringify(value) !== JSON.stringify(strays)) {
    await $.state.set({ plugin: 'factory', key: 'strays' }, strays)
  }
}

type Watch = { told: string[]; notes: string[] }

/** Writes what `next` makes of the watch's state, and answers what it was. */
async function changeWatch(
  $: EngineInterface,
  next: (held: Watch) => Watch,
): Promise<Watch> {
  for (let tries = 1; ; tries++) {
    const { value, version } = await $.state.get({
      plugin: 'factory',
      key: 'watch',
    })
    const held = value ?? { told: [], notes: [] }
    const changed = next(held)

    if (JSON.stringify(changed) === JSON.stringify(held)) return held

    // Another command may have ended meanwhile: a miss reads what it kept.
    const { isSet } = await $.state.set(
      { plugin: 'factory', key: 'watch' },
      changed,
      tries < MOST_TRIES ? { ifVersion: version } : {},
    )

    if (isSet || tries >= MOST_TRIES) return held
  }
}

/** Takes the baselines there are not yet. */
export async function ensureBaselines(
  $: EngineInterface,
  place: Place,
): Promise<void> {
  const folders = place.isWorktree ? [place.root, place.home] : [place.home]

  for (const folder of folders) {
    const key = baselineKey(place.home, folder)

    if ((await $.store.get(key)) !== undefined) continue

    const files = await snapshot($, folder)

    if (files) await baselineOf($, place, folder, files)
  }
}

/**
 * The app files that differ now from the baseline, read from the disk: what
 * holds an approval back. The panes are shown the same.
 */
export async function freshStrays(
  $: EngineInterface,
  place: Place,
): Promise<Strays> {
  const strays = await straysIn($, place, await look($, place))

  await showStrays($, strays)

  return strays
}

/** Takes the project's files as they are for the app before any code. */
export async function resetBaseline(
  $: EngineInterface,
  place: Place,
): Promise<void> {
  await dropBaselines($, place.home)
  await freshStrays($, place)
  await changeWatch($, () => ({ told: [], notes: [] }))
}

const listOf = (paths: string[]) =>
  paths.length > MOST_NAMED
    ? `${paths.slice(0, MOST_NAMED).join(', ')} and ${paths.length - MOST_NAMED} more`
    : paths.join(', ')

/** The station's title while the line holds app code back, else undefined. */
async function blockedAt(
  $: EngineInterface,
  place: Place,
): Promise<string | undefined> {
  const kept = await readLine($, place)
  const station = kept.kind === 'line' ? kept.line.station : undefined

  return station === 'brief' || station === 'design'
    ? TITLES[station]
    : undefined
}

/**
 * What Claude is to be told of the files as they are: those changed since
 * `before`, by the command that ran, and any other it has not heard of.
 */
async function notesOn(
  $: EngineInterface,
  place: Place,
  before: Seen[],
): Promise<string[]> {
  const station = await blockedAt($, place)

  if (station === undefined) return []

  const seen = await look($, place)
  const strays = await straysIn($, place, seen)
  const changed = seen.flatMap(({ prefix, files }, at) => {
    const was = before[at]?.files

    return was && files ? strayFiles(was, files).map(path => prefix + path) : []
  })
  const made = strays.paths.filter(path => changed.includes(path))

  await showStrays($, strays)

  const { told } = await changeWatch($, held => ({
    ...held,
    told: strays.paths,
  }))
  const found = strays.paths.filter(
    path => !made.includes(path) && !told.includes(path),
  )
  const notes: string[] = []

  if (made.length > 0) {
    notes.push(
      `These files changed outside .factory/ while the line is at ${station}: ${listOf(made)}. Undo them, or ask the person to run /factory accept.`,
    )
  }

  if (found.length > 0) {
    notes.push(
      `These files outside .factory/ have changed since the last check, while the line is at ${station}: ${listOf(found)}. If you changed them, undo them. If not, leave them and tell the person, who can run /factory accept.`,
    )
  }

  return notes
}

async function lookBefore($: EngineInterface): Promise<Before | null> {
  const place = await placeOf($)

  if ((await blockedAt($, place)) === undefined) return null

  const seen = await look($, place)

  // Kept now, so that what the command changes differs from it.
  await straysIn($, place, seen)

  return { place, seen }
}

function holdNotes($: EngineInterface, notes: string[]) {
  return changeWatch($, held => ({ ...held, notes: [...held.notes, ...notes] }))
}

/**
 * Runs a command and, at Brief and Design, tells Claude of the app files it
 * changed. The watch failing never keeps a command from running.
 */
export async function watchCommand(
  $: EngineInterface,
  run: () => Promise<Ran>,
  isCutShort: () => boolean,
): Promise<Ran> {
  const before = await lookBefore($).catch(() => null)

  if (!before) return run()

  const notesNow = () =>
    notesOn($, before.place, before.seen).catch((): string[] => [])
  let ran: Ran

  try {
    ran = await run()
  } catch (error) {
    // One cut short may have written first.
    await holdNotes($, await notesNow()).catch(() => undefined)
    throw error
  }

  const notes = await notesNow()

  // Claude does not read what is added to such a result.
  if (ran.deny !== undefined || isCutShort()) {
    await holdNotes($, notes).catch(() => undefined)

    return ran
  }

  const { notes: held } = await changeWatch($, watch => ({
    ...watch,
    notes: [],
  })).catch(() => ({ notes: [] as string[] }))
  const all = [...held, ...notes]

  return all.length === 0
    ? ran
    : { ...ran, context: [...(ran.context ?? []), ...all] }
}

/**
 * Looks once more as a turn ends, for what no command's result showed: a
 * command still running behind, or another tool that writes files.
 */
export async function watchTurn($: EngineInterface): Promise<void> {
  const place = await placeOf($)
  const notes = await notesOn($, place, [])

  if (notes.length === 0) return

  const content = notes.map(text => ({ type: 'text' as const, text }))
  const isSaid = await $.session.append({ message: { type: 'user', content } }).then(
    ({ deny }) => deny === undefined,
    () => false,
  )

  if (!isSaid) await holdNotes($, notes)
}
