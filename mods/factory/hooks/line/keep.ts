import type { EngineInterface, FsEntry } from 'claude-code'

import type { Approvals, Line, Station, Status } from '../../types'

export type Kept =
  | { kind: 'none' }
  | { kind: 'damaged' }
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

const lineFile = (root: string) => `${root}/.factory/line.json`

const approvalsKey = (root: string) => `approvals:${root}`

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
    // Only `$.fs.stat` is bound to say a path is missing, and never of one it
    // was refused.
    const isMissing = await $.fs.stat(path).then(
      () => false,
      (why: unknown) => / failed: ENOENT$/.test(String(why)),
    )

    if (isMissing) return null

    throw error
  }
}

// A function declaration, as every function here that takes `$` must be: past
// an import the engine follows `$` into nothing else.
function textAt($: EngineInterface, path: string) {
  return unlessMissing($, path, $.fs.read(path))
}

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
    entries.map(async ({ name, kind }) =>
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
  root: string,
  station: Approvable,
): Promise<string> {
  const base = `${root}/.factory`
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
  root: string,
): Promise<Approvals> {
  const stored = await $.store.get(approvalsKey(root))

  return isRecord(stored) ? (stored as Approvals) : {}
}

export async function readLine(
  $: EngineInterface,
  root: string,
): Promise<Kept> {
  // Anything that goes wrong reads as damaged: `none` would unlock everything.
  try {
    const text = await textAt($, lineFile(root))

    if (text === null) return { kind: 'none' }

    const line = lineFrom(text)

    if (!line) return { kind: 'damaged' }

    const recorded = await approvalsOf($, root)
    const current: Approvals = {}

    for (const station of APPROVABLE) {
      if (line.status[station] === 'approved') {
        current[station] = await fingerprint($, root, station)
      }
    }

    return { kind: 'line', line: honoured(line, recorded, current) }
  } catch {
    return { kind: 'damaged' }
  }
}

/** The text of `line.json`, or null where there is none. */
export function lineText(
  $: EngineInterface,
  root: string,
): Promise<string | null> {
  return textAt($, lineFile(root))
}

/** What a move left in `line.json`: its text, or null where it ended the line. */
type Written = { text: string | null }

const written = new Map<string, Written>()

/**
 * The last move made here, a new object for each: how a watcher tells the
 * factory's own change of `line.json` from a command's. Never the line itself,
 * which `readLine` reads from the disk.
 */
export function writtenAt(root: string): Written | undefined {
  return written.get(root)
}

export async function writeLine(
  $: EngineInterface,
  root: string,
  line: Line,
): Promise<void> {
  const text = `${JSON.stringify(line, null, 2)}\n`

  written.set(root, { text })
  await $.fs.write(lineFile(root), text)
}

/** Writes `line.json` back as it was, which is no move. */
export async function putBack(
  $: EngineInterface,
  root: string,
  text: string,
): Promise<void> {
  await $.fs.write(lineFile(root), text)
}

export async function recordApproval(
  $: EngineInterface,
  root: string,
  station: Approvable,
): Promise<void> {
  const print = await fingerprint($, root, station)

  await $.store.set(approvalsKey(root), {
    ...(await approvalsOf($, root)),
    [station]: print,
  })
}

/** Forgets the approval of `from` and of every station after it. */
export async function dropApprovals(
  $: EngineInterface,
  root: string,
  from: Approvable,
): Promise<void> {
  const { brief } = await approvalsOf($, root)

  if (from === 'design' && brief !== undefined) {
    await $.store.set(approvalsKey(root), { brief })
  } else {
    await $.store.delete(approvalsKey(root))
  }
}

export async function endLine(
  $: EngineInterface,
  root: string,
): Promise<void> {
  // The approvals go first: a line left without them unlocks nothing.
  await $.store.delete(approvalsKey(root))
  written.set(root, { text: null })
  await unlessMissing($, lineFile(root), $.fs.remove(lineFile(root)))
}
