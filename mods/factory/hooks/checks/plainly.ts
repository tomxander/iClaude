/**
 * The reasons the checks give, in words for the person. Claude is told each
 * one exactly, with file, state and width, and mends them; the person only
 * needs to know what is wrong, and one cause that shows in forty places is one
 * thing to them.
 */

type Found = Record<string, string>

type Kind = {
  is: RegExp
  /** What is counted as one of it: a text, a value, a screen. */
  of?: (found: Found) => string
  one: (found: Found) => string
  many: (count: number, found: Found, all: Found[]) => string
}

const SCREEN = String.raw`screens\/(?<screen>[\w-]+)\.html`

const FILES: Record<string, string> = {
  'brief.md': 'The brief is not in the form the factory reads',
  'flows.md': 'The flows are not in the form the factory reads',
  'tokens.css': 'The design system’s values, in tokens.css, are not in order',
}

/** Up to three by name, more by their number. */
const named = (names: string[], what = 'screens') => {
  const each = [...new Set(names)]

  return each.length > 3
    ? `${each.length} ${what}`
    : each.length > 1
      ? `${each.slice(0, -1).join(', ')} and ${each.at(-1)}`
      : (each[0] ?? '')
}

const screensOf = (all: Found[]) => all.map(({ screen }) => screen!)

const isOne = (all: Found[]) => new Set(screensOf(all)).size === 1

const places = (count: number) => `in ${count} ${count === 1 ? 'place' : 'places'}`

