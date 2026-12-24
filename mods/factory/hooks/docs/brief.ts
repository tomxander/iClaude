export type Screen = { name: string; purpose: string }

/** A screen's name becomes a file name, so nothing else is ever used. */
export const SCREEN_NAME = /^[a-z][a-z0-9-]{0,39}$/

export const NAME_FORM =
  'a lowercase letter, then up to 39 lowercase letters, digits or hyphens'

const HEADINGS = ['Who', 'Jobs', 'Screens', 'Feel', 'Platforms', 'Out of scope']

const FEWEST = 3
const MOST = 7

/** Reads `brief.md`: its screens, and what keeps it from its format. */
export function parseBrief(text: string): {
  screens: Screen[]
  problems: string[]
} {
  const screens: Screen[] = []
  const problems: string[] = []
  const headings = new Set<string>()
  let section = ''

  for (const line of text.split(/\r?\n/)) {
    const heading = /^##\s+(.*?)\s*$/.exec(line)

    if (heading) {
      section = heading[1]!
      headings.add(section)
      continue
    }

    // An indented bullet is a note under an entry, not an entry.
    if (section !== 'Screens' || !/^ ?([-*+]|\d+[.)])\s/.test(line)) continue

    const entry = /^ ?[-*]\s+`([^`]*)`\s*:\s*(\S.*?)\s*$/.exec(line)
    const name = /^ ?(?:[-*+]|\d+[.)])\s+`([^`]*)`/.exec(line)?.[1]

    if (name !== undefined && !SCREEN_NAME.test(name)) {
      problems.push(
        `brief.md: the screen name "${name}" is not allowed; use ${NAME_FORM}.`,
      )
    } else if (!entry) {
      problems.push(
        `brief.md: the Screens line "${line.trim()}" must have the form - \`screen-name\`: what it is for.`,
      )
    } else if (screens.some(screen => screen.name === name)) {
      problems.push(
        `brief.md: Screens lists "${name}" twice; give each screen its own name.`,
      )
    } else {
      screens.push({ name: name!, purpose: entry[2]! })
    }
  }

  for (const heading of HEADINGS) {
    if (!headings.has(heading)) {
      problems.push(`brief.md: the heading "## ${heading}" is missing.`)
    }
  }

  if (screens.length < FEWEST || screens.length > MOST) {
    problems.push(
      `brief.md: Screens has ${screens.length} screens in the right form and needs ${FEWEST} to ${MOST}.`,
    )
  }

  return { screens, problems }
}
