/** A component as `system.md` lists it, on one line in its own words. */
export type Component = { name: string; what: string; states: string }

/** The start of a part that begins with the name of a state, or nearly so. */
const STATES_FROM =
  /[;.]\s+(?=(?:[\w-]+\s+){0,2}(?:default|rest|normal|hover|focus|focused|pressed|active|disabled|selected|loading|empty|error)\b|(?:on|off|open|closed)\b)/i

const bare = (text: string) => text.replace(/\*\*|__|`/g, '').trim()

/**
 * Reads `- Name: what it is for; its states` under `## Components`. Claude may
 * write whole sentences there: the states are what follows the first named.
 */
export function componentsIn(text: string): Component[] {
  const lines: string[] = []
  let isListed = false

  for (const line of text.split(/\r?\n/)) {
    if (/^##?\s/.test(line)) isListed = /^##\s+components\s*$/i.test(line)
    else if (isListed && /^\s?[-*+]\s+\S/.test(line)) {
      lines.push(line.replace(/^\s?[-*+]\s+/, ''))
    } else if (isListed && lines.length > 0 && /^\s+\S/.test(line)) {
      // It goes on from the line before.
      lines.push(`${lines.pop()} ${line.trim()}`)
    }
  }

  return lines.map(line => {
    const [name = '', ...rest] = line.split(':')
    const text = rest.join(':')
    const found = STATES_FROM.exec(text)

    return {
      name: bare(name),
      what: bare(found ? text.slice(0, found.index) : text),
      states: bare(found ? text.slice(found.index + found[0].length) : ''),
    }
  })
}
