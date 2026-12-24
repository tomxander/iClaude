import type { StateName } from '../../types'
import { NAME_FORM, SCREEN_NAME, parseBrief } from '../docs/brief'
import { STATES, parseFlows } from '../docs/flows'
import { parseTokens } from '../docs/tokens'

// The 148 named colours of CSS.
const NAMED =
  'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'.replaceAll(
    ' ',
    '|',
  )

// A colour function, unless it only rearranges a token (`rgb(from var(…` ).
const FUNCTION = String.raw`(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\((?!\s*(?:from\s+)?var\()(?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)`
const HEX = String.raw`#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})(?![\w-])`
const LENGTH = String.raw`(?<![\w.-])-?(?:\d*\.)?\d+(?:px|rem|em)(?![\w-])`
const WORD = String.raw`(?<![\w-])(?:${NAMED})(?![\w(-])`

const LITERALS = new RegExp(`${FUNCTION}|${HEX}|${LENGTH}`, 'gi')
const WITH_NAMES = new RegExp(`${FUNCTION}|${HEX}|${LENGTH}|${WORD}`, 'gi')

/** Properties whose words can be colours. */
const TAKES_COLOUR =
  /^(--.*|.*color|background.*|border.*|outline.*|.*shadow|fill|stroke|text-decoration|text-emphasis|column-rule|filter|backdrop-filter)$/i

const isAllowed = (literal: string) => {
  const length = /^-?([\d.]+)(px|rem|em)$/i.exec(literal)

  if (!length) return false

  const size = Number(length[1])

  return size === 0 || (size === 1 && length[2]!.toLowerCase() === 'px')
}

/** A mockup without its comments and scripts, which are not markup. */
const markupOf = (html: string) =>
  html.replace(
    /<!--[\s\S]*?(?:-->|$)|<script\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?(?:<\/script\s*>|$)/gi,
    '',
  )

