import type { EngineInterface, PluginState, ResultOf } from 'claude-code'

import type { Strays } from '../../types'
import {
  baselineFolder,
  baselineKey,
  dropBaselines,
  readLine,
} from '../line/keep'
import { TITLES, isApprovable } from '../line/moves'
import { keepPlace, placeOf, prunePlaces, statOf } from '../line/place'
import type { Place } from '../line/place'
import { watchFrozen } from './frozen'
import type { Lapsed } from './frozen'

/** Each file's path from the folder, and its `${size}:${mtimeMs}`. */
type Snapshot = Record<string, string>

/** One folder of the project as it is; `files` null where it is not listed. */
type Seen = { folder: string; prefix: string; files: Snapshot | null }

/** What a watched command is compared with: the files before it ran. */
type Before = { place: Place; seen: Seen[] }

type Ran = ResultOf['tool.call']

const MOST_FILES = 5000

/** The folders listed at a time. */
const LISTED_AT_ONCE = 32

/** The most names one note to Claude lists. */
const MOST_NAMED = 20

/** Tries at writing what other commands write too. */
const MOST_TRIES = 20

/** Never the app's own, wherever they are. */
const NOT_APP = ['node_modules', '.venv', 'venv', '.claude']

/** What a build leaves, beside the package it built. */
const BUILT = ['dist', 'build', '.next']

/**
 * The folder's files as they are, or null past 5,000 of them. A link is held
 * and not followed; a folder that cannot be listed is passed over.
 */
