// Outlines: lists of `[command, ...numbers]` with `m`, `l`, `q`, `c` and `z`,
// each point as it is and not from the one before.

/** `then` after `first`, both as PDF writes a matrix. */
export const times = ([a, b, c, d, e, f], [g, h, i, j, k, l]) => [
  a * g + b * i,
  a * h + b * j,
  c * g + d * i,
  c * h + d * j,
  e * g + f * i + k,
  e * h + f * j + l,
]

export const moved = (outline, [a, b, c, d, e, f]) =>
  outline.map(([command, ...points]) => {
    const at = [command]

    for (let i = 0; i < points.length; i += 2) {
      const [x, y] = [points[i], points[i + 1]]

      at.push(a * x + c * y + e, b * x + d * y + f)
    }

    return at
  })

/** How far off a curve of the lower kind may be, of a thousandth of the em. */
const NEAR = 2

/** A cubic curve that is a quadratic one written as such, as that. */
function lowered([x0, y0], [command, x1, y1, x2, y2, x, y]) {
  if (command !== 'c') return undefined

  const [ax, ay] = [(3 * x1 - x0) / 2, (3 * y1 - y0) / 2]
  const [bx, by] = [(3 * x2 - x) / 2, (3 * y2 - y) / 2]

  return Math.abs(ax - bx) <= NEAR && Math.abs(ay - by) <= NEAR
    ? ['q', (ax + bx) / 2, (ay + by) / 2, x, y]
    : undefined
}

/**
 * An outline as path data: whole numbers, each from the point before, a
 * command that goes on written once. What comes to no length is left out.
 */
export function written(outline) {
  let path = ''
  let last = ''
  let [x, y] = [0, 0]
  let start = [0, 0]
  let exact = [0, 0]

  for (const [i, each] of outline.entries()) {
    if (each[0] === 'z') {
      if (last !== 'z' && last !== '') path += 'z'
      last = 'z'
      ;[x, y] = start
      exact = start
      continue
    }

    const [command, ...points] = lowered(exact, each) ?? each
    const steps = points.map((at, i) => Math.round(at) - (i % 2 ? y : x))

    if (!steps.every(Number.isFinite)) throw new Error('no outline')
    exact = points.slice(-2)
    // A corner on top of the last one, save for the first of a shape.
    if (command !== 'm' && steps.every(step => step === 0)) continue
    // The end of a shape draws the way back by itself.
    if (
      command === 'l' &&
      outline[i + 1]?.[0] === 'z' &&
      x + steps[0] === start[0] &&
      y + steps[1] === start[1]
    ) {
      continue
    }

    path += command === last && command !== 'm' ? '' : command
    path += steps
      .map((step, i) =>
        step < 0 || (i === 0 && !/\d$/.test(path)) ? step : ` ${step}`,
      )
      .join('')
    x += steps.at(-2)
    y += steps.at(-1)
    if (command === 'm') start = [x, y]
    last = command
  }

  return path === '' || last === 'z' ? path : `${path}z`
}
