import type { EngineInterface, FsEntry } from 'claude-code'

import type { Approvals, Line, Station, Status } from '../../types'
import { forgetWithLine } from './going'
import { APPROVABLE, STATIONS, isApprovable } from './moves'
import type { Approvable } from './moves'
import {
  critiqueKey,
  endedKey,
  lineFile,
  lineKey,
  statOf,
  triedKey,
} from './place'
import type { Place } from './place'

/**
 * What could not be read: `line.json`, one of the factory's own records, or
 * which project the session is on.
 */
export type Damage = 'file' | 'record' | 'store' | 'approved' | 'place'

/**
 * Why the person has to approve once more what the line says they approved:
 * the files changed since, or this machine has no record of it.
 */
export type Lapse = 'changed' | 'unrecorded'

/** The project's line, and the version of its record, 0 where it has none. */
export type Kept = { version: number } & (
  | { kind: 'none' }
  | { kind: 'damaged'; what: Damage }
  | {
      kind: 'line'
      line: Line
      lapse?: Lapse
      claimed?: Line // with `lapse`: the line as written, approvals and all
    }
)

const STATUSES: readonly Status[] = [
  'waiting',
  'working',
  'ready',
  'approved',
  'done',
]

/** What the station the line is at may be; the last may also be approved. */
const AT_WORK: readonly Status[] = ['working', 'ready', 'done']

/** A name as `startLine` makes one: kebab-case, at most 40 characters. */
const isName = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[\p{L}\p{M}\p{N}]+(-[\p{L}\p{M}\p{N}]+)*$/u.test(value) &&
  value === value.toLowerCase() &&
  Array.from(value).length <= 40

/** The most one `$.fs.read` answers. */
const READ_BYTES = 4 * 1024 * 1024

const approvalsKey = (home: string) => `approvals:${home}`

const BASELINE = 'baseline:'

const baselinesOf = (home: string) => `${BASELINE}${home}\n`

/** The files as they were when the line last had no strays, per folder. */
export const baselineKey = (home: string, folder: string) =>
  baselinesOf(home) + folder

/** The folder a baseline is of, or null where `key` is not a baseline's. */
export const baselineFolder = (key: string) =>
  key.startsWith(BASELINE) ? key.slice(key.indexOf('\n') + 1) : null

/** Why the store refuses a write that would fit were there less in it. */
const isFull = (error: unknown) =>
  /the store would be \d+ characters, over the/.test(String(error))

/**
 * Writes one of the factory's records, once more where it fails. Only a full
 * store gives up baselines for it, other projects' first: a record matters
 * more than the watch.
 */
