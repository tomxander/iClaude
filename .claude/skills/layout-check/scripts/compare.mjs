// Holds the states of one app at one width beside its first one: nothing may
// jump, grow past the window or change size the wrong way.

/** So high is the window in px that a pane of this size stands in. */
const windowOf = size => (size.row === 20 ? 1000 : 900)

const MADE_LARGER = { zoom: 1, larger: 1, smaller: -1 }

/**
 * What may change where a state is there for it: a screen that is
 * zoomed, and the name over a laptop's, which stands in the middle.
 */
const mayMove = (key, name) =>
  (key === 'screen' && /known|lap|variants|zoom|larger|smaller/.test(name)) ||
  (key === 'name' && /^lap/.test(name))

/**
 * What is wrong between the states. `states` are measurements by name, and
 * one of them is `start`, which all others are held against.
 */
export function compared(states, { columns, size, isTyping }) {
  const { start } = states
  const found = []
  const say = (state, rule, detail) => found.push({ state, rule, detail })

  if (!start) return found

  const isWide = columns >= 72
  const isMeasured = size.cell >= 8 && isWide && !(columns === 72 && size.cell < 9)

  if (isMeasured && start.height > windowOf(size) + 1) {
    say('start', 'start taller than the window', String(start.height))
  }

  for (const [name, { height, places }] of Object.entries(states)) {
    if (isWide && height > start.height + 1) {
      say(name, 'taller than the start', String(height - start.height))
    }

    const way = MADE_LARGER[name]

    if (way && places.screen && start.places.screen) {
      const [from] = start.places.screen
      const [to] = places.screen

      if ((to - from) * way < 4) {
        say(name, 'goes the wrong way', `${from} to ${to}`)
      }
    }

    // Where two have room still, the chosen one has the one before it there.
    const [was] = states.known?.places.chosen ?? []
    const [is, count] = places.chosen ?? []

    if (/^(larger|smaller)$/.test(name) && was > 0 && is === 0 && count > 1) {
      say(name, 'jumps aside', `${was + 1} to ${is + 1}`)
    }

    if (isTyping) continue

    for (const [key, to] of Object.entries(places)) {
      if (key === 'chosen') continue

      // Not every state has it; then it is held against the first that does.
      const from =
        start.places[key] ??
        Object.values(states).find(each => each.places[key]).places[key]

      if (to.every((each, i) => Math.abs(each - from[i]) <= 1)) continue
      if (mayMove(key, name)) continue

      say(name, `moved ${key}`, `${from} to ${to}`)
    }
  }

  return found
}
