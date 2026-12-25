import type { EngineInterface } from 'claude-code'

import type { Line, Place } from '../../types'
import {
  contentPrint,
  designPaths,
  dropBaselines,
  readLine,
} from '../line/keep'
import type { Kept } from '../line/keep'
import { isApprovable } from '../line/moves'

const KEY = { plugin: 'factory', key: 'frozen' } as const

/** The most files one note names. */
const MOST_NAMED = 20

type Prints = Record<string, string>

/**
 * The files of the stations the line says the person approved, as paths from
 * `.factory/`, each with the SHA-256 of what it holds now.
 */
async function printsOf(
  $: EngineInterface,
  home: string,
  { status }: Line,
): Promise<Prints> {
  const paths = [
    ...(status.brief === 'approved' ? ['brief.md'] : []),
    ...(status.design === 'approved'
      ? (await designPaths($, home)).filter(
          path => !path.startsWith('design/variants/'),
        )
      : []),
  ].sort()
  const prints: Prints = {}

  for (const path of paths) {
    const print = await contentPrint($, `${home}/.factory/${path}`)

    if (print !== null) prints[path] = print
  }

  return prints
}

/** The files that are not in both as the same, by their names for Claude. */
const differing = (before: Prints, now: Prints) =>
  [...new Set([...Object.keys(before), ...Object.keys(now)])]
    .filter(path => before[path] !== now[path])
    .sort()
    .map(path => `.factory/${path}`)

const named = (files: string[]) =>
  files.length > MOST_NAMED
    ? `${files.slice(0, MOST_NAMED).join(', ')} and ${files.length - MOST_NAMED} more`
    : files.join(', ')

const HOLDS_AGAIN =
  'The approved files under .factory/ are as the person approved them again, so the approval holds and app code may be written.'

/** The same short of Build, where only the brief can have been put back. */
const BRIEF_HOLDS =
  'The brief is as the person approved it again, so that approval holds. The design still waits for their approval, and app code with it.'

/**
 * What Claude is to be told of the approved files: that they changed, or
 * `isBack`, that they are as approved again. `tell` once it was said.
 */
export type Lapsed = { note: string; isBack?: true; tell: () => Promise<void> }

/**
 * Looks at the files the person approved. While every approval holds they are
 * kept as they are, for a change to be told by. Where one has lapsed since by
 * a change of them, answers what Claude is to be told of it, once: which files,
 * and that putting them back brings the approval back. A lapse that was there
 * before this session looked is nobody's here, and is not told of.
 */
export async function watchFrozen(
  $: EngineInterface,
  place: Place,
): Promise<Lapsed | undefined> {
  const kept = await readLine($, place)
  const { value: held } = await $.state.get(KEY)

  if (kept.kind !== 'line') {
    if (held) await $.state.set(KEY, null)

    return undefined
  }

  const now = await printsOf($, place.home, kept.claimed ?? kept.line)

  if (!kept.lapse) {
    const isBack =
      held?.told !== undefined && differing(held.files, now).length === 0

    if (!held || held.told !== undefined || differing(held.files, now).length > 0) {
      await $.state.set(KEY, { files: now })
    }

    if (!isBack) return undefined

    // Short of Build app code waits still, and what was written of it too
    // early holds the design's approval back as before.
    if (isApprovable(kept.line.station)) {
      return { note: BRIEF_HOLDS, isBack: true, tell: async () => undefined }
    }

    // What was written while the block was back is the app's, and no stray.
    await dropBaselines($, place.home).catch(() => undefined)
    await $.state
      .set({ plugin: 'factory', key: 'strays' }, { paths: [], isWatchOff: false })
      .catch(() => undefined)

    return { note: HOLDS_AGAIN, isBack: true, tell: async () => undefined }
  }

  if (kept.lapse !== 'changed' || !held) return undefined

  const files = differing(held.files, now)
  const told = files.join('\n')

  if (files.length === 0 || held.told === told) return undefined

  const { station } = kept.line
  // Where the line had not reached Build, app code was waiting already.
  const blocked =
    kept.claimed && !isApprovable(kept.claimed.station)
      ? ', and app code is blocked until it does'
      : ''
  const [file, they, were] =
    files.length === 1 ? ['file', 'it', 'was'] : ['files', 'they', 'were']

  return {
    note: `${files.length === 1 ? 'An approved file' : 'Approved files'} changed: ${named(files)}. The person's approval of the ${station} no longer holds${blocked}. If a command of yours did it (a formatter or a line-ending fix, say), put the ${file} back exactly as ${they} ${were}, and the approval holds again; don't call the station tool with "revise". If you can't, or it was not you, tell the person, who has to approve the ${station} again. Keep formatters, linters and every other tool off .factory/.`,
    tell: async () => {
      await $.state.set(KEY, { files: held.files, told })
    },
  }
}

/**
 * Why a write is refused at a station the person had approved, for the
 * refusal to say it: which files changed, as far as this session saw them
 * whole, and how the approval comes back.
 */
export async function whyLapsed(
  $: EngineInterface,
  place: Place,
  kept: Kept & { kind: 'line' },
): Promise<string> {
  const { station } = kept.line
  const { value: held } = await $.state.get(KEY)
  const files = held
    ? differing(
        held.files,
        await printsOf($, place.home, kept.claimed ?? kept.line),
      )
    : []
  const [what, it, they, were] =
    files.length === 1
      ? [named(files), 'it', 'it', 'was']
      : [files.length === 0 ? 'its files' : named(files), 'them', 'they', 'were']

  return `The person had approved the ${station}, but ${what} changed after that. If a command of yours changed ${it}, put ${it} back exactly as ${they} ${were}, and the approval holds again; don't call the station tool with "revise". Otherwise tell the person, who approves it again with /factory approve.`
}
