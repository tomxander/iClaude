import type { EngineInterface } from 'claude-code'

import { readLine } from '../line/keep'
import type { Damage, Kept } from '../line/keep'
import {
  copyAt,
  isSameRepository,
  placeOf,
  readingsOf,
  resolved,
  slashed,
  statOf,
  within,
} from '../line/place'
import type { Place } from '../line/place'
import { whyLapsed } from './frozen'
import { ensureBaselines } from './watch'

/** What Claude is told of a line that cannot be read. */
export const DAMAGED: Record<Damage, string> = {
  file: "The factory line's file .factory/line.json can't be read, so app code stays blocked. Ask the person to run /factory end.",
  record:
    "The factory's record of its line can't be read, so app code stays blocked. Ask the person to run /factory end.",
  // Ending the line needs the same store, so only a retry can help.
  store:
    "The factory can't read its own records just now, so app code stays blocked. Try again; if it keeps failing, tell the person.",
  approved:
    "The approved files under .factory/ can't be read, so app code stays blocked. Try again, or ask the person to run /factory end.",
  place:
    "The factory can't tell which project this folder belongs to, so app code stays blocked. Go back with ExitWorktree, or tell the person.",
}

const LINE_FILE =
  ".factory/line.json is the factory's own file. Only the factory moves the line."

const BRIEF_FROZEN =
  'The brief is approved and frozen. The person can reopen it with /factory back brief.'

const DESIGN_FROZEN =
  'The design is approved and frozen. The person can reopen it with /factory back design.'

/** Why app code waits, or undefined where the line lets it be written. */
function blockOf(kept: Kept): string | undefined {
  if (kept.kind === 'none') return undefined
  if (kept.kind === 'damaged') return DAMAGED[kept.what]

  switch (kept.line.station) {
    case 'brief':
      return 'The factory line is at Brief. App code starts once the person approves the brief and then the design, each with /factory approve. Until then, write only under .factory/.'
    case 'design':
      return 'The factory line is at Design. App code starts once the person approves the design with /factory approve. Until then, write only under .factory/.'
    default:
      return undefined
  }
}

const isKeptUnder = (inside: string | null) =>
  inside?.startsWith('.factory/') === true

function refusalAt(inside: string, kept: Kept): string | undefined {
  // The disk may take any case for the same file.
  const name = inside.toLowerCase()

  if (name === '.factory/line.json') {
    return kept.kind === 'damaged' ? DAMAGED[kept.what] : LINE_FILE
  }

  const block = blockOf(kept)

  if (block !== undefined && !isKeptUnder(inside)) return block
  if (kept.kind !== 'line' || kept.line.station === 'brief') return undefined
  if (name === '.factory/brief.md') return BRIEF_FROZEN

  const isDesign = `${name}/`.startsWith('.factory/design/')

  return block === undefined && isDesign ? DESIGN_FROZEN : undefined
}

/**
 * The same in a copy whose `.factory/` is not the line's. `isAway` is for a
 * session in a worktree that is not the line's home: it may have to leave it.
 */
function refusalInCopy(
  inside: string,
  kept: Kept,
  home: string,
  isAway: boolean,
): string | undefined {
  // What the line's home refuses too is not to be sent there.
  const refusal = refusalAt(inside, kept)

  if (refusal !== undefined) return refusal
  if (!isKeptUnder(inside) || blockOf(kept) === undefined) return undefined

  const instead = `The factory's files are in ${home}/.factory/. Write ${home}/${inside} instead.`

  return isAway
    ? `${instead} If this session may not write there, leave the worktree first with ExitWorktree.`
    : `${instead} An agent that may not write there hands the text back to the session that started it.`
}

/**
 * Why the line refuses a write to `path`, or undefined where it does not. In
 * a worktree, `root`, the project's own folder is `home`; both are guarded.
 */
