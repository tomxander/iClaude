// TrueType outlines, and where the tables of a font file are.

import { moved } from './outline.mjs'

const DEEPEST = 6

/** The tables of a font file by name. */
export function tablesOf(bytes) {
  const tables = new Map()

  for (let i = 0; i < bytes.readUInt16BE(4); i++) {
    const at = 12 + i * 16
    const from = bytes.readUInt32BE(at + 8)

    tables.set(
      bytes.toString('latin1', at, at + 4),
      bytes.subarray(from, from + bytes.readUInt32BE(at + 12)),
    )
  }

  return tables
}

/** The points of a simple glyph, one list for each line around. */
function contoursOf(glyph, count) {
  const ends = Array.from({ length: count }, (_, i) =>
    glyph.readUInt16BE(10 + i * 2),
  )
  const total = (ends.at(-1) ?? -1) + 1
  const flags = []
  let at = 10 + count * 2
  at += 2 + glyph.readUInt16BE(at)

  while (flags.length < total) {
    const flag = glyph.readUInt8(at++)
    const again = flag & 8 ? glyph.readUInt8(at++) : 0

    for (let i = 0; i <= again; i++) flags.push(flag)
  }

  // Each step is a byte with its sign in a flag, two bytes, or none.
  const steps = (isByte, isSame) => {
    let place = 0

    return flags.map(flag => {
      if (flag & isByte) {
        place += flag & isSame ? glyph.readUInt8(at) : -glyph.readUInt8(at)
        at += 1
      } else if (!(flag & isSame)) {
        place += glyph.readInt16BE(at)
        at += 2
      }

      return place
    })
  }
  const xs = steps(2, 16)
  const ys = steps(4, 32)

  return ends.map((end, i) => {
    const from = i === 0 ? 0 : ends[i - 1] + 1

    return flags.slice(from, end + 1).map((flag, j) => ({
      x: xs[from + j],
      y: ys[from + j],
      isOn: (flag & 1) === 1,
    }))
  })
}

const between = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, isOn: true })

/** One line around as commands: two points off it have one on it between. */
function drawn(points) {
  if (points.length < 2) return []

  const all = points.flatMap((point, i) => {
    const before = points.at(i - 1)

    return point.isOn || before.isOn ? [point] : [between(before, point), point]
  })
  const first = all.findIndex(({ isOn }) => isOn)
  const [start, ...rest] = [...all.slice(first), ...all.slice(0, first)]
  const commands = [['m', start.x, start.y]]
  let off

  for (const point of [...rest, start]) {
    if (!point.isOn) off = point
    else if (off) {
      commands.push(['q', off.x, off.y, point.x, point.y])
      off = undefined
    } else commands.push(['l', point.x, point.y])
  }

  return [...commands, ['z']]
}

/** The parts of a composite glyph, each with how it is turned and moved. */
function partsOf(glyph) {
  const parts = []
  let at = 10
  let flags

  do {
    flags = glyph.readUInt16BE(at)
    const id = glyph.readUInt16BE(at + 2)
    const isWide = flags & 1
    const [x, y] = isWide
      ? [glyph.readInt16BE(at + 4), glyph.readInt16BE(at + 6)]
      : [glyph.readInt8(at + 4), glyph.readInt8(at + 5)]
    const part = () => glyph.readInt16BE((at += 2) - 2) / 16384
    let turn = [1, 0, 0, 1]

    at += isWide ? 8 : 6
    if (flags & 8) {
      const by = part()
      turn = [by, 0, 0, by]
    } else if (flags & 0x40) turn = [part(), 0, 0, part()]
    else if (flags & 0x80) turn = [part(), part(), part(), part()]

    // Without the second flag they are points to lay on each other.
    if (!(flags & 2)) throw new Error('a glyph is put together by points')
    parts.push({ id, at: [...turn, x, y] })
  } while (flags & 0x20)

  return parts
}

/** Draws a glyph of a TrueType font, in parts of its em. */
export function trueType(tables) {
  const head = tables.get('head')
  const loca = tables.get('loca')
  const glyf = tables.get('glyf')
  const em = head.readUInt16BE(18)
  const isLong = head.readInt16BE(50) === 1
  const place = id =>
    isLong ? loca.readUInt32BE(id * 4) : loca.readUInt16BE(id * 2) * 2

  const outline = (id, depth = 0) => {
    const [from, to] = [place(id), place(id + 1)]

    if (to <= from) return []
    if (depth > DEEPEST) throw new Error('a glyph is nested too deep')

    const glyph = glyf.subarray(from, to)
    const count = glyph.readInt16BE(0)

    return count >= 0
      ? contoursOf(glyph, count).flatMap(drawn)
      : partsOf(glyph).flatMap(part =>
          moved(outline(part.id, depth + 1), part.at),
        )
  }

  return {
    outline: id => moved(outline(id), [1 / em, 0, 0, 1 / em, 0, 0]),
    isBold: (head.readUInt16BE(44) & 1) === 1,
  }
}
