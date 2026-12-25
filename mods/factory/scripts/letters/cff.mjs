// Outlines of a CFF font, the kind an `.otf` has: Type 2 charstrings.

/** The most steps one glyph may take, for one that calls itself. */
const MOST_STEPS = 50_000
const DEEPEST = 10

/** The entries of an index and where it ends. */
function indexAt(bytes, at) {
  const count = bytes.readUInt16BE(at)

  if (count === 0) return { all: [], end: at + 2 }

  const wide = bytes.readUInt8(at + 2)
  const base = at + 2 + (count + 1) * wide
  const place = i => base + bytes.readUIntBE(at + 3 + i * wide, wide)

  return {
    all: Array.from({ length: count }, (_, i) =>
      bytes.subarray(place(i), place(i + 1)),
    ),
    end: place(count),
  }
}

/** A number of a dictionary that is written out, half a byte each sign. */
function realAt(bytes, at) {
  let text = ''

  for (;;) {
    const byte = bytes.readUInt8(at++)

    for (const half of [byte >> 4, byte & 15]) {
      if (half === 15) return { value: Number(text), at }
      text += '0123456789.EE -'[half] + (half === 12 ? '-' : '')
    }
  }
}

function dictionaryOf(bytes) {
  const all = new Map()
  let held = []
  let at = 0

  while (at < bytes.length) {
    const byte = bytes.readUInt8(at++)

    if (byte <= 21) {
      all.set(byte === 12 ? 1200 + bytes.readUInt8(at++) : byte, held)
      held = []
    } else if (byte === 28) held.push(bytes.readInt16BE((at += 2) - 2))
    else if (byte === 29) held.push(bytes.readInt32BE((at += 4) - 4))
    else if (byte === 30) {
      const real = realAt(bytes, at)
      held.push(real.value)
      at = real.at
    } else if (byte <= 246) held.push(byte - 139)
    else if (byte <= 250) held.push((byte - 247) * 256 + bytes.readUInt8(at++) + 108)
    else held.push(-(byte - 251) * 256 - bytes.readUInt8(at++) - 108)
  }

  return all
}

/** The glyph each character id of the font is, where it goes by those. */
function charsetOf(bytes, at, count) {
  const glyphs = new Map([[0, 0]])
  const kind = bytes.readUInt8(at++)
  let glyph = 1

  while (glyph < count) {
    const first = bytes.readUInt16BE(at)
    const more =
      kind === 0 ? 0 : kind === 1 ? bytes.readUInt8(at + 2) : bytes.readUInt16BE(at + 2)

    at += 2 + kind
    for (let i = 0; i <= more; i++) glyphs.set(first + i, glyph++)
  }

  return glyphs
}

/** Which of its private parts each glyph goes by. */
function selectionOf(bytes, at) {
  if (bytes.readUInt8(at) === 0) return glyph => bytes.readUInt8(at + 1 + glyph)

  const count = bytes.readUInt16BE(at + 1)

  return glyph => {
    let i = 0
    while (i + 1 < count && bytes.readUInt16BE(at + 6 + i * 3) <= glyph) i++

    return bytes.readUInt8(at + 5 + i * 3)
  }
}

const bias = ({ length }) => (length < 1240 ? 107 : length < 33_900 ? 1131 : 32_768)

