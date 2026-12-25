import type { EngineInterface, RenderSurface } from 'claude-code'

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
 * What to ask for now. The desktop app's studio is a canvas between two lists,
 * which takes the window the person called it in; a terminal's stays beside
 * the chat.
 */
async function seatOf($: EngineInterface, id: PaneId) {
  const surfaces = await $.session
    .surfaces()
    .catch((): RenderSurface[] => [])

  return id === 'studio' && surfaces.includes('desktop')
    ? { ...SEATS.studio, columns: 160, placement: 'full' as const }
    : SEATS[id]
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

  const seat = await seatOf($, id)
  const isPlaced = await $.ui.open({ id, ...seat }).then(
    opened => opened.isPlaced,
    () => false,
  )

  if (!isPlaced) await $.ui.close({ id }).catch(() => undefined)

  return isPlaced
}

/**
 * Puts the keys on something the pane draws, after a press of the person's: a
 * click leaves them in the chat, where what is typed next would go to Claude.
 * Where they are not given, as with words in the prompt, all stays as it is.
 */
export async function takeKeys(
  $: EngineInterface,
  id: PaneId,
  key: string,
): Promise<void> {
  try {
    await $.ui.open({ id, ...(await seatOf($, id)), focus: true })
    await $.ui.focus({ requestId: id, key })
  } catch {
    // The field is there to be clicked.
  }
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
