/** A component as `system.md` lists it, on one line in its own words. */
export type Component = { name: string; what: string; states: string }

const bare = (text: string) => text.replace(/\*\*|__|`/g, '').trim()

/** Reads `- Name: what it is for; its states` under `## Components`. */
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
    const [what = '', ...states] = rest.join(':').split(';')

    return {
      name: bare(name),
      what: bare(what),
      states: bare(states.join(';')),
    }
  })
}
