import { describe, expect, test } from 'claude-code/testing'

import { designProblems, rawValues } from '../../hooks/checks/design-checks'

const styled = (css: string) => `<style>${css}</style>`

describe('raw values in a mockup', () => {
  test('colours and lengths, in style and style=""', () => {
    expect(
      rawValues(
        styled('a{color:#fff;border:1px solid var(--color-line);padding:12px}'),
      ),
    ).toEqual(['#fff', '12px'])
    expect(
      rawValues(`<p style='margin:-2rem 1.5em; color: rgb(0 0 0 / 50%)'>`),
    ).toEqual(['-2rem', '1.5em', 'rgb(0 0 0 / 50%)'])
    expect(
      rawValues(styled('a{color:hsl(1 2% 3%)}\r\nb{color:oklch(1 0 0)}')),
    ).toEqual(['hsl(1 2% 3%)', 'oklch(1 0 0)'])
  })

  test('but not those the person set by hand on a part', () => {
    expect(
      rawValues('<p style="gap: 5px /* by hand */; color: #a00/*by hand*/; margin: 7px; padding: 2px /* mine */">'),
    ).toEqual(['7px', '2px'])
    expect(rawValues('<style>a{gap:5px /* by hand */}</style>')).toEqual(['5px'])
  })

  test('each literal once, in order of appearance', () => {
    expect(
      rawValues(`<p style="gap:8px">${styled('a{gap:4px;margin:8px 4px}')}`),
    ).toEqual(['8px', '4px'])
  })

  test('fallbacks and custom properties count', () => {
    expect(
      rawValues(styled(':root{--mine:#abc} a{padding:var(--x, 12px)}')),
    ).toEqual(['#abc', '12px'])
  })

  test('named colours count, keywords do not', () => {
    expect(
      rawValues(
        styled(
          'a{color:red;background:white;fill:currentColor;border-color:transparent;stroke:none;outline-color:inherit}',
        ),
      ),
    ).toEqual(['red', 'white'])
    expect(
      rawValues(styled('a{white-space:nowrap;color:var(--color-red)}')),
    ).toEqual([])
  })

  test('what is allowed', () => {
    expect(
      rawValues(
        styled(
          'a{margin:0 0px;border-width:1px;width:100%;height:50vh;line-height:1.5}',
        ),
      ),
    ).toEqual([])
    expect(
      rawValues(
        '<svg width="24"><path style="fill:#000"/><style>a{x:2px}</style></svg>',
      ),
    ).toEqual([])
    expect(
      rawValues(
        styled(
          '#add:hover, #bed{content:"#fff 9px";mask:url(#cafe)} /* 3px */',
        ),
      ),
    ).toEqual([])
    expect(
      rawValues('<p>Costs 12px #fff</p><!-- <p style="gap:3px"> -->'),
    ).toEqual([])
  })

  test('only the @media condition is exempt', () => {
    expect(
      rawValues(
        styled(
          '@media (min-width: 700px){a{gap:5px}} @media (max-width:40em){a{gap:6px}}',
        ),
      ),
    ).toEqual(['5px', '6px'])
  })
})

const BRIEF = `## Who
Cooks.
## Jobs
Cook.
## Screens
- \`home\`: pick a recipe
- \`recipe\`: cook it
- \`pantry\`: see what is in
## Feel
Calm.
## Platforms
Web.
## Out of scope
Payments.
`

const FLOWS = `## Cook
1. [home] Open
2. [recipe:empty] No ingredients yet
`

const TOKENS = `:root {
  --font-body: serif; --font-head: serif;
  --color-bg: #fff; --color-ink: #111; --color-line: #ccc;
  --color-accent: #a00; --color-muted: #555;
  --space-1: 4px; --space-2: 8px; --space-3: 16px; --space-4: 32px;
}
`

const mockup = (states: string[], more = '') =>
  `<link rel="stylesheet" href="../tokens.css">${more}\n${states
    .map(state => `<section data-state="${state}">x</section>`)
    .join('\n')}`

const SCREENS = {
  home: mockup(['default']),
  recipe: mockup(['default', 'empty']),
  pantry: mockup(['default']),
}

const FILES = {
  brief: BRIEF,
  flows: FLOWS,
  tokens: TOKENS,
  system: '# System\nWarm and plain.\n',
  screens: SCREENS,
}

const problems = (more: Partial<typeof FILES> | { screens: object }) =>
  designProblems({ ...FILES, ...more } as typeof FILES)