export async function snapshot(
  $: EngineInterface,
  root: string,
): Promise<Snapshot | null> {
  const files: [string, string][] = []
  const folders = ['']

  while (folders.length > 0) {
    const listed = await Promise.all(
      folders.splice(0, LISTED_AT_ONCE).map(async folder => ({
        folder,
        entries: await $.fs
          .list(`${root}/${folder}`.replace(/\/$/, ''))
          .catch(() => []),
      })),
    )

    for (const { folder, entries } of listed) {
      const isPackage =
        folder === '' || entries.some(({ name }) => name === 'package.json')
      const skipped = isPackage ? [...NOT_APP, ...BUILT] : NOT_APP

      for (const { name, kind, size, mtimeMs } of entries) {
        const path = `${folder}${name}`

        // A worktree or a submodule has a file named .git.
        if (name === '.git') continue
        if (kind !== 'file' && skipped.includes(name)) continue
        if (path === '.factory') continue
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

/** Puts the strays where the panes read them. */
async function showStrays($: EngineInterface, strays: Strays): Promise<void> {
  const { value } = await $.state.get({ plugin: 'factory', key: 'strays' })

  if (JSON.stringify(value) !== JSON.stringify(strays)) {
    await $.state.set({ plugin: 'factory', key: 'strays' }, strays)
  }
}

type Watch = PluginState['factory']['watch']

const NOTHING_HELD: Watch = { told: [], notes: [], off: [], isOffTold: false }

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
    const held = value ?? NOTHING_HELD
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

/** Holds that `folders` are not to be listed again. */
async function stopListing(
  $: EngineInterface,
  folders: string[],
): Promise<void> {
  await changeWatch($, held => ({
    ...held,
    off: [...new Set([...held.off, ...folders])],
  }))
}

const foldersOf = ({ root, home, isWorktree }: Place) =>
  isWorktree
    ? [
        { folder: root, prefix: '' },
        { folder: home, prefix: `${home}/` },
      ]
    : [{ folder: home, prefix: '' }]

/**
 * The project's folders as they are: a worktree, and its main checkout. One
 * found to have too many files is not listed again.
 */
async function look($: EngineInterface, place: Place): Promise<Seen[]> {
  const { off } = await changeWatch($, held => held)
  const seen = await Promise.all(
    foldersOf(place).map(async each => ({
      ...each,
      files: off.includes(each.folder) ? null : await snapshot($, each.folder),
    })),
  )
  const crowded = seen
    .filter(({ folder, files }) => !files && !off.includes(folder))
    .map(({ folder }) => folder)

  await stopListing($, crowded)

  return seen
}

/** Forgets the baselines of folders that are gone, whosever they were. */
async function pruneBaselines($: EngineInterface): Promise<void> {
  for (const key of await $.store.keys()) {
    const folder = baselineFolder(key)

    if (folder !== null && (await statOf($, folder)) === null) {
      await $.store.delete(key)
    }
  }
}

/** The station's title while the line holds app code back, else undefined. */
async function blockedAt(
  $: EngineInterface,
  place: Place,
): Promise<string | undefined> {
  const kept = await readLine($, place)

  return kept.kind === 'line' && isApprovable(kept.line.station)
    ? TITLES[kept.line.station]
    : undefined
}

/** Keeps the files seen as the baselines of the folders that have none. */
async function takeBaselines(
  $: EngineInterface,
  place: Place,
  seen: Seen[],
): Promise<void> {
  const taken: string[] = []
  let isPruned = false

  for (const { folder, files } of seen) {
    const key = baselineKey(place.home, folder)

    if (!files || (await $.store.get(key)) !== undefined) continue

    if (!isPruned) {
      await pruneBaselines($).catch(() => undefined)
      await prunePlaces($).catch(() => undefined)
    }
    isPruned = true

    try {
      // Another command may have been first, and its baseline is the older.
      const { isSet } = await $.store.set(key, files, { ifVersion: 0 })

      if (isSet) taken.push(key)
    } catch {
      // There is no room to keep it.
      await stopListing($, [folder])
    }
  }

  // The person may have approved the design while the files were listed.
  if (taken.length > 0 && (await blockedAt($, place)) === undefined) {
    for (const key of taken) await $.store.delete(key)
  }
}

/** Takes the baselines there are not yet, listing nothing where there are. */
export async function ensureBaselines(
  $: EngineInterface,
  place: Place,
): Promise<void> {
  for (const { folder } of foldersOf(place)) {
    const key = baselineKey(place.home, folder)

    if ((await $.store.get(key)) === undefined) {
      await takeBaselines($, place, await look($, place))

      return
    }
  }
}

/**
 * Every difference from the baselines there are. Of a folder not listed, the
 * strays known before.
 */
async function straysIn(
  $: EngineInterface,
  place: Place,
  seen: Seen[],
): Promise<Strays> {
  const strays: Strays = { paths: [], isWatchOff: false }
  const { off } = await changeWatch($, held => held)
  const { value: last } = await $.state.get({ plugin: 'factory', key: 'strays' })
  const inHome = (path: string) => path.startsWith(`${place.home}/`)

  for (const { folder, prefix, files } of seen) {
    if (!files || off.includes(folder)) {
      strays.isWatchOff = true
      strays.paths.push(
        ...(last?.paths ?? []).filter(path => inHome(path) === (prefix !== '')),
      )
      continue
    }

    const baseline = await $.store.get(baselineKey(place.home, folder))

    if (baseline !== undefined) {
      strays.paths.push(
        ...strayFiles(baseline as Snapshot, files).map(path => prefix + path),
      )
    }
  }

  return strays
}

/**
 * The app files that differ now from the baseline, read from the disk: what
 * holds an approval back. The panes are shown the same. Folders that had too
 * many files are tried again.
 */
export async function freshStrays(
  $: EngineInterface,
  place: Place,
): Promise<Strays> {
  await changeWatch($, held => ({ ...held, off: [] }))

  const seen = await look($, place)

  await takeBaselines($, place, seen)

  const strays = await straysIn($, place, seen)

  await showStrays($, strays)

  // Going off once more is news again.
  if (!strays.isWatchOff) {
    await changeWatch($, held => ({ ...held, isOffTold: false }))
  }

  return strays
}

/**
 * Takes the project's files as they are for the app before any code. The line
 * is written first: past Design no baseline is kept.
 */
export async function resetBaseline(
  $: EngineInterface,
  place: Place,
): Promise<void> {
  await dropBaselines($, place.home)
  await showStrays($, { paths: [], isWatchOff: false })
  await changeWatch($, () => NOTHING_HELD)
  await freshStrays($, place)
}

/**
 * Readies the watch before Claude can act: a line that came as a file is
 * kept, and so are the files as they are, and a worktree the session is in.
 */
export async function prepare($: EngineInterface): Promise<void> {
  const place = await placeOf($)

  if ((await readLine($, place)).kind === 'none') return

  await keepPlace($, place).catch(() => undefined)
  // Only kept here: what changed is told once Claude can have done it.
  await watchFrozen($, place).catch(() => undefined)

  if ((await blockedAt($, place)) !== undefined) {
    await ensureBaselines($, place)
  }
}

/** The files as one text names them: the first of many, and how many more. */
export const listOf = (paths: string[]) =>
  paths.length > MOST_NAMED
    ? `${paths.slice(0, MOST_NAMED).join(', ')} and ${paths.length - MOST_NAMED} more`
    : paths.join(', ')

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

  const { told, isOffTold } = await changeWatch($, held => ({
    ...held,
    told: strays.paths,
    isOffTold: held.isOffTold || strays.isWatchOff,
  }))
  const found = strays.paths.filter(
    path => !made.includes(path) && !told.includes(path),
  )
  const notes: string[] = []

  if (strays.isWatchOff && !isOffTold) {
    const known = strays.paths.length > 0
      ? ` These had changed by then: ${listOf(strays.paths)}. Undo them, or ask the person to run /factory accept.`
      : ''

    notes.push(
      `The factory can no longer check which files change: there are too many of them, or no room to keep the list. App code is still not allowed while the line is at ${station}.${known}`,
    )
  }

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
  await takeBaselines($, place, seen)

  return { place, seen }
}

function holdNotes($: EngineInterface, notes: string[]) {
  return changeWatch($, held => ({ ...held, notes: [...held.notes, ...notes] }))
}

/** What became of the approved files, or nothing where that can't be told. */
async function frozenAt($: EngineInterface): Promise<Lapsed | undefined> {
  try {
    return await watchFrozen($, await placeOf($))
  } catch {
    return undefined
  }
}

/**
 * Runs a command and tells Claude what it did that the line holds back: at
 * Brief and Design the app files it changed, and at any station an approved
 * file it changed. The watch failing never keeps a command from running.
 */
export async function watchCommand(
  $: EngineInterface,
  run: () => Promise<Ran>,
  isCutShort: () => boolean,
): Promise<Ran> {
  // Kept as they are now, so that what the command changes differs from it.
  // What another tool did to them before is told with this result.
  const early = await frozenAt($)

  await early?.tell().catch(() => undefined)

  const before = await lookBefore($).catch(() => null)
  const keepEarly = async () => {
    if (early && !early.isBack) await holdNotes($, [early.note])
  }
  const notesNow = async () =>
    before
      ? notesOn($, before.place, before.seen).catch((): string[] => [])
      : []
  let ran: Ran

  try {
    ran = await run()
  } catch (error) {
    // One cut short may have written first; the turn's end tells of the rest.
    await keepEarly().catch(() => undefined)
    await holdNotes($, await notesNow()).catch(() => undefined)
    throw error
  }

  const notes = await notesNow()

  // Claude does not read what is added to such a result.
  if (ran.deny !== undefined || isCutShort()) {
    await keepEarly().catch(() => undefined)
    await holdNotes($, notes).catch(() => undefined)

    return ran
  }

  const lapsed = await frozenAt($)

  await lapsed?.tell().catch(() => undefined)

  // Notes of app files are of a line that holds them back, and wait for one.
  const { notes: held } = before
    ? await changeWatch($, watch => ({ ...watch, notes: [] })).catch(() => ({
        notes: [] as string[],
      }))
    : { notes: [] as string[] }
  const all = [early, lapsed].flatMap(each => (each ? [each.note] : []))

  all.push(...held, ...notes)

  return all.length === 0
    ? ran
    : { ...ran, context: [...(ran.context ?? []), ...all] }
}

/**
 * Runs an editing tool on one of the factory's own files, and tells Claude
 * with its result where that put an approved file back as it was: the
 * approval holds from then on, and it need not ask whether it does.
 */
export async function watchWrite(
  $: EngineInterface,
  run: () => Promise<Ran>,
): Promise<Ran> {
  const ran = await run()

  // One that was not made put nothing back.
  if (ran.deny !== undefined) return ran

  const lapsed = await frozenAt($)

  return lapsed?.isBack
    ? { ...ran, context: [...(ran.context ?? []), lapsed.note] }
    : ran
}

/**
 * Looks once more as a turn ends, for what no command's result showed: a
 * command still running behind, or another tool that writes files.
 */
export async function watchTurn($: EngineInterface): Promise<void> {
  const place = await placeOf($)
  const lapsed = await watchFrozen($, place).catch(() => undefined)
  const notes = [
    ...(lapsed ? [lapsed.note] : []),
    ...(await notesOn($, place, [])),
  ]

  if (notes.length === 0) return

  const content = notes.map(text => ({ type: 'text' as const, text }))
  const isSaid = await $.session.append({ message: { type: 'user', content } }).then(
    ({ deny }) => deny === undefined,
    () => false,
  )

  if (isSaid) await lapsed?.tell().catch(() => undefined)
  else await holdNotes($, lapsed ? notes.slice(1) : notes)
}
