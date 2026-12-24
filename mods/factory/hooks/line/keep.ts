import type { EngineInterface, FsEntry } from 'claude-code'

import type { Approvals, Line, Station, Status } from '../../types'
import { statOf } from './place'
import type { Place } from './place'

/** What could not be read: `line.json`, or one of the factory's own records. */
export type Damage = 'file' | 'record' | 'store' | 'approved'

export type Kept =
  | { kind: 'none' }
  | { kind: 'damaged'; what: Damage }
  | { kind: 'line'; line: Line }

/** The stations the person approves, in the order the line reaches them. */
const APPROVABLE = ['brief', 'design'] as const

type Approvable = (typeof APPROVABLE)[number]

const STATIONS: readonly Station[] = [
  'brief',
  'design',
  'build',
  'review',
  'ship',
]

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

const lineFile = (folder: string) => `${folder}/.factory/line.json`

/** The text the factory last wrote to `line.json`: the line itself. */
const lineKey = (home: string) => `line:${home}`

const approvalsKey = (home: string) => `approvals:${home}`

/** Set where a line ended and its `line.json` could not be removed. */
const endedKey = (home: string) => `ended:${home}`

const baselinesOf = (home: string) => `baseline:${home}\n`

/** The files as they were when the line last had no strays, per folder. */
export const baselineKey = (home: string, folder: string) =>
  baselinesOf(home) + folder

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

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

  const { version, name, idea, station, status, systemVersion } = value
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
  }
}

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
  const broken = APPROVABLE.find(
    station =>
      line.status[station] === 'approved' &&
      (recorded[station] === undefined ||
        recorded[station] !== current[station]),
  )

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

const foldersOf = ({ home, root }: Place) => [...new Set([home, root])]

/**
 * The text of the project's `line.json`, or null where there is none. A
 * worktree may hold the only one: a branch the main checkout is not on.
 */
async function fileText(
  $: EngineInterface,
  place: Place,
): Promise<string | null> {
  for (const folder of foldersOf(place)) {
    const path = lineFile(folder)

    try {
      return await $.fs.read(path)
    } catch (error) {
      const found = await statOf($, path)

      // A folder of that name is no line either.
      if (found !== null && found.kind !== 'dir') throw error
    }
  }

  return null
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

/** SHA-256 over each file's path and the SHA-256 of its bytes. */
export async function fingerprint(
  $: EngineInterface,
  home: string,
  station: Approvable,
): Promise<string> {
  const base = `${home}/.factory`
  const paths =
    station === 'brief' ? ['brief.md'] : await filesUnder($, base, 'design')
  const files: [string, string][] = []

  for (const path of paths.sort()) {
    const bytes = await bytesAt($, `${base}/${path}`)

    if (bytes !== null) files.push([path, await sha256(bytes)])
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
  line: Line,
): Promise<Kept> {
  let recorded: Approvals

  try {
    recorded = await approvalsOf($, home)
  } catch {
    return { kind: 'damaged', what: 'store' }
  }

  try {
    const current: Approvals = {}

    for (const station of APPROVABLE) {
      if (line.status[station] === 'approved') {
        current[station] = await fingerprint($, home, station)
      }
    }

    return { kind: 'line', line: honoured(line, recorded, current) }
  } catch {
    return { kind: 'damaged', what: 'approved' }
  }
}

/**
 * The project's line: the factory's own record of it, else what `line.json`
 * says, as in a fresh clone. Whatever goes wrong reads as damaged, for `none`
 * would unlock everything.
 */
export async function readLine(
  $: EngineInterface,
  place: Place,
): Promise<Kept> {
  const { home } = place
  let record: unknown

  try {
    record = await $.store.get(lineKey(home))
  } catch {
    return { kind: 'damaged', what: 'store' }
  }

  if (record !== undefined) {
    const line = typeof record === 'string' ? lineFrom(record) : null

    return line
      ? checked($, home, line)
      : { kind: 'damaged', what: 'record' }
  }

  let text: string | null

  try {
    text = await fileText($, place)
  } catch {
    text = ''
  }

  if (text === null) return { kind: 'none' }

  try {
    if ((await $.store.get(endedKey(home))) === true) return { kind: 'none' }
  } catch {
    return { kind: 'damaged', what: 'store' }
  }

  const line = lineFrom(text)

  return line ? checked($, home, line) : { kind: 'damaged', what: 'file' }
}

/**
 * Keeps the line, and writes it to `line.json` for people to read and commit;
 * that copy failing changes nothing.
 */
export async function writeLine(
  $: EngineInterface,
  home: string,
  line: Line,
): Promise<void> {
  const text = `${JSON.stringify(line, null, 2)}\n`

  await $.store.set(lineKey(home), text)

  // Past Design the app is being built, and no change to it is a stray.
  if (line.station !== 'brief' && line.station !== 'design') {
    await dropBaselines($, home)
  }

  await $.fs.write(lineFile(home), text).catch(() => undefined)
}

export async function recordApproval(
  $: EngineInterface,
  home: string,
  station: Approvable,
): Promise<void> {
  const print = await fingerprint($, home, station)

  await $.store.set(approvalsKey(home), {
    ...(await approvalsOf($, home)),
    [station]: print,
  })
}

/** Forgets the approval of `from` and of every station after it. */
export async function dropApprovals(
  $: EngineInterface,
  home: string,
  from: Approvable,
): Promise<void> {
  const { brief } = await approvalsOf($, home)

  if (from === 'design' && brief !== undefined) {
    await $.store.set(approvalsKey(home), { brief })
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

/** Ends the line, whatever state its files are in. */
export async function endLine(
  $: EngineInterface,
  place: Place,
): Promise<void> {
  const { home } = place

  // The approvals go first: a line left without them unlocks nothing.
  await $.store.delete(approvalsKey(home))
  await dropBaselines($, home)
  await $.store.delete(lineKey(home))
  await $.store.delete(endedKey(home))

  for (const folder of foldersOf(place)) {
    await $.fs.remove(lineFile(folder)).catch(() => undefined)
  }

  const isGone = await fileText($, place).then(
    text => text === null,
    () => false,
  )

  // One that cannot be removed would read as a line again.
  if (!isGone) await $.store.set(endedKey(home), true)
}