export function refusalFor(
  path: string,
  cwd: string,
  root: string,
  kept: Kept,
  home: string = root,
): string | undefined {
  if (kept.kind === 'none') return undefined

  for (const reading of readingsOf(path, root)) {
    const full = resolved(reading, cwd)
    // A worktree is often inside its main checkout, so it is asked first.
    const inCopy = home === root ? null : within(full, root)
    const inHome = inCopy === null ? within(full, home) : null
    const refusal =
      inCopy !== null
        ? refusalInCopy(inCopy, kept, home, true)
        : inHome !== null
          ? refusalAt(inHome, kept)
          : undefined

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

/** `path` where a write lands, and the nearest `folder` to it there is. */
type Landing = { path: string; folder: string }

/**
 * Where a write to `path` lands once every link is followed, the file and its
 * folders there yet or not; undefined where that cannot be told.
 */
async function landingOf(
  $: EngineInterface,
  path: string,
): Promise<Landing | undefined> {
  const missing: string[] = []
  let at = path

  for (;;) {
    const found = await statOf($, at)

    if (found) {
      if (!found.realPath) return undefined

      const real = slashed(found.realPath)

      return {
        path: [real, ...missing].join('/'),
        folder:
          found.kind === 'dir' ? real : real.replace(/\/[^/]*$/, '') || '/',
      }
    }

    const cut = at.lastIndexOf('/')

    // Nothing above it either: a drive or a disk that is not there.
    if (at.slice(cut + 1) === '') return undefined

    missing.unshift(at.slice(cut + 1))
    at = at.slice(0, cut).includes('/') ? at.slice(0, cut) : at.slice(0, cut + 1)
  }
}

/**
 * Where a write lands in another copy of the line's repository, a worktree a
 * subagent was given say: the same path of the project, null outside it.
 * Undefined where it lands in no other copy.
 */
async function insideOther(
  $: EngineInterface,
  { path, folder }: Landing,
  { home, root, isWorktree }: Place,
): Promise<string | null | undefined> {
  const theirs = await copyAt($, folder)
  const ours = theirs && (await copyAt($, home))

  if (!ours || theirs.top === ours.top) return undefined

  // The session's own worktree is judged by its root.
  const isOwn =
    isWorktree &&
    within(path, root) !== null &&
    within(root, theirs.top) !== null

  if (isOwn || !(await isSameRepository($, ours, theirs))) return undefined

  const project = within(home, ours.top)

  return project === null ? null : within(path, `${theirs.top}/${project}`)
}

/**
 * Whether a write at `inside` the project is judged otherwise where a copy is
 * nested there: by a `.factory/` further down, or, with the line in a
 * subfolder, as app code that is no part of the project.
 */
async function isCopyToTell(
  $: EngineInterface,
  inside: string,
  home: string,
  block: string | undefined,
): Promise<boolean> {
  if (/\/\.factory\//i.test(inside)) return true
  if (block === undefined) return false
  if (isKeptUnder(inside)) return inside.split('/').length > 2

  return !(await $.fs.exists(`${home}/.git`))
}

/**
 * Why an editing tool may not write `path` now, or undefined where it may.
 * Where app code waits again because an approved file changed, that is said
 * too, with how the approval comes back.
 */
export async function refusedWrite(
  $: EngineInterface,
  path: unknown,
): Promise<string | undefined> {
  const place = await placeOf($)
  const kept = await readLine($, place)

  if (kept.kind === 'none') return undefined

  const refusal = await refusalOf($, path, place, kept)

  if (
    refusal === undefined ||
    kept.kind !== 'line' ||
    kept.lapse !== 'changed' ||
    refusal !== blockOf(kept)
  ) {
    return refusal
  }

  // The refusal stands whatever becomes of its reason.
  return whyLapsed($, place, kept).then(
    why => `${refusal} ${why}`,
    () => refusal,
  )
}

async function refusalOf(
  $: EngineInterface,
  path: unknown,
  place: Place,
  kept: Kept,
): Promise<string | undefined> {
  if (typeof path !== 'string') throw new Error('the call names no file')

  const { root, isWorktree } = place
  const block = blockOf(kept)

  // Before anything is written, for the strays to be told by.
  if (kept.kind === 'line' && block !== undefined) {
    await ensureBaselines($, place).catch(() => undefined)
  }

  const named = await meant($, path)
  const cwd = await $.session.cwd()
  const home = isWorktree ? place.home : root
  const refusal = refusalFor(named, cwd, root, kept, home)
  // The first reading is the one this disk opens.
  const target = resolved(readingsOf(named, root)[0]!, cwd)
  const landing = await landingOf($, target)

  if (landing === undefined) {
    return (
      refusal ??
      `The factory can't tell where ${named} leads, so it was not written.`
    )
  }

  const realRoot = isWorktree ? root : place.home
  const inHome = within(landing.path, place.home)
  const inside = within(landing.path, realRoot) ?? inHome
  const isNamedKept = isKeptUnder(within(target, home))
  const other =
    inside !== null && (await isCopyToTell($, inside, place.home, block))
      ? await insideOther($, landing, place)
      : undefined
  const judged = (path: string | null | undefined) =>
    typeof path === 'string'
      ? refusalInCopy(path, kept, place.home, isWorktree)
      : undefined

  // A copy nested in the project is no part of it, but a name under the
  // project's own .factory/ is held by the project's rules as well.
  if (other !== undefined && !isNamedKept) return judged(other)
  if (refusal !== undefined) return refusal

  const refusedThere = refusalFor(
    landing.path,
    realRoot,
    realRoot,
    kept,
    place.home,
  )

  if (refusedThere !== undefined) return refusedThere
  if (isNamedKept && !isKeptUnder(inHome)) return block

  return judged(inside === null ? await insideOther($, landing, place) : other)
}
