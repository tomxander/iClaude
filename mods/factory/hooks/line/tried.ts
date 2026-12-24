import type { EngineInterface } from 'claude-code'

import type { Going, Tried } from '../../types'
import { isAside } from './going'
import { fingerprint, isRecord, keepRecord } from './keep'
import type { Kept, Sums } from './keep'
import { triedKey } from './place'

const GOING = { plugin: 'factory', key: 'going' } as const

const isEdit = (value: unknown) =>
  isRecord(value) &&
  [value.name, value.from, value.to].every(each => typeof each === 'string')

/** The last change of the person's own that is not checked or not fit yet. */
export async function triedOf(
  $: EngineInterface,
  home: string,
): Promise<Tried | undefined> {
  const value = await $.store.get(triedKey(home)).catch(() => undefined)

  return isRecord(value) &&
    typeof value.version === 'number' &&
    typeof value.told === 'string' &&
    (value.print === undefined || typeof value.print === 'string') &&
    Array.isArray(value.edits) &&
    value.edits.every(isEdit)
    ? (value as Tried)
    : undefined
}

/** Keeps it where another session finds it, should this one end meanwhile. */
export async function noteTried(
  $: EngineInterface,
  home: string,
  tried: Tried,
): Promise<void> {
  await keepRecord($, home, () => $.store.set(triedKey(home), tried))
}

export async function forgetTried(
  $: EngineInterface,
  home: string,
): Promise<void> {
  await $.store.delete(triedKey(home))
}

/** Whether Claude was asked for something that the design is at work for. */
const isAsked = (going: Going | null | undefined) =>
  going != null && going.is !== 'missed' && !isAside(going.what)

/**
 * The person's own change that has the design at work, where nobody else has
 * had a hand in it: Claude was not asked to mend it, and the files are as the
 * change left them. Such a design is theirs to change on, whatever else runs.
 */
export async function ownTry(
  $: EngineInterface,
  home: string,
  { line, version }: Kept & { kind: 'line' },
  sums?: Sums,
): Promise<Tried | undefined> {
  if (line.station !== 'design' || line.status.design !== 'working') {
    return undefined
  }

  const tried = await triedOf($, home)
  const { value: going } = await $.state.get(GOING)

  if (!tried || tried.version !== version || isAsked(going)) return undefined
  // Not known: the change was cut short, one way or the other.
  if (tried.print === undefined) return tried

  const print = await fingerprint($, home, 'design', sums).catch(
    () => undefined,
  )

  return print === tried.print ? tried : undefined
}