/** Each kind of reason, the first that fits being the one. */
const KINDS = (isNow: boolean): Kind[] => [
  {
    is: new RegExp(
      `^${SCREEN}, state .*? the text "(?<words>.*)" has contrast (?<has>[\\d.]+:1) and needs (?<needs>[\\d.]+:1)\\.$`,
      's',
    ),
    one: ({ words, screen, has, needs }) =>
      `The text “${words}” on ${screen} is too faint${isNow ? ' now' : ''}: ${has}, where ${needs} is needed.`,
    many: (count, { words, screen, has, needs }, all) => {
      const screens = new Set(screensOf(all)).size

      return `${count} texts on ${screens === 1 ? screen : `${screens} screens`} are too faint${isNow ? ' now' : ''}, like “${words}” on ${screen}: ${has}, where ${needs} is needed.`
    },
  },
  {
    is: new RegExp(
      `^${SCREEN}.*? the text "(?<words>.*)" cannot be measured for contrast because of the colour`,
      's',
    ),
    one: ({ words, screen }) =>
      `The contrast of “${words}” on ${screen} could not be measured, because of how its colour is written.`,
    many: (count, _first, all) =>
      `The contrast of ${count} texts on ${named(screensOf(all))} could not be measured, because of how their colour is written.`,
  },
  {
    is: new RegExp(`^${SCREEN} writes out "(?<value>.*)"; use a token`),
    one: ({ screen, value }) =>
      `${screen} has a value written out by hand, ${value}, and not taken from the design system.`,
    many: (count, { value }, all) =>
      `${count} values on ${named(screensOf(all))} are written out by hand, like ${value}, and not taken from the design system.`,
  },
  {
    is: new RegExp(
      `^${SCREEN} uses var\\((?<name>[^)]+)\\), which tokens\\.css does not declare\\.$`,
    ),
    one: ({ screen, name }) =>
      `${screen} uses ${name}, which the design system does not have.`,
    many: (count, { name }, all) =>
      `${named(screensOf(all))} ${isOne(all) ? 'uses' : 'use'} ${count} values the design system does not have, like ${name}.`,
  },
  {
    is: new RegExp(
      `^${SCREEN} (?:has an? <\\w+> element|(?:has the attribute \\S+|sets srcdoc) on <|has a "javascript:" address|has <meta http-equiv|has "<!\\[CDATA\\[")`,
    ),
    of: ({ screen }) => screen!,
    one: ({ screen }) =>
      `${screen} holds something a mockup may not have, such as code or another page inside it.`,
    many: (_count, _first, all) =>
      `${named(screensOf(all))} hold something a mockup may not have, such as code or another page inside them.`,
  },
  {
    is: /^(?:brief\.md lists the screen|flows\.md has a step on the screen) "(?<screen>.*)", but screens\/.* does not exist\.$/,
    of: ({ screen }) => screen!,
    one: ({ screen }) => `The screen ${screen} is not drawn yet.`,
    many: (count, _first, all) =>
      `${count} screens are not drawn yet: ${named(screensOf(all), 'of them')}.`,
  },
  {
    is: /^flows\.md uses \[(?<screen>[\w-]+):(?<state>\w+)\], but /,
    one: ({ screen, state }) =>
      `The ${state} look of ${screen} is not drawn, and a flow uses it.`,
    many: (count, { screen, state }) =>
      `${count} looks that the flows use are not drawn, like the ${state} look of ${screen}.`,
  },
  {
    is: new RegExp(`^${SCREEN} is in neither brief\\.md nor flows\\.md`),
    one: ({ screen }) =>
      `The screen ${screen} is in neither the brief nor the flows.`,
    many: (count, _first, all) =>
      `${count} screens are in neither the brief nor the flows: ${named(screensOf(all), 'of them')}.`,
  },
  {
    is: new RegExp(`^${SCREEN} must link \\.\\./tokens\\.css\\.$`),
    one: ({ screen }) => `${screen} does not load the design system’s values.`,
    many: (_count, _first, all) =>
      `${named(screensOf(all))} do not load the design system’s values.`,
  },
  {
    is: new RegExp(`^${SCREEN} has no <section data-state="default">`),
    one: ({ screen }) => `${screen} lacks the default look.`,
    many: (_count, _first, all) =>
      `${named(screensOf(all))} lack the default look.`,
  },
  {
    is: new RegExp(`^${SCREEN}: data-state="(?<state>.*)" must be `),
    one: ({ screen, state }) =>
      `${screen} has a look the factory does not know, “${state}”: it knows default, empty, loading and error.`,
    many: (count, { state }, all) =>
      `${named(screensOf(all))} ${isOne(all) ? 'has' : 'have'} ${count} looks the factory does not know, like “${state}”: it knows default, empty, loading and error.`,
  },
  {
    is: /^screens\/: the file name "(?<name>.*)" is not allowed/,
    one: ({ name }) => `The file name “${name}” is not one a screen may have.`,
    many: (count, { name }) =>
      `${count} file names are not ones a screen may have, like “${name}”.`,
  },
  {
    is: /^system\.md is empty/,
    one: () => 'The description of the design system is empty.',
    many: () => 'The description of the design system is empty.',
  },
  {
    is: /^brief\.md is approved and frozen/,
    one: () =>
      'The brief you approved is no longer in order. /factory back brief reopens it.',
    many: () =>
      'The brief you approved is no longer in order. /factory back brief reopens it.',
  },
  {
    is: /^brief\.md is empty or missing\.$/,
    one: () => 'The brief is empty or missing.',
    many: () => 'The brief is empty or missing.',
  },
  ...Object.entries(FILES).map(
    ([file, told]): Kind => ({
      is: new RegExp(`^${file.replace('.', '\\.')}[: ]`),
      one: () => `${told}, ${places(1)}.`,
      many: count => `${told}, ${places(count)}.`,
    }),
  ),
]

/**
 * What keeps a station from being approved, as the person is told it: each
 * kind of reason once, where its first one stands, with how many there are of
 * it. `isNow` where a change of their own brought them about. A reason of no
 * kind known here stays as it is.
 */
export function plainly(problems: string[], isNow = false): string[] {
  const kinds = KINDS(isNow)
  const told: (string | { kind: Kind; all: Found[] })[] = []
  const byKind = new Map<Kind, Found[]>()

  for (const problem of problems) {
    const kind = kinds.find(({ is }) => is.test(problem))

    if (!kind) {
      told.push(problem)
      continue
    }

    const found = { ...kind.is.exec(problem)!.groups }
    const all = byKind.get(kind)

    if (all) {
      all.push(found)
    } else {
      byKind.set(kind, [found])
      told.push({ kind, all: byKind.get(kind)! })
    }
  }

  return told.map(each => {
    if (typeof each === 'string') return each

    const { kind, all } = each
    const count = kind.of ? new Set(all.map(kind.of)).size : all.length

    return count === 1 ? kind.one(all[0]!) : kind.many(count, all[0]!, all)
  })
}