describe('the gate on "design ready"', () => {
  test('a complete design has no problems', () => {
    expect(designProblems(FILES)).toEqual([])
  })

  test('the parsers have their say', () => {
    expect(problems({ brief: BRIEF.replace('## Feel', '') })).toEqual([
      'brief.md: the heading "## Feel" is missing.',
    ])
    expect(problems({ flows: '' })[0]).toMatch(/^flows\.md/)
    expect(problems({ tokens: `${TOKENS}a{}` })[0]).toMatch(/^tokens\.css/)
  })

  test('a brief screen with no mockup', () => {
    const { pantry: _, ...screens } = SCREENS

    expect(problems({ screens })).toEqual([
      'brief.md lists the screen "pantry", but screens/pantry.html does not exist.',
    ])
  })

  test('a flow step on a screen that does not exist', () => {
    expect(problems({ flows: `${FLOWS}3. [cart] Pay` })).toEqual([
      'flows.md has a step on the screen "cart", but screens/cart.html does not exist.',
    ])
  })

  test('a flow state with no matching data-state', () => {
    expect(problems({ flows: `${FLOWS}3. [home:error] Offline` })).toEqual([
      'flows.md uses [home:error], but screens/home.html has no <section data-state="error">.',
    ])
  })

  test('a mockup without a default state or the tokens link', () => {
    expect(
      problems({
        screens: { ...SCREENS, pantry: '<!-- ../tokens.css -->' },
      }),
    ).toEqual([
      'screens/pantry.html must link ../tokens.css.',
      'screens/pantry.html has no <section data-state="default">, which every screen needs.',
    ])
  })

  test('a mockup file whose name is not a screen name', () => {
    expect(
      problems({ screens: { ...SCREENS, 'My Page': mockup(['default']) } })[0],
    ).toMatch(/"My Page".*lowercase/)
  })

  test('a raw value, naming file and value', () => {
    const home = mockup(['default'], styled('a{color:#f00}'))

    expect(problems({ screens: { ...SCREENS, home } })).toEqual([
      'screens/home.html writes out "#f00"; use a token from tokens.css with var() instead.',
    ])
  })

  test('too few tokens', () => {
    const tokens = TOKENS.replace('--font-head: serif;', '')
      .replace('--color-muted: #555;', '')
      .replace('--space-4: 32px;', '')

    expect(problems({ tokens })).toEqual([
      'tokens.css has 1 --font-* tokens and needs at least 2.',
      'tokens.css has 4 --color-* tokens and needs at least 5.',
      'tokens.css has 3 --space-* tokens and needs at least 4.',
    ])
  })

  test('an empty system.md', () => {
    expect(problems({ system: ' \r\n' })).toEqual([
      'system.md is empty; describe the design system in it.',
    ])
  })

  test('a script is refused, and what stands after it is still read', () => {
    const script = '<script>b = "<p style=gap:9px>"</script>'
    const refused =
      'has a <script> element. A mockup runs no code: take it out, and show each look as its own <section data-state>. It counts in a comment, a field or an attribute too: write &lt;script&gt; there.'

    expect(rawValues(`${script}<p style="gap:3px">`)).toEqual(['9px', '3px'])
    expect(
      rawValues('<style>/* <script> */ a{gap:9px}</style><p style="gap:3px">'),
    ).toEqual(['9px', '3px'])
    expect(
      problems({
        screens: {
          ...SCREENS,
          pantry: `<link href="../tokens.css"><script src="https://x.example/x.js"></script><section data-state="default"><a href="javascript:go()">x</a></section>`,
        },
      }),
    ).toEqual([
      `screens/pantry.html ${refused}`,
      'screens/pantry.html has a "javascript:" address in href on <a>. Link to "#" or to another screen\'s file instead.',
    ])
  })

  test('a mockup that nothing names is asked about code all the same', () => {
    expect(
      problems({
        screens: { ...SCREENS, 'old-app': '<body onload="go()">' },
      }),
    ).toEqual([
      'screens/old-app.html has the attribute onload on <body>. A browser runs what an attribute beginning with "on" holds, and a mockup runs no code: take it out, or name it otherwise.',
      'screens/old-app.html is in neither brief.md nor flows.md; delete it, or give it a step.',
    ])
  })

  test('an unquoted style attribute is read', () => {
    expect(rawValues('<p style=color:#f00><b class=x style=gap:3px/>')).toEqual(
      ['#f00', '3px'],
    )
    expect(rawValues('<p title="set style=gap:3px">')).toEqual([])
  })

  test('a mockup that neither the brief nor a flow names', () => {
    const screens = { ...SCREENS, 'old-app': '<p style="gap:3px">' }

    expect(problems({ screens })).toEqual([
      'screens/old-app.html is in neither brief.md nor flows.md; delete it, or give it a step.',
    ])
    expect(
      problems({
        screens: { ...SCREENS, cart: mockup(['default']) },
        flows: `${FLOWS}3. [cart] Pay`,
      }),
    ).toEqual([])
    // A list that can't be read whole may be the one that names it.
    expect(problems({ screens, flows: `${FLOWS}3. cart: Pay` })).not.toContain(
      'screens/old-app.html is in neither brief.md nor flows.md; delete it, or give it a step.',
    )
  })

  test('a token that reads one declared nowhere', () => {
    const tokens = TOKENS.replace(
      '--color-muted: #555;',
      '--color-muted: var(--color-papr); --color-soft: var(--color-ink);',
    )

    expect(problems({ tokens })).toEqual([
      'tokens.css: --color-muted uses var(--color-papr), which is not declared.',
    ])
  })

  test('a token that is declared nowhere', () => {
    const home = `${mockup(['default'])}${styled(
      ':root{--gap:var(--space-1)} /* var(--color-old) */ .a--b:hover{gap:var(--gap);color:var( --color-acent, var(--color-ink))}',
    )}<p style="margin:var(--b)"><svg fill="var(--color-acent)"></svg>`

    expect(
      designProblems({ ...FILES, screens: { ...SCREENS, home } }).filter(
        problem => problem.includes('var('),
      ),
    ).toEqual([
      'screens/home.html uses var(--color-acent), which tokens.css does not declare.',
      'screens/home.html uses var(--b), which tokens.css does not declare.',
    ])
  })
})
