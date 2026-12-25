/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { ClientSurface } from 'claude-code'

/** How wide what it lies over is, and how wide a column was so far, in px. */
type Props = { wide: number; cell: number }

/** Two that are nearer than this are one, measured twice. */
const NEAR = 0.05

/**
 * Lies over something of so many pixels and tells how wide a column is, which
 * only what is drawn in the window knows.
 */
export default function Ruler(
  { wide, cell }: Props,
  surface: ClientSurface<number>,
) {
  const { Box } = surface.elements
  const now =
    surface.columns > 0 ? Math.round((wide / surface.columns) * 100) / 100 : 0

  if (now > 0 && Math.abs(now - cell) > NEAR) surface.post({ cell: now })

  return <Box width="100%" height="100%" />
}
