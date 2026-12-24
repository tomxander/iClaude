// What only the page can tell: a colour as rgb, a font's height, a text's
// width. All of a drawing-up is asked at once, and it is then done anew.

const KINDS = ['colours', 'fonts', 'cuts', 'widths']

let answers
let missing

/** What the page said of `key`, or `meanwhile` until it is asked. */
export function look(kind, key, meanwhile) {
  const known = answers[kind].get(key)
  if (known === undefined) missing[kind].add(key)

  return known ?? meanwhile
}

/** Whether something is still to be asked, and what is drawn up provisional. */
export const isAsking = () => KINDS.some(kind => missing[kind].size > 0)

/** What `draw` comes to once `ask` has answered all it looks up. */
export async function answered(draw, ask) {
  answers = Object.fromEntries(KINDS.map(kind => [kind, new Map()]))

  for (let round = 0; round < 7; round++) {
    missing = Object.fromEntries(KINDS.map(kind => [kind, new Set()]))

    const drawn = draw()
    const asked = Object.fromEntries(
      KINDS.map(kind => [kind, [...missing[kind]]]),
    )

    if (KINDS.every(kind => asked[kind].length === 0)) return drawn

    const told = await ask(asked)

    for (const kind of KINDS) {
      asked[kind].forEach((key, at) => answers[kind].set(key, told[kind][at]))
    }
  }

  throw new Error('the page could not be measured')
}
