import type { EngineInterface } from 'claude-code'

/** The line pane, as Claude Code knows it. */
export const PANE = 'factory'

/** Enough for a station with its count and version on one row. */
const COLUMNS = 48

/** What a ready station takes, for the pane above the prompt to show it all. */
const ROWS = 20

/**
 * Hides the pane where the person sees it, and shows it otherwise: for their
 * own command alone, which seats it at any width. Where nothing can show it,
 * none is left waiting to come up later by itself.
 */
export async function togglePane(
  $: EngineInterface,
): Promise<'shown' | 'hidden' | 'unplaced'> {
  const panes = await $.ui.panes().catch(() => [])
  const pane = panes.find(({ id }) => id === PANE)

  // One behind another pane is only brought forward by opening it anew.
  if (pane) await $.ui.close({ id: PANE }).catch(() => undefined)
  if (pane?.isPlaced && pane.isShown) return 'hidden'

  const isPlaced = await $.ui
    .open({ id: PANE, title: 'Factory', columns: COLUMNS, rows: ROWS })
    .then(
      opened => opened.isPlaced,
      () => false,
    )

  if (isPlaced) return 'shown'

  await $.ui.close({ id: PANE }).catch(() => undefined)

  return 'unplaced'
}
