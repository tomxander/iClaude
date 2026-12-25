// What a page of a PDF or a letter of one of its fonts draws.

import { times } from './outline.mjs'
import { tokens } from './tokens.mjs'

/**
 * Runs drawing commands: `does` has a function for each it knows, given what
 * stood before it. Pictures within the text are not looked for.
 */
export function perform(text, does) {
  let held = []
  // A list is kept as one thing.
  let list

  for (const token of tokens(text)) {
    const word = token?.word

    if (word === undefined) (list ?? held).push(token)
    else if (word === '[') list = []
    else if (word === ']') {
      held.push(list ?? [])
      list = undefined
    } else {
      does[word]?.(...held)
      held = []
    }
  }
}

const shapes = outline => {
  let at = [0, 0]
  const go = (command, ...points) => {
    at = points.slice(-2)
    outline.push([command, ...points])
  }

  return {
    m: (x, y) => go('m', x, y),
    l: (x, y) => go('l', x, y),
    c: (...points) => go('c', ...points),
    v: (...points) => go('c', ...at, ...points),
    y: (a, b, x, y) => go('c', a, b, x, y, x, y),
    h: () => outline.push(['z']),
    re: (x, y, w, h) => {
      go('m', x, y)
      go('l', x + w, y)
      go('l', x + w, y + h)
      go('l', x, y + h)
      outline.push(['z'])
    },
  }
}

/** Pictures, lines, shades, turns: what draws no letter that is a shape. */
const MORE = 'Do S s B b B* b* sh cm BI W W*'.split(' ')

/** The outline of a letter that is drawn by commands; none if in colours. */
export function drawnLetter(text) {
  const outline = []
  let isPlain = false
  let isMore = false
  const more = () => {
    isMore = true
  }

  perform(text, {
    ...shapes(outline),
    d1: () => {
      isPlain = true
    },
    ...Object.fromEntries(MORE.map(word => [word, more])),
  })

  return isPlain && !isMore ? outline : undefined
}

/**
 * The letters a page sets in order, each with its font's name, its code and
 * where it is, as a matrix from the font's em to the page.
 */
export function lettersOn(text, fontOf) {
  const letters = []
  let now = [1, 0, 0, 1, 0, 0]
  const before = []
  let line = [1, 0, 0, 1, 0, 0]
  let pen = line
  let font
  let size = 0
  let [spacing, stretch, rise] = [0, 1, 0]

  const go = (x, y) => {
    line = times([1, 0, 0, 1, x, y], line)
    pen = line
  }
  const on = by => {
    pen = times([1, 0, 0, 1, by * stretch, 0], pen)
  }
  const show = ({ hex }) => {
    const { wide, widthOf } = fontOf(font)

    for (let i = 0; i + wide <= hex.length; i += wide) {
      const code = parseInt(hex.slice(i, i + wide), 16)
      const w = widthOf(code)

      letters.push({
        font,
        code,
        at: times(times([size * stretch, 0, 0, size, 0, rise], pen), now),
        w,
      })
      on(w * size + spacing)
    }
  }

  perform(text, {
    q: () => before.push(now),
    Q: () => {
      now = before.pop() ?? now
    },
    cm: (...matrix) => {
      now = times(matrix, now)
    },
    BT: () => {
      pen = line = [1, 0, 0, 1, 0, 0]
    },
    Tm: (...matrix) => {
      pen = line = matrix
    },
    Tf: (name, of) => {
      font = name
      size = of
    },
    Tc: by => {
      spacing = by
    },
    Tz: by => {
      stretch = by / 100
    },
    Ts: by => {
      rise = by
    },
    Td: go,
    Tj: show,
    TJ: all =>
      all.forEach(each =>
        typeof each === 'number' ? on((-each / 1000) * size) : show(each),
      ),
  })

  return letters
}
