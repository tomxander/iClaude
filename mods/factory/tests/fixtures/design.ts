import type { Files } from './files'

/** A brief in its form, for the screens `home`, `split` and `history`. */
export const BRIEF = `## Who
Friends at a table.

## Jobs
- Split the bill

## Screens
- \`home\`: enter the bill
- \`split\`: see who owes what
- \`history\`: past meals

## Feel
Calm.

## Platforms
Phone.

## Out of scope
- Payments
`

const mockup = (states: string[]) =>
  `<link rel="stylesheet" href="../tokens.css">${states
    .map(state => `<section data-state="${state}">x</section>`)
    .join('')}`

/** The factory's files of a design with nothing to mend, in `/work`. */
export const GOOD: Files = {
  '/work/.factory/brief.md': BRIEF,
  '/work/.factory/design/flows.md':
    '## Split the bill\n1. [home] Type it\n2. [split:empty] Nobody yet\n',
  '/work/.factory/design/system.md': '# System\nWarm and plain.\n',
  '/work/.factory/design/tokens.css': `:root {
  --font-body: serif; --font-head: serif;
  --color-bg: #fff; --color-ink: #111; --color-line: #ccc;
  --color-accent: #a00; --color-muted: #555;
  --space-1: 4px; --space-2: 8px; --space-3: 16px; --space-4: 32px;
}
`,
  '/work/.factory/design/screens/home.html': mockup(['default']),
  '/work/.factory/design/screens/split.html': mockup(['default', 'empty']),
  '/work/.factory/design/screens/history.html': mockup(['default']),
}
