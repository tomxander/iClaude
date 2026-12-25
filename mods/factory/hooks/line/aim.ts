import type { Piece } from '../../types'
import { movedTo } from '../docs/markup'
import type { Look, Splice } from '../docs/markup'

/** Presses of plus or minus that come sooner than this are one change. */
const TOGETHER_MS = 1000

/** Places a part had, for a press on a drawing from before the change. */
const MOST_PLACES = 20

/** What a value is, or is to be: four of what has sides or corners. */
export type Amount = number | number[] | string

/**
 * What presses of plus and minus came to so far, before any file says so: the
 * next press counts on from it, and what is drawn meanwhile shows it.
 */
export type Aim = {
  file: string
  what: Look | `--${string}` // a setting of a part, or a token
  at: number // of the part in the file; 0 for a token
  before: number[] // where it was
  value: Amount
  first: Amount // what the run began with
  run: string // the one step of undo that they are
  reach: string // what they are a change of; with another a new run begins
  until: number
  flying: number // those not written yet
}

let aims: Aim[] = []

const isLive = ({ flying, until }: Aim, now: number) => flying > 0 || now < until

const find = (file: string, what: Aim['what'], at: number, now: number) => {
  const its = aims.filter(
    aim => aim.file === file && aim.what === what && isLive(aim, now),
  )

  return (
    its.find(aim => aim.at === at) ?? its.find(aim => aim.before.includes(at))
  )
}

/**
 * Notes a press: `step` makes the next value of the one there is now, and is
 * told what the presses before it began with.
 */
export function aimAt<T extends Amount>(
  now: number,
  { file, what, at, reach }: Pick<Aim, 'file' | 'what' | 'at' | 'reach'>,
  from: T,
  step: (value: T, first: T) => T,
): { aim: Aim; was: T; value: T } {
  const known = find(file, what, at, now)
  const was = (known?.value ?? from) as T
  const isOn = known !== undefined && known.reach === reach
  const first = (isOn ? known.first : was) as T
  const value = step(was, first)

  aims = aims.filter(aim => aim !== known && isLive(aim, now))

  const aim: Aim = known ?? {
    file, what, at, before: [], value, first, run: '', reach, until: 0, flying: 0,
  }

  if (aim.run === '' || aim.reach !== reach) aim.run = crypto.randomUUID()
  Object.assign(aim, {
    value, first, reach, until: now + TOGETHER_MS, flying: aim.flying + 1,
  })
  aims.push(aim)

  return { aim, was, value }
}

/** Whether all presses of it are written now; one that failed ends it. */
export function landed(aim: Aim, isDone: boolean): boolean {
  aim.flying--
  if (!isDone) aims = aims.filter(each => each !== aim)

  return aim.flying === 0
}

/** Ends them all, or those of some settings of one part. */
export function endAims(
  of?: { file: string; at: number; what: string[] },
): void {
  aims = of
    ? aims.filter(
        ({ file, at, before, what }) =>
          file !== of.file ||
          !of.what.includes(what) ||
          (at !== of.at && !before.includes(of.at)),
      )
    : []
}

/** Has them follow their part where a change of its file moved it. */
export function moveAims(file: string, splices: Splice[]): void {
  for (const aim of aims) {
    if (aim.file !== file || aim.what.startsWith('--')) continue

    const to = movedTo(splices, aim.at)

    if (to === aim.at) continue
    aim.before = [...aim.before, aim.at].slice(-MOST_PLACES)
    aim.at = to
  }
}

/** What of a part's looks was pressed for and may not be in its file yet. */
export function aimedOf(file: string, at: number, now: number): Partial<Piece> {
  const looks: Partial<Piece> = {}

  for (const aim of aims) {
    if (aim.file !== file || aim.at !== at || !isLive(aim, now)) continue
    Object.assign(looks, lookOf(aim))
  }

  return looks
}

/** The same as the part has it. */
export const lookOf = ({ what, value }: Pick<Aim, 'what' | 'value'>): Partial<Piece> =>
  what === 'radius' && Array.isArray(value)
    ? { radius: value[0]!, corners: value as [number, number, number, number] }
    : { [what]: value }

/** The value a token is to have, or undefined where nothing was pressed. */
export const aimedToken = (
  file: string,
  name: string,
  now: number,
): string | undefined =>
  find(file, name as `--${string}`, 0, now)?.value as string | undefined