/** Runs a charstring and answers what it draws, in the font's own units. */
function run(code, shared, own) {
  const outline = []
  let held = []
  let [x, y] = [0, 0]
  let hints = 0
  let steps = 0
  let isDone = false
  const kept = []

  const line = (dx, dy) => outline.push(['l', (x += dx), (y += dy)])
  const curve = (ax, ay, bx, by, cx, cy) => {
    const [x1, y1] = [x + ax, y + ay]
    const [x2, y2] = [x1 + bx, y1 + by]

    outline.push(['c', x1, y1, x2, y2, (x = x2 + cx), (y = y2 + cy)])
  }
  const move = (dx, dy) => {
    if (outline.length > 0) outline.push(['z'])
    outline.push(['m', (x += dx), (y += dy)])
  }
  /** Curves that begin and end along an axis by turns. */
  const turning = isAcross => {
    for (let i = 0; i + 4 <= held.length; i += 4) {
      const [a, b, c, d] = held.slice(i, i + 4)
      const last = held.length - i === 5 ? held[i + 4] : 0

      if (isAcross) curve(a, 0, b, c, last, d)
      else curve(0, a, b, c, d, last)
      isAcross = !isAcross
    }
  }
  const stems = () => {
    hints += held.length >> 1
  }
  const flex = {
    34: ([a, b, c, d, e, f, g]) => {
      curve(a, 0, b, c, d, 0)
      curve(e, 0, f, -c, g, 0)
    },
    35: held => {
      curve(...held.slice(0, 6))
      curve(...held.slice(6, 12))
    },
    36: ([a, b, c, d, e, f, g, h, i]) => {
      curve(a, b, c, d, e, 0)
      curve(f, 0, g, h, i, -(b + d + h))
    },
    37: held => {
      const dx = held[0] + held[2] + held[4] + held[6] + held[8]
      const dy = held[1] + held[3] + held[5] + held[7] + held[9]
      const isAcross = Math.abs(dx) > Math.abs(dy)

      curve(...held.slice(0, 6))
      curve(...held.slice(6, 10), ...(isAcross ? [held[10], -dy] : [-dx, held[10]]))
    },
  }
  const sums = {
    9: () => held.push(Math.abs(held.pop())),
    10: () => held.push(held.pop() + held.pop()),
    11: () => held.push(-held.pop() + held.pop()),
    12: () => held.push((1 / held.pop()) * held.pop()),
    14: () => held.push(-held.pop()),
    18: () => held.pop(),
    20: () => {
      const at = held.pop()
      kept[at & 31] = held.pop()
    },
    21: () => held.push(kept[held.pop() & 31] ?? 0),
    24: () => held.push(held.pop() * held.pop()),
    27: () => held.push(held.at(-1)),
    28: () => held.push(held.pop(), held.pop()),
  }
  const draw = {
    1: stems,
    3: stems,
    18: stems,
    23: stems,
    // A width may stand before these, so they are read from the end.
    4: () => move(0, held.at(-1)),
    21: () => move(held.at(-2), held.at(-1)),
    22: () => move(held.at(-1), 0),
    5: () => {
      for (let i = 0; i + 2 <= held.length; i += 2) line(held[i], held[i + 1])
    },
    6: () => held.forEach((by, i) => (i % 2 ? line(0, by) : line(by, 0))),
    7: () => held.forEach((by, i) => (i % 2 ? line(by, 0) : line(0, by))),
    8: () => {
      for (let i = 0; i + 6 <= held.length; i += 6) curve(...held.slice(i, i + 6))
    },
    24: () => {
      const last = held.splice(-2)
      draw[8]()
      line(...last)
    },
    25: () => {
      const last = held.splice(-6)
      draw[5]()
      curve(...last)
    },
    26: () => {
      let first = held.length % 4 === 1 ? held.shift() : 0

      for (let i = 0; i + 4 <= held.length; i += 4) {
        curve(first, held[i], held[i + 1], held[i + 2], 0, held[i + 3])
        first = 0
      }
    },
    27: () => {
      let first = held.length % 4 === 1 ? held.shift() : 0

      for (let i = 0; i + 4 <= held.length; i += 4) {
        curve(held[i], first, held[i + 1], held[i + 2], held[i + 3], 0)
        first = 0
      }
    },
    30: () => turning(false),
    31: () => turning(true),
  }

  const walk = (code, depth) => {
    let at = 0

    if (depth > DEEPEST) throw new Error('a glyph calls itself')

    while (at < code.length && !isDone) {
      const byte = code.readUInt8(at++)

      if (++steps > MOST_STEPS) throw new Error('a glyph has no end')
      if (byte === 28) held.push(code.readInt16BE((at += 2) - 2))
      else if (byte === 255) held.push(code.readInt32BE((at += 4) - 4) / 65_536)
      else if (byte >= 251) held.push(-(byte - 251) * 256 - code.readUInt8(at++) - 108)
      else if (byte >= 247) held.push((byte - 247) * 256 + code.readUInt8(at++) + 108)
      else if (byte >= 32) held.push(byte - 139)
      else if (byte === 10 || byte === 29) {
        const all = byte === 10 ? own : shared
        walk(all[held.pop() + bias(all)], depth + 1)
      } else if (byte === 11) return
      else if (byte === 14) isDone = true
      else if (byte === 12) {
        const which = code.readUInt8(at++)

        if (sums[which]) sums[which]()
        else if (flex[which]) {
          flex[which](held)
          held = []
        } else throw new Error('a glyph has a step that is not known')
      } else {
        if (byte === 19 || byte === 20) {
          stems()
          at += (hints + 7) >> 3
        } else if (draw[byte]) draw[byte]()
        else throw new Error('a glyph has a step that is not known')
        held = []
      }
    }
  }

  walk(code, 0)
  if (outline.length > 0) outline.push(['z'])

  return outline
}

/** Draws a glyph of a CFF font by its character id, in parts of its em. */
export function compact(bytes) {
  const names = indexAt(bytes, bytes.readUInt8(2))
  const tops = indexAt(bytes, names.end)
  const shared = indexAt(bytes, indexAt(bytes, tops.end).end).all
  const top = dictionaryOf(tops.all[0])
  const glyphs = indexAt(bytes, top.get(17)[0]).all
  const isByIds = top.has(1230)
  const scaleOf = dictionary => dictionary.get(1207)?.[0]
  const ownOf = dictionary => {
    const [size, at] = dictionary.get(18) ?? [0, 0]
    const subrs = dictionaryOf(bytes.subarray(at, at + size)).get(19)?.[0]

    return {
      subrs: subrs ? indexAt(bytes, at + subrs).all : [],
      scale: scaleOf(top) ?? scaleOf(dictionary) ?? 0.001,
    }
  }
  const parts = isByIds
    ? indexAt(bytes, top.get(1236)[0]).all.map(each => ownOf(dictionaryOf(each)))
    : [ownOf(top)]
  const partOf = isByIds ? selectionOf(bytes, top.get(1237)[0]) : () => 0
  const charset = top.get(15)?.[0] ?? 0
  const ids =
    isByIds && charset > 2 ? charsetOf(bytes, charset, glyphs.length) : undefined

  return {
    outline: id => {
      const glyph = ids ? ids.get(id) : id
      const { subrs, scale } = parts[partOf(glyph)]

      return run(glyphs[glyph], shared, subrs).map(([command, ...points]) => [
        command,
        ...points.map(each => each * scale),
      ])
    },
  }
}
