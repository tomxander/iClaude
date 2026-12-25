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

/** What the desktop app's studio shows for a tab named in a command. */
const MODES = {
  screens: 'design',
  flows: 'preview',
  system: 'design',
  critique: 'check',
} as const

const modeOf = ({ mode, tab = 'screens', pick = 'original' }: Partial<View>) =>
  mode ?? (pick === 'original' ? MODES[tab] : 'variants')

/** The key of the button that was pressed for this, of a tab or a part. */
const pressedFor = ({ tab, part }: Partial<View>): string | undefined =>
  part !== undefined
    ? `part-${part}`
    : tab === undefined || tab === 'screens'
      ? undefined
      : `tab-${tab}`

/**
 * Has the studio show something else, and answers what it shows then. Another
 * screen, tab or part is shown from its top.
 */
export async function look(
  $: EngineInterface,
  change: Partial<View>,
): Promise<View> {
  const isOther = 'screen' in change
  // A field is left with what it stands in.
  const isLeft = 'tab' in change || 'part' in change
  const isTaller =
    isOther ||
    ['width', 'state', 'step', 'job'].some(each => each in change)
  let view: View

  for (;;) {
    const { value, version } = await $.state.get(VIEW)
    const before = { ...START, ...value }
    // How far one went on is of one screen, of the variants, or of all.
    const isAnew =
      'isAll' in change ||
      (before.isAll && ('mode' in change || 'piece' in change)) ||
      (change.mode !== undefined &&
        change.mode !== before.mode &&
        [change.mode, before.mode].includes('variants'))

    view = {
      ...START,
      ...value,
      ...(isOther && { pick: 'original' as const }),
      ...((isTaller || isAnew || 'pick' in change) && { section: 0 }),
      ...(isLeft && { editing: null }),
      ...('tab' in change && { mode: modeOf(change) }),
      // What a long list was opened for is done with, and a zoom was of a width.
      ...(('part' in change || isOther) && { isMore: false }),
      ...('width' in change && { zoom: null }),
      // Another picture has other parts.
      ...((isTaller || 'tab' in change || 'mode' in change || 'pick' in change) && {
        piece: null,
        open: null,
        isOne: false,
        mark: null,
      }),
      // One that is opened is seen by itself.
      ...((isOther || 'tab' in change || 'mode' in change || 'piece' in change) && {
        isAll: false,
      }),
      // A field drawn by a key that was there before has its text of then.
      ...(change.editing && { fields: (value?.fields ?? 0) + 1 }),
      ...change,
    }

    const { isSet } = await $.state.set(VIEW, view, { ifVersion: version })

    if (isSet) break
  }

  // What is new to them is not begun in its middle.
  if (isLeft || isOther) {
    const key = pressedFor(change)

    // Where what had the keys is gone, the pane gives them to something in the
    // middle of what is new, and goes there: a scroll alone would not hold.
    if (key !== undefined) {
      await $.ui.focus({ requestId: 'studio', key }).catch(() => undefined)
    }
    await $.ui.scroll({ in: 'studio', to: 'start' }).catch(() => undefined)
  }

  return view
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