/** A tag's `style`, quoted or not. */
function styleOf(tag: string) {
  const attributes =
    /\s([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g

  for (const [, name, double, single, bare] of tag.matchAll(attributes)) {
    if (name!.toLowerCase() === 'style') return double ?? single ?? bare
  }

  return undefined
}

/** The CSS of a mockup, in order: each `<style>` and `style` outside SVG. */
function stylesIn(markup: string) {
  const styles: string[] = []
  const tags =
    /<style\b[^>]*>([\s\S]*?)(?:<\/style\s*>|$)|<\/svg\s*>|<[a-z](?:[^>"']|"[^"]*"|'[^']*')*>/gi
  let inSvg = 0

  for (const [tag, sheet] of markup.matchAll(tags)) {
    if (/^<\/svg/i.test(tag)) {
      inSvg = Math.max(inSvg - 1, 0)
    } else if (/^<svg[\s/>]/i.test(tag)) {
      if (!tag.endsWith('/>')) inSvg++
    } else if (inSvg === 0) {
      const style = sheet ?? styleOf(tag)
      if (style !== undefined) styles.push(style)
    }
  }

  return styles
}

/**
 * The literals a mockup should have taken from a token, each once. Selectors,
 * strings, `url()`, comments and `@media` conditions are not values.
 */
export function rawValues(html: string): string[] {
  return literalsIn(markupOf(html))
}

function literalsIn(markup: string) {
  const found = new Map<string, string>()

  for (const style of stylesIn(markup)) {
    const css = style
      .replace(
        /\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\\n])*"?|'(?:\\[\s\S]|[^'\\\n])*'?|url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\)/gi,
        ' ',
      )
      // A container query, like a media query, cannot read a variable.
      .replace(/@(?:media|container)[^{;]*/gi, '')
    const parts = css.split(/([{};])/)

    for (let at = 0; at < parts.length; at += 2) {
      const colon = parts[at]!.indexOf(':')

      // What a `{` follows is a selector.
      if (parts[at + 1] === '{' || colon < 0) continue

      const property = parts[at]!.slice(0, colon).trim()
      const value = parts[at]!.slice(colon + 1)
      const pattern = TAKES_COLOUR.test(property) ? WITH_NAMES : LITERALS

      for (const [literal] of value.matchAll(pattern)) {
        const key = literal.toLowerCase()

        if (!isAllowed(literal) && !found.has(key)) found.set(key, literal)
      }
    }
  }

  return [...found.values()]
}

const FEWEST_TOKENS = [
  ['font', 2],
  ['color', 5],
  ['space', 4],
] as const

/** The `data-state` of each section in a mockup. */
const statesIn = (markup: string) =>
  new Set(
    [
      ...markup.matchAll(
        /<section\b(?:[^>"']|"[^"]*"|'[^']*')*?\sdata-state\s*=\s*["']?([\w-]+)/gi,
      ),
    ].map(found => found[1]!),
  )

/** The states a mockup has a section for, in the order they are shown. */
export function statesOf(html: string): StateName[] {
  const found = statesIn(markupOf(html))

  return STATES.filter(state => found.has(state))
}

/** The variables a mockup reads that neither it nor `declared` declares. */
function undeclaredIn(markup: string, declared: Set<string>) {
  const css = markup.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ' ')
  const own = new Set(
    [...css.matchAll(/(?<![\w-])(--[\w-]+)\s*[:{]/g)].map(found => found[1]!),
  )

  return readIn(css).filter(name => !declared.has(name) && !own.has(name))
}

/** What a stylesheet or a mockup reads with `var()`. */
const readIn = (css: string) =>
  [...css.matchAll(/\bvar\(\s*(--[^\s,)]+)/gi)].map(found => found[1]!)

type Mockup = { markup: string; states: Set<string> }

function screenProblems(
  name: string,
  { markup, states }: Mockup,
  declared: Set<string>,
) {
  const file = `screens/${name}.html`
  const problems: string[] = []

  if (!SCREEN_NAME.test(name)) {
    problems.push(
      `screens/: the file name "${name}" is not allowed; use ${NAME_FORM}.`,
    )
  }

  if (!/<link\b[^>]*["'\s=]\.\.\/tokens\.css["'\s/>]/i.test(markup)) {
    problems.push(`${file} must link ../tokens.css.`)
  }

  if (!states.has('default')) {
    problems.push(
      `${file} has no <section data-state="default">, which every screen needs.`,
    )
  }

  for (const state of states) {
    if (!(STATES as readonly string[]).includes(state)) {
      problems.push(
        `${file}: data-state="${state}" must be default, empty, loading or error.`,
      )
    }
  }

  for (const literal of literalsIn(markup)) {
    problems.push(
      `${file} writes out "${literal}"; use a token from tokens.css with var() instead.`,
    )
  }

  // With no tokens at all, that is the thing to mend.
  if (declared.size > 0) {
    for (const variable of undeclaredIn(markup, declared)) {
      problems.push(
        `${file} uses var(${variable}), which tokens.css does not declare.`,
      )
    }
  }

  return problems
}

/**
 * Why the design is not ready to be looked at, in the order to mend it: brief,
 * flows, tokens, system, screens. Nothing when it is ready. `screens`
 * holds each mockup's text under its screen name, without `.html`.
 */
export function designProblems(files: {
  brief: string
  flows: string
  tokens: string
  system: string
  screens: Record<string, string>
}): string[] {
  const brief = parseBrief(files.brief)
  const flows = parseFlows(files.flows)
  const tokens = parseTokens(files.tokens)
  const mockups = new Map(
    Object.entries(files.screens).map(([name, html]) => {
      const markup = markupOf(html)

      return [name, { markup, states: statesIn(markup) }]
    }),
  )
  const listed = new Set(brief.screens.map(screen => screen.name))
  const declared = new Set(tokens.tokens.map(token => token.name))
  const problems = [...brief.problems, ...flows.problems, ...tokens.problems]

  for (const { name, value } of tokens.tokens) {
    for (const read of readIn(value)) {
      if (!declared.has(read)) {
        problems.push(
          `tokens.css: ${name} uses var(${read}), which is not declared.`,
        )
      }
    }
  }

  for (const [group, fewest] of FEWEST_TOKENS) {
    const count = tokens.tokens.filter(token => token.group === group).length

    if (count < fewest) {
      problems.push(
        `tokens.css has ${count} --${group}-* tokens and needs at least ${fewest}.`,
      )
    }
  }

  if (files.system.trim() === '') {
    problems.push('system.md is empty; describe the design system in it.')
  }

  for (const name of listed) {
    if (!mockups.has(name)) {
      problems.push(
        `brief.md lists the screen "${name}", but screens/${name}.html does not exist.`,
      )
    }
  }

  const steps = flows.flows.flatMap(flow => flow.steps)

  for (const { screen, state } of steps) {
    const mockup = mockups.get(screen)

    if (mockup === undefined) {
      // A screen the brief lists is already reported as missing.
      if (!listed.has(screen)) {
        problems.push(
          `flows.md has a step on the screen "${screen}", but screens/${screen}.html does not exist.`,
        )
      }
    } else if (state !== 'default' && !mockup.states.has(state)) {
      problems.push(
        `flows.md uses [${screen}:${state}], but screens/${screen}.html has no <section data-state="${state}">.`,
      )
    }
  }

  const named = new Set([...listed, ...steps.map(step => step.screen)])
  // In a list that is out of form, a name may stand unread.
  const isListWhole = brief.problems.length + flows.problems.length === 0

  for (const [name, mockup] of mockups) {
    if (isListWhole && SCREEN_NAME.test(name) && !named.has(name)) {
      problems.push(
        `screens/${name}.html is in neither brief.md nor flows.md; delete it, or give it a step.`,
      )
    } else {
      problems.push(...screenProblems(name, mockup, declared))
    }
  }

  return [...new Set(problems)]
}
