import { describe, expect, test } from 'claude-code/testing'

import { plainly } from '../../hooks/checks/plainly'

const faint = (screen: string, words: string, at = '390 and 1440') =>
  `screens/${screen}.html, state "default", at ${at} px: the text "${words}" has contrast 1.38:1 and needs 4.5:1.`

describe('plainly', () => {
  test('one faint text is named, many are one sentence', () => {
    expect(plainly([faint('home', '2 November')])).toEqual([
      'The text “2 November” on home is too faint: 1.38:1, where 4.5:1 is needed.',
    ])
    expect(
      plainly([
        faint('home', '2 November'),
        faint('home', 'Paid "in full"\nby Ana', '390'),
        faint('split', 'Total'),
      ]),
    ).toEqual([
      '3 texts on 2 screens are too faint, like “2 November” on home: 1.38:1, where 4.5:1 is needed.',
    ])
    expect(plainly([faint('home', 'a'), faint('home', 'b')], true)).toEqual([
      '2 texts on home are too faint now, like “a” on home: 1.38:1, where 4.5:1 is needed.',
    ])
  })

  test('a colour that can’t be measured', () => {
    expect(
      plainly([
        'screens/home.html, state "default", at 390 px: the text "Hi" cannot be measured for contrast because of the colour "color(x 1 1 1)"; use a hex, rgb() or color(srgb …) colour.',
      ]),
    ).toEqual([
      'The contrast of “Hi” on home could not be measured, because of how its colour is written.',
    ])
  })

  test('values written out, and values that are not there', () => {
    expect(
      plainly([
        'screens/home.html writes out "#fff"; use a token from tokens.css with var() instead.',
        'screens/home.html writes out "12px"; use a token from tokens.css with var() instead.',
        'screens/split.html writes out "#fff"; use a token from tokens.css with var() instead.',
        'screens/split.html uses var(--color-gold), which tokens.css does not declare.',
      ]),
    ).toEqual([
      '3 values on home and split are written out by hand, like #fff, and not taken from the design system.',
      'split uses --color-gold, which the design system does not have.',
    ])
  })

  test('a page that would run code is one thing, whatever was found in it', () => {
    expect(
      plainly([
        'screens/home.html has a <script> element. A mockup runs no code: take it out, and show each look as its own <section data-state>. It counts in a comment, a field or an attribute too: write &lt;script&gt; there.',
        'screens/home.html has the attribute onclick on <a>. A browser runs what an attribute beginning with "on" holds, and a mockup runs no code: take it out, or name it otherwise.',
        'screens/home.html has a "javascript:" address in href on <a>. Link to "#" or to another screen\'s file instead.',
        'screens/home.html has an <iframe> element. A mockup is one page with nothing embedded: draw what it shows in the page itself. It counts in a comment, a field or an attribute too: write &lt;iframe&gt; there.',
        'screens/home.html has <meta http-equiv="refresh">, which moves the page on by itself: take it out.',
        'screens/home.html has "<![CDATA[", which a browser reads otherwise than the factory does: write the drawing without it.',
      ]),
    ).toEqual([
      'home holds something a mockup may not have, such as code or another page inside it.',
    ])
  })

  test('screens and looks that are missing, or too many', () => {
    expect(
      plainly([
        'brief.md lists the screen "pay", but screens/pay.html does not exist.',
        'flows.md has a step on the screen "help", but screens/help.html does not exist.',
        'flows.md uses [home:empty], but screens/home.html has no <section data-state="empty">.',
        'screens/old.html is in neither brief.md nor flows.md; delete it, or give it a step.',
        'screens/home.html must link ../tokens.css.',
        'screens/split.html has no <section data-state="default">, which every screen needs.',
        'screens/split.html: data-state="busy" must be default, empty, loading or error.',
        'screens/: the file name "My Screen" is not allowed; use a lowercase letter, then lowercase letters, digits or hyphens.',
      ]),
    ).toEqual([
      '2 screens are not drawn yet: pay and help.',
      'The empty look of home is not drawn, and a flow uses it.',
      'The screen old is in neither the brief nor the flows.',
      'home does not load the design system’s values.',
      'split lacks the default look.',
      'split has a look the factory does not know, “busy”: it knows default, empty, loading and error.',
      'The file name “My Screen” is not one a screen may have.',
    ])
  })

  test('a file out of form is said once, with how much', () => {
    expect(
      plainly([
        'brief.md: the heading "## Feel" is missing.',
        'brief.md: Screens has 2 screens in the right form and needs 3 to 7.',
        'flows.md: the state "busy" must be default, empty, loading or error.',
        'tokens.css has 3 --space-* tokens and needs at least 4.',
        'tokens.css: "--x" is not a token; name it --color-*, --font-*, --text-*, --space-*, --radius-*, --shadow-* or --motion-*.',
        'tokens.css: --color-a uses var(--color-b), which is not declared.',
        'system.md is empty; describe the design system in it.',
        'brief.md is approved and frozen; only the person can reopen it, with /factory back brief.',
      ]),
    ).toEqual([
      'The brief is not in the form the factory reads, in 2 places.',
      'The flows are not in the form the factory reads, in 1 place.',
      'The design system’s values, in tokens.css, are not in order, in 3 places.',
      'The description of the design system is empty.',
      'The brief you approved is no longer in order. /factory back brief reopens it.',
    ])
    expect(plainly(['brief.md is empty or missing.'])).toEqual([
      'The brief is empty or missing.',
    ])
  })

  test('what it does not know stays as it is, in its place', () => {
    expect(
      plainly([faint('home', 'a'), 'Something new.', faint('home', 'b')]),
    ).toEqual([
      '2 texts on home are too faint, like “a” on home: 1.38:1, where 4.5:1 is needed.',
      'Something new.',
    ])
    expect(plainly([])).toEqual([])
  })
})
