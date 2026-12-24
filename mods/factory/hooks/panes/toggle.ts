import type { EngineInterface } from 'claude-code'

/** The factory's panes, by the names Claude Code knows them by. */
export type PaneId = 'factory' | 'studio'

/** What each asks for; a surface gives what it has. */
const SEATS: Record<PaneId, { title: string; columns: number; rows: number }> = {
  // Enough for the two longest buttons on one row, and above the prompt for
  // all of a ready station.
  factory: { title: 'Factory', columns: 52, rows: 20 },
  // Pictures take all the room there is.
  studio: { title: 'Studio', columns: 120, rows: 60 },
}

/**
 * Shows the pane in front, for the person's own command or press alone, which
 * seats it at any width. Where nothing can show it, none is left waiting to
 * come up later by itself.
 */
export async function showPane(
  $: EngineInterface,
  id: PaneId,
): Promise<boolean> {
  const panes = await $.ui.panes().catch(() => [])
  const pane = panes.find(each => each.id === id)

  if (pane?.isPlaced && pane.isShown) return true
  // One behind another pane is only brought forward by opening it anew.
  if (pane) await $.ui.close({ id }).catch(() => undefined)

  const isPlaced = await $.ui.open({ id, ...SEATS[id] }).then(
    opened => opened.isPlaced,
    () => false,
  )

  if (!isPlaced) await $.ui.close({ id }).catch(() => undefined)

  return isPlaced
}

/** Hides the pane where the person sees it, and shows it otherwise. */
export async function togglePane(
  $: EngineInterface,
  id: PaneId,
): Promise<'shown' | 'hidden' | 'unplaced'> {
  const panes = await $.ui.panes().catch(() => [])

  if (panes.some(each => each.id === id && each.isPlaced && each.isShown)) {
    await $.ui.close({ id }).catch(() => undefined)

    return 'hidden'
  }

  return (await showPane($, id)) ? 'shown' : 'unplaced'
}
