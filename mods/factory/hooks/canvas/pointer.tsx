/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { ClientSurface } from 'claude-code'

/** What can be pressed: x, y, width, height, each a share of the picture. */
export type Spot = { box: [number, number, number, number]; post: unknown }

/** `isWalk`: a press that leads nowhere shows what does lead on. */
type Props = { spots: Spot[]; picked: number; isWalk?: boolean }

const ALL = -2

/** Lies over a picture: outlines what is pointed at, posts what is pressed. */
export default function Pointer(
  props: Props,
  surface: ClientSurface<number>,
) {
  const { Box } = surface.elements
  const { spots } = props
  const over = surface.state ?? -1

  /** The smallest there, which is the innermost; of two alike the later. */
  const spotAt = (x: number, y: number) => {
    let found = -1
    let least = Infinity

    spots.forEach(({ box: [left, top, wide, tall] }, at) => {
      const isIn =
        x >= left && x <= left + wide && y >= top && y <= top + tall

      if (isIn && wide * tall <= least) {
        found = at
        least = wide * tall
      }
    })

    return found
  }

  surface.onPointer(event => {
    if (event.type === 'leave') return surface.setState(-1)
    if (event.type === 'enter' || surface.columns === 0) return

    const at = spotAt(
      (event.fine?.x ?? event.x + 0.5) / surface.columns,
      (event.fine?.y ?? event.y + 0.5) / surface.rows,
    )

    if (event.type === 'down' && at < 0 && props.isWalk) {
      surface.setState(ALL)
    } else if (event.type === 'down') {
      surface.post((spots[at]?.post ?? { none: true }) as never)
    } else if (at !== over && !(at < 0 && over === ALL)) {
      surface.setState(at)
    }
  })

  const shown = over === ALL ? spots : spots.slice(over, over + 1)

  return (
    <Box width="100%" height="100%">
      {over !== props.picked &&
        over !== -1 &&
        shown.map(({ box: [left, top, wide, tall] }) => (
          <Box
            position="absolute"
            left={left * surface.columns}
            top={top * surface.rows}
            width={wide * surface.columns}
            height={tall * surface.rows}
            borderStyle="single"
            borderColor="claude"
          />
        ))}
    </Box>
  )
}
