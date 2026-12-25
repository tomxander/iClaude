// The tiles a background is painted in.

import { lengthOf, split } from './values.mjs'

/** The most tiles of one background that are drawn. */
const MOST_TILES = 400

/**
 * How large one tile is. `own` is the size a picture has by itself, as
 * `[width, height]`; a gradient has none and takes the whole area.
 */
function tileSize(area, size, own) {
  const [sizeX = 'auto', sizeY = 'auto'] = split(size, ' ')

  if (size === 'cover') return [area.w, area.h]
  if (size === 'contain') {
    const fit = own ? Math.min(area.w / own[0], area.h / own[1]) : 1

    return own ? [own[0] * fit, own[1] * fit] : [area.w, area.h]
  }

  const w = sizeX === 'auto' ? undefined : lengthOf(sizeX, area.w)
  const h = sizeY === 'auto' ? undefined : lengthOf(sizeY, area.h)

  if (!own) return [w ?? area.w, h ?? area.h]

  return [
    w ?? (h === undefined ? own[0] : (h * own[0]) / own[1]),
    h ?? (w === undefined ? own[1] : (w * own[1]) / own[0]),
  ]
}

/** The areas a layer is painted in: the whole, or the tiles of its size. */
export function tilesOf(area, size, position, repeat, own) {
  const [w, h] = tileSize(area, size, own)

  if (!own && w === area.w && h === area.h) return [area]
  if (!(w > 0.2 && h > 0.2)) return []
  const [placeX = '0%', placeY = '0%'] = split(position, ' ')
  const [x, y] = [lengthOf(placeX, area.w - w), lengthOf(placeY, area.h - h)]
  const [repeatX, repeatY = repeat === 'repeat-x' ? 'no-repeat' : repeat] =
    repeat.split(' ')
  const along = (at, step, whole, how) => {
    if (/^(no-repeat)$/.test(how)) return [at]
    const first = at - Math.ceil(at / step - 1e-6) * step
    return Array.from(
      {
        length: Math.min(
          Math.ceil((whole - first) / step - 1e-6),
          MOST_TILES + 1,
        ),
      },
      (_, i) => first + i * step,
    )
  }
  const across = along(
    x,
    w,
    area.w,
    repeat === 'repeat-y' ? 'no-repeat' : repeatX,
  )
  const down = along(y, h, area.h, repeat === 'repeat-y' ? 'repeat' : repeatY)
  if (across.length * down.length > MOST_TILES) return []

  return down.flatMap(dy =>
    across.map(dx => ({ x: area.x + dx, y: area.y + dy, w, h })),
  )
}
