import type { EngineInterface } from 'claude-code'

import { readLine } from '../line/keep'
import type { Kept } from '../line/keep'

const DAMAGED =
  "The factory line's file .factory/line.json can't be read, so app code stays blocked. Restore it from git, or ask the person to run /factory end."

const LINE_FILE =
  ".factory/line.json is the factory's own file. Only the factory moves the line."

const BRIEF_FROZEN =
  'The brief is approved and frozen. The person can reopen it with /factory back brief.'

const DESIGN_FROZEN =
  'The design is approved and frozen. The person can reopen it with /factory back design.'

/** Why app code waits, or undefined where the line lets it be written. */
function blockOf(kept: Kept): string | undefined {
  if (kept.kind === 'none') return undefined
  if (kept.kind === 'damaged') return DAMAGED

  switch (kept.line.station) {
    case 'brief':
      return 'The factory line is at Brief. App code starts once the person approves the brief and then the design. Until then, write only under .factory/.'
    case 'design':
      return 'The factory line is at Design. App code starts once the person approves the design with /factory approve. Until then, write only under .factory/.'
    default:
      return undefined
  }
}

const isWindows = (path: string) => /^([A-Za-z]:|\\\\)/.test(path)

/** An absolute path the engine gave, with `/` between its parts. */
const slashed = (path: string) =>
  isWindows(path) ? path.replaceAll('\\', '/') : path

/**
 * The ways a path may be read: on Windows a backslash separates. Elsewhere it
 * is part of a name, and what it would separate is judged as well.
 */
function readingsOf(path: string, root: string): string[] {
  const separated = path.replaceAll('\\', '/')

  if (!isWindows(root)) return [...new Set([path, separated])]

  // Git Bash spells C:\work as /c/work.
  return [separated.replace(/^\/([A-Za-z])(?=\/|$)/, '$1:')]
}

/**
 * The absolute path meant from `cwd`, `/` between its parts, with `.` and `..`
 * folded. `path` separates its parts by `/`; `cwd` is as the engine gives it.
 */
function resolved(path: string, cwd: string): string {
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

/** Where `path` is from `root`, or null where it is outside it. */
function within(path: string, root: string): string | null {
  const base = resolved(slashed(root), root).replace(/\/$/, '')

  if (path === base) return ''

  return path.startsWith(`${base}/`) ? path.slice(base.length + 1) : null
}

const isKeptUnder = (inside: string | null) =>
  inside?.startsWith('.factory/') === true

function refusalAt(inside: string, kept: Kept): string | undefined {
  // The disk may take any case for the same file.
  const name = inside.toLowerCase()

  if (name === '.factory/line.json') {
    return kept.kind === 'damaged' ? DAMAGED : LINE_FILE
  }

  const block = blockOf(kept)

  if (block !== undefined && !isKeptUnder(inside)) return block
  if (kept.kind !== 'line' || kept.line.station === 'brief') return undefined
  if (name === '.factory/brief.md') return BRIEF_FROZEN

  const isDesign = `${name}/`.startsWith('.factory/design/')

  return block === undefined && isDesign ? DESIGN_FROZEN : undefined
}

/** Why the line refuses a write to `path`, or undefined where it does not. */
export function refusalFor(
  path: string,
  cwd: string,
  root: string,
  kept: Kept,
): string | undefined {
  if (kept.kind === 'none') return undefined

  for (const reading of readingsOf(path, root)) {
    const inside = within(resolved(reading, cwd), root)
    const refusal = inside === null ? undefined : refusalAt(inside, kept)

    if (refusal !== undefined) return refusal
  }

  return undefined
}

/** `path` as the tools take it: trimmed, and `~` the person's home. */
async function meant($: EngineInterface, path: string): Promise<string> {
  const trimmed = path.trim()

  if (!/^~(?=$|[\\/])/.test(trimmed)) return trimmed

  const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))

  return home === undefined ? trimmed : home + trimmed.slice(1)
}

/**
 * Where a write to `path` lands once every link is followed, the file and its
 * folders there yet or not; undefined where that cannot be told.
 */
async function landingOf(
  $: EngineInterface,
  path: string,
): Promise<string | undefined> {
  const missing: string[] = []
  let at = path

  for (;;) {
    const found = await $.fs.stat(at, { resolve: true }).catch(why => {
      if (/ failed: ENOENT$/.test(String(why))) return null
      throw why
    })

    if (found) {
      return found.realPath && [found.realPath, ...missing].join('/')
    }

    const cut = at.lastIndexOf('/')

    // Nothing above it either: a drive or a disk that is not there.
    if (at.slice(cut + 1) === '') return undefined

    missing.unshift(at.slice(cut + 1))
    at = at.slice(0, cut).includes('/') ? at.slice(0, cut) : at.slice(0, cut + 1)
  }
}

/** Why an editing tool may not write `path` now, or undefined where it may. */
export async function refusedWrite(
  $: EngineInterface,
  path: unknown,
): Promise<string | undefined> {
  const root = await $.session.root()
  const kept = await readLine($, root)

  if (kept.kind === 'none') return undefined
  if (typeof path !== 'string') throw new Error('the call names no file')

  const named = await meant($, path)
  const cwd = await $.session.cwd()
  const refusal = refusalFor(named, cwd, root, kept)

  if (refusal !== undefined) return refusal

  // The first reading is the one this disk opens.
  const target = resolved(readingsOf(named, root)[0]!, cwd)
  const landing = await landingOf($, target)
  const realRoot = await landingOf($, resolved(slashed(root), root))

  if (landing === undefined || realRoot === undefined) {
    return `The factory can't tell where ${named} leads, so it was not written.`
  }

  const isLedOut =
    isKeptUnder(within(target, root)) &&
    !isKeptUnder(within(resolved(slashed(landing), realRoot), realRoot))

  return (
    refusalFor(landing, realRoot, realRoot, kept) ??
    (isLedOut ? blockOf(kept) : undefined)
  )
}
