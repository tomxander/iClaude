import type { EngineInterface } from 'claude-code'

import type { Place } from '../../types'
import { act } from './act'
import { fingerprint, readLine } from './keep'
import { checkAsOwn } from './studio-edit'
import { noteTried } from './tried'

const OPEN = 'The design is open again.'

/**
 * Opens an approved design for the person to change, without setting Claude to
 * work. It is checked as a change of theirs is, so that it can be approved as
 * it stands too.
 */
export async function reopenDesign(
  $: EngineInterface,
  place: Place,
): Promise<string> {
  const { home } = place
  const text = await act($, { do: 'back', to: 'design', isOwn: true })
  const kept = await readLine($, place)

  if (
    kept.kind !== 'line' ||
    kept.line.station !== 'design' ||
    kept.line.status.design !== 'working'
  ) {
    return text
  }

  const print = await fingerprint($, home, 'design').catch(() => undefined)

  if (print === undefined) return text

  await noteTried($, home, {
    version: kept.version,
    print,
    told: OPEN,
    edits: [],
  })
  await checkAsOwn($)

  return `${OPEN} Press a part to change it, or ask Claude.`
}
