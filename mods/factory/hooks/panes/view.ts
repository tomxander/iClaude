import type { EngineInterface } from 'claude-code'

import type { Letter, StateName, View } from '../../types'

const VIEW = { plugin: 'factory', key: 'view' } as const

const START: View = {
  tab: 'screens',
  width: 390,
  state: 'default',
  pick: 'original',
  section: 0,
}

/** What the studio shows; read while drawing, it is drawn again as it moves. */
export async function viewOf($: EngineInterface): Promise<View> {
  const { value } = await $.state.get(VIEW)

  return { ...START, ...value }
}

/** Has the studio show something else. Another screen is shown from its top. */
export async function look(
  $: EngineInterface,
  change: Partial<View>,
): Promise<void> {
  const isOther = 'screen' in change
  // A field is left with what it stands in.
  const isLeft = 'tab' in change || 'part' in change
  const isTaller = isOther || 'width' in change || 'state' in change

  for (;;) {
    const { value, version } = await $.state.get(VIEW)
    const { isSet } = await $.state.set(
      VIEW,
      {
        ...START,
        ...value,
        ...(isOther && { pick: 'original' as const }),
        ...((isTaller || 'pick' in change) && { section: 0 }),
        ...(isLeft && { editing: null }),
        ...change,
      },
      { ifVersion: version },
    )

    if (isSet) break
  }

  // What is new to them is not begun in its middle.
  if (isLeft || isOther) {
    await $.ui.scroll({ in: 'studio', to: 'start' }).catch(() => undefined)
  }
}

export const STATE_TITLES: Record<StateName, string> = {
  default: 'Default',
  empty: 'Empty',
  loading: 'Loading',
  error: 'Error',
}

export const PICK_TITLES: Record<Letter | 'original', string> = {
  original: 'Original',
  a: 'A',
  b: 'B',
  c: 'C',
}