export async function keepRecord<T>(
  $: EngineInterface,
  home: string,
  write: () => Promise<T>,
): Promise<T> {
  try {
    return await write().catch(write)
  } catch (error) {
    if (!isFull(error)) throw error

    for (const isOwn of [false, true]) {
      try {
        for (const key of await $.store.keys()) {
          const isBaseline = key.startsWith(BASELINE)

          if (isBaseline && key.startsWith(baselinesOf(home)) === isOwn) {
            await $.store.delete(key)
          }
        }

        return await write()
      } catch {
        // Its own reason is the one to tell.
      }
    }

    throw error
  }
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** A SHA-256 as `fingerprint` writes one. */
const isPrint = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value !== ''

function parsed(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/**
 * The line a `line.json` holds, or null where the text is not one the line's
 * moves could have written.
 */
export function lineFrom(text: string): Line | null {
  const value = parsed(text)

  if (!isRecord(value)) return null

  const {
    version,
    name,
    idea,
    station,
    status,
    systemVersion,
    briefPrint,
    readyPrint,
  } = value
  const current = STATIONS.indexOf(station as Station)

  if (
    version !== 1 ||
    !isName(name) ||
    !isText(idea) ||
    current < 0 ||
    !isRecord(status) ||
    !STATIONS.every(each => STATUSES.includes(status[each] as Status)) ||
    !Number.isInteger(systemVersion) ||
    (systemVersion as number) < 0
  ) {
    return null
  }

  // Behind the line the person's stations are approved, at it one is being
  // worked, and ahead of it every station waits.
  const isOutOfStep = STATIONS.some((each, at) => {
    const claimed = status[each] as Status

    if (at > current) return claimed !== 'waiting'
    if (at < current) {
      return claimed !== 'approved' && APPROVABLE.some(one => one === each)
    }

    const isShipped = claimed === 'approved' && at === STATIONS.length - 1

    return !isShipped && !AT_WORK.includes(claimed)
  })

  if (isOutOfStep) return null

  return {
    version,
    name,
    idea,
    station: station as Station,
    status: Object.fromEntries(
      STATIONS.map(each => [each, status[each]]),
    ) as Line['status'],
    systemVersion: systemVersion as number,
    ...(isPrint(briefPrint) && { briefPrint }),
    ...(isPrint(readyPrint) && { readyPrint }),
  }
}

/** The first station marked approved whose approval does not hold. */
const brokenIn = (line: Line, recorded: Approvals, current: Approvals) =>
  APPROVABLE.find(
    station =>
      line.status[station] === 'approved' &&
      (recorded[station] === undefined ||
        recorded[station] !== current[station]),
  )

/**
 * The line with only the approvals that hold: the first station marked
 * approved whose record is missing or differs from its files as they are now
 * waits for the person again, and every later station waits.
 */
export function honoured(
  line: Line,
  recorded: Approvals,
  current: Approvals,
): Line {
  const broken = brokenIn(line, recorded, current)

  if (!broken) return line

  const status = { ...line.status, [broken]: 'ready' as const }
  for (const later of STATIONS.slice(STATIONS.indexOf(broken) + 1)) {
    status[later] = 'waiting'
  }

  return { ...line, station: broken, status }
}

/** What `work` answers, or null where it failed because nothing is there. */
async function unlessMissing<T>(
  $: EngineInterface,
  path: string,
  work: Promise<T>,
): Promise<T | null> {
  try {
    return await work
  } catch (error) {
    if ((await statOf($, path)) === null) return null

    throw error
  }
}

/** The text of the folder's `line.json`, or null where there is none. */
async function fileText(
  $: EngineInterface,
  folder: string,
): Promise<string | null> {
  const path = lineFile(folder)

  try {
    return await $.fs.read(path)
  } catch (error) {
    const found = await statOf($, path)

    // A folder of that name is no line either.
    if (found !== null && found.kind !== 'dir') throw error

    return null
  }
}

/** Names an editor or the system leaves beside a design's own files. */
const isLitter = (name: string) => /^\.|~$|\.sw[op]$/.test(name)

/** Every file under `folder`, as paths from `base`; none where it is missing. */
async function filesUnder(
  $: EngineInterface,
  base: string,
  folder: string,
): Promise<string[]> {
  const path = `${base}/${folder}`
  const entries: FsEntry[] =
    (await unlessMissing($, path, $.fs.list(path))) ?? []
  const found = await Promise.all(
    entries.filter(({ name }) => !isLitter(name)).map(async ({ name, kind }) =>
      kind === 'dir'
        ? filesUnder($, base, `${folder}/${name}`)
        : [`${folder}/${name}`],
    ),
  )

  return found.flat()
}

/** A file's bytes, read a range at a time; null where it is missing. */
async function bytesAt($: EngineInterface, path: string) {
  const pieces: Uint8Array[] = []
  let offset = 0
  let piece: Uint8Array

  do {
    const read = await unlessMissing(
      $,
      path,
      $.fs.read(path, { as: 'bytes', offset, length: READ_BYTES }),
    )

    if (read === null) return null

    piece = Uint8Array.from(atob(read.base64), char => char.charCodeAt(0))
    pieces.push(piece)
    offset += piece.length
  } while (piece.length === READ_BYTES)

  const bytes = new Uint8Array(offset)
  let at = 0
  for (const each of pieces) {
    bytes.set(each, at)
    at += each.length
  }

  return bytes
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes)

  return Array.from(new Uint8Array(digest), byte =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

/** SHA-256 of a file's bytes, or null where there is none. */
export async function contentPrint(
  $: EngineInterface,
  path: string,
): Promise<string | null> {
  const bytes = await bytesAt($, path)

  return bytes === null ? null : sha256(bytes)
}

/** The design's files, as paths from `.factory/`; none where it is missing. */
export function designPaths(
  $: EngineInterface,
  home: string,
): Promise<string[]> {
  return filesUnder($, `${home}/.factory`, 'design')
}

/** SHA-256 by path, for what reads one file for several prints at a time. */
export type Sums = Map<string, Promise<string | null>>

/**
 * What the person approves of a station, as `printOf` its files. Variants are
 * no part of the design until one is chosen.
 */
export async function fingerprint(
  $: EngineInterface,
  home: string,
  station: Approvable,
  sums?: Sums,
): Promise<string> {
  const paths =
    station === 'brief'
      ? ['brief.md']
      : (await designPaths($, home)).filter(
          path => !path.startsWith('design/variants/'),
        )

  return printOf($, home, paths, sums)
}

/**
 * SHA-256 over each file's path from `.factory/` and the SHA-256 of its bytes.
 * With `sums`, which are for one drawing alone, each file is read once.
 */
export async function printOf(
  $: EngineInterface,
  home: string,
  paths: string[],
  sums: Sums = new Map(),
): Promise<string> {
  const base = `${home}/.factory`
  const files: [string, string][] = []

  for (const path of [...paths].sort()) {
    const at = `${base}/${path}`
    const sum = sums.get(at) ?? contentPrint($, at)

    sums.set(at, sum)

    const print = await sum

    if (print !== null) files.push([path, print])
  }

  return sha256(new TextEncoder().encode(JSON.stringify(files)))
}

async function approvalsOf(
  $: EngineInterface,
  home: string,
): Promise<Approvals> {
  const stored = await $.store.get(approvalsKey(home))

  return isRecord(stored) ? (stored as Approvals) : {}
}

/** The line as claimed, less any approval the person did not give. */
async function checked(
  $: EngineInterface,
  home: string,
  { line, version }: { line: Line; version: number },
): Promise<Kept> {
  let recorded: Approvals

  try {
    recorded = await approvalsOf($, home)
  } catch {
    return { kind: 'damaged', what: 'store', version }
  }

  try {
    const current: Approvals = {}

    for (const station of APPROVABLE) {
      if (line.status[station] === 'approved') {
        current[station] = await fingerprint($, home, station)
      }
    }

    const broken = brokenIn(line, recorded, current)
    const lapse = recorded[broken ?? 'brief'] ? 'changed' : 'unrecorded'

    return {
      kind: 'line',
      line: honoured(line, recorded, current),
      version,
      ...(broken && { lapse, claimed: line }),
    }
  } catch {
    return { kind: 'damaged', what: 'approved', version }
  }
}

type LineRecord = { value: unknown; version: number }

/** A versioned read may write the version, which a full store refuses. */
async function recordOf(
  $: EngineInterface,
  home: string,
): Promise<LineRecord> {
  const key = lineKey(home)

  try {
    return await $.store.get(key, { isVersioned: true })
  } catch {
    const value = await $.store.get(key)

    return { value, version: value === undefined ? 0 : -1 }
  }
}

/**
 * Keeps the text of a `line.json` there is no record of as the record, for
 * the line to outlive the file. Damaged text is kept too: only the person
 * ends a line.
 */
async function adopted(
  $: EngineInterface,
  home: string,
  text: string,
): Promise<LineRecord> {
  try {
    const { isSet, version } = await keepRecord($, home, () =>
      $.store.set(lineKey(home), text, { ifVersion: 0 }),
    )

    // Another session may have written the line meanwhile.
    return isSet ? { value: text, version } : await recordOf($, home)
  } catch {
    // The next read tries again.
    return { value: undefined, version: 0 }
  }
}

/**
 * The project's line: the factory's own record of it. Where there is none, as
 * in a fresh clone, `line.json` becomes it. Whatever goes wrong reads as
 * damaged, for `none` would unlock everything.
 */
export async function readLine(
  $: EngineInterface,
  place: Place,
): Promise<Kept> {
  const { home, isLost } = place
  let record: LineRecord

  try {
    record = await recordOf($, home)
  } catch {
    return { kind: 'damaged', what: 'store', version: 0 }
  }

  if (isLost) return { kind: 'damaged', what: 'place', version: 0 }

  let text: string | null = null

  if (record.value === undefined) {
    // Before the file: one being ended is marked until its file is gone.
    try {
      if ((await $.store.get(endedKey(home))) === true) {
        return { kind: 'none', version: 0 }
      }
    } catch {
      return { kind: 'damaged', what: 'store', version: 0 }
    }

    let isRead = true

    try {
      text = await fileText($, home)
    } catch {
      isRead = false
    }

    if (isRead && text === null) return { kind: 'none', version: 0 }
    if (text === null) return { kind: 'damaged', what: 'file', version: 0 }

    record = await adopted($, home, text)
  }

  const { value, version } = record
  const isKept = value !== undefined
  const claimed = isKept ? value : text
  const line = typeof claimed === 'string' ? lineFrom(claimed) : null

  return line
    ? checked($, home, { line, version })
    : { kind: 'damaged', what: isKept ? 'record' : 'file', version }
}

/** Drops what the last press came to, and leaves one at work alone. */
export async function dropAnswer(
  $: EngineInterface,
  isUnfitKept = false,
): Promise<void> {
  const { value, version } = await $.state.get({
    plugin: 'factory',
    key: 'pressed',
  })

  if (value?.answer && !(isUnfitKept && value.answer.is === 'unfit')) {
    const { answer: _, ...rest } = value
    await $.state.set({ plugin: 'factory', key: 'pressed' }, rest, {
      ifVersion: version,
    })
  }
}

/**
 * Closes the field of a value: once Claude has the design, or it is approved,
 * what stands there is of a design that is no more.
 */
export async function closeField($: EngineInterface): Promise<void> {
  const key = { plugin: 'factory', key: 'view' } as const
  const { value } = await $.state.get(key)

  if (value?.editing) await $.state.set(key, { ...value, editing: null })
}

/** Forgets the steps on the canvas, of a design that is not at work any more. */
async function dropEdits($: EngineInterface): Promise<void> {
  const history = { plugin: 'factory', key: 'history' } as const
  const canvas = { plugin: 'factory', key: 'canvas' } as const

  if ((await $.state.get(history)).value) await $.state.set(history, null)
  if ((await $.state.get(canvas)).value) await $.state.set(canvas, null)
}

/**
 * Puts the line where the panes read it; null once there is none. What a press
 * came to and what Claude was asked were of the line before, though both may
 * look the same; a wish of the person's that waits is of the design still.
 */
async function showLine($: EngineInterface, line: Line | null): Promise<void> {
  await dropAnswer($).catch(() => undefined)
  await forgetWithLine($, line).catch(() => undefined)
  if (line?.station !== 'design') {
    await closeField($).catch(() => undefined)
    await dropEdits($).catch(() => undefined)
  }
  if (line === null) {
    await $.state
      .set({ plugin: 'factory', key: 'words' }, null)
      .catch(() => undefined)
  }
  // What was at work here is done with: another session may take it up again.
  if (line?.status.design !== 'working') {
    await $.state
      .set({ plugin: 'factory', key: 'hand' }, null)
      .catch(() => undefined)
  }
  await $.state.set({ plugin: 'factory', key: 'line' }, line)
}

/**
 * Keeps the line in place of the one `readLine` answered with `version`, and
 * writes it to `line.json` for people to read and commit; that copy failing
 * changes nothing. False, with nothing written, where the line has moved
 * since: read it again and make the move on that.
 *
 * `asRead` is the line as it reads where `line` has an approval that lapsed.
 */
export async function writeLine(
  $: EngineInterface,
  home: string,
  line: Line,
  version: number,
  asRead = line,
): Promise<boolean> {
  if (version < 0) {
    // The record was read with no version; making room may give it one.
    await keepRecord($, home, () =>
      $.store.get(lineKey(home), { isVersioned: true }),
    )

    return false
  }

  const text = `${JSON.stringify(line, null, 2)}\n`
  const { isSet } = await keepRecord($, home, () =>
    $.store.set(lineKey(home), text, { ifVersion: version }),
  )

  if (!isSet) return false

  // Past Design the app is being built, and no change to it is a stray.
  if (!isApprovable(asRead.station)) {
    await dropBaselines($, home).catch(() => undefined)
  }

  await $.fs.write(lineFile(home), text).catch(() => undefined)
  await showLine($, asRead).catch(() => undefined)

  return true
}

/** Records the files as approved, or as they were when `print` was taken. */
export async function recordApproval(
  $: EngineInterface,
  home: string,
  station: Approvable,
  print?: string,
): Promise<void> {
  const approvals = {
    ...(await approvalsOf($, home)),
    [station]: print ?? (await fingerprint($, home, station)),
  }

  await keepRecord($, home, () => $.store.set(approvalsKey(home), approvals))
}

/** Forgets the approval of `from` and of every station after it. */
export async function dropApprovals(
  $: EngineInterface,
  home: string,
  from: Approvable,
): Promise<void> {
  const { brief } = await approvalsOf($, home)

  if (from === 'design' && brief !== undefined) {
    await keepRecord($, home, () =>
      $.store.set(approvalsKey(home), { brief }),
    )
  } else {
    await $.store.delete(approvalsKey(home))
  }
}

/** Forgets the baselines of the project's every copy. */
export async function dropBaselines(
  $: EngineInterface,
  home: string,
): Promise<void> {
  for (const key of await $.store.keys()) {
    if (key.startsWith(baselinesOf(home))) await $.store.delete(key)
  }
}

async function endIn($: EngineInterface, home: string): Promise<void> {
  const mark = () =>
    keepRecord($, home, () => $.store.set(endedKey(home), true))

  // First, for no guard to take the file for a new line meanwhile.
  await mark().catch(() => undefined)
  // Before the record: a line left without them unlocks nothing.
  await $.store.delete(approvalsKey(home))
  await dropBaselines($, home)
  await $.store.delete(critiqueKey(home))
  await $.store.delete(triedKey(home))
  await $.store.delete(lineKey(home))
  await $.fs.remove(lineFile(home)).catch(() => undefined)

  const isGone = await fileText($, home).then(
    text => text === null,
    () => false,
  )

  // One that cannot be removed would read as a line again.
  if (isGone) await $.store.delete(endedKey(home))
  else await mark()
}

/**
 * Ends the line, whatever state its files are in. A worktree's own copy goes
 * too, for it would be a line of that worktree's.
 */
export async function endLine(
  $: EngineInterface,
  { home, root, isWorktree }: Place,
): Promise<void> {
  if (isWorktree) await endIn($, root)
  await endIn($, home)
  await showLine($, null).catch(() => undefined)
}
