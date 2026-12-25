// Whether a real browser tells the parts of a mockup and its faults as they
// are, on mockups/design/screens/pieces.html and wide.html; and whether each
// part of a mockup is said to be where its file has it.
//
//   node tests/fixtures/pieces-real.mjs [browser] [file...]
//
// Exits 1 where anything is not as expected.

import { deepStrictEqual } from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { endChrome } from '../../scripts/chrome.mjs'
import { begin } from '../../scripts/open-page.mjs'

/** What runs this script for the marks of one file alone. */
const MARKS = '--marks'

const [, self, browser = 'google-chrome', ...files] = process.argv
const near = path => fileURLToPath(new URL(path, import.meta.url))
const at = name => near(`./mockups/design/screens/${name}.html`)

/** What another script printed: each run of one has a browser of its own. */
async function printed(...given) {
  const { stdout } = await promisify(execFile)('node', given, {
    maxBuffer: 1e9,
  })

  return JSON.parse(stdout)
}

function check(what, run) {
  try {
    run()
    console.log(`ok    ${what}`)
  } catch (error) {
    console.log(`FAIL  ${what}: ${error.message}`)
    process.exitCode = 1
  }
}

const readParts = (name, state) =>
  printed(near('../../scripts/capture.mjs'), browser, at(name), 390, state, 'nopng')

/** The pieces as they are nested, each by its kind and its name. */
function told(pieces) {
  const depths = []

  return pieces.map(({ kind, name, in: within, isHidden }, i) => {
    depths[i] = within < 0 ? 0 : depths[within] + 1

    return `${'  '.repeat(depths[i])}${kind} ${name}${isHidden ? ' (hidden)' : ''}`
  })
}
const PARTS = `
Group Header
  Text Kitchen
  Group Places
    Link Home
Heading Fish & chips
Text A text with bold, slanted and linked…
  Link linked
  Text New
Group A card
  Heading A card
  Text Its text
Text Hidden by hand (hidden)
Group Row (hidden)
Button Start cooking
  Picture Pan
Button Close
  Picture Picture
Button Button
Text Who eats
Field Who eats
Text Notes
  Field Notes
Picture A pan on the fire, seen from above and…
Group List
  Text Salt
  Link Pepper
Group Form
  Field Field
  Field Field
  Field Search
Text Below all states`

const FAULTS = [
  'cut "Start the timer" is cut off.',
  'cut "Words in two lines of which only the…" is cut off.',
  'cut "Chopped" is cut off.',
  'overlap "One below" and "Total" overlap.',
  'uneven "Milk" is 2 px to the right of the others in its column.',
  'uneven "Wed" is 3 px lower than the others in its row.',
  'uneven "b2" is 1.5 px to the right of the others in its column.',
]

/** In the page: its elements in the order of the file, by name and mark. */
function marksIn() {
  const { all, attribute, of } = factory

  return all('*')
    // Nothing in a drawing has one, HTML in it included.
    .filter(element => {
      const around = of(element, 'parentElement')

      return !around || !of(around, 'closest')('svg')
    })
    .map(element => [
      of(element, 'localName'),
      attribute(element, 'data-factory-at'),
    ])
}

/** Each element is where its mark says; what has none is in no file. */
async function checkMarks(file) {
  const html = await readFile(file, 'utf8')
  const marks = await printed(self, browser, MARKS, file)

  check(`${marks.length} parts are where they are said to be: ${file.split('/').pop()}`, () => {
    const wrong = marks.filter(([name, mark]) =>
      mark === null
        ? !/^(?:html|head|body|tbody|colgroup)$/.test(name)
        : !html.slice(Number(mark)).toLowerCase().startsWith(`<${name}`),
    )

    deepStrictEqual(wrong, [])
  })
}

if (files[0] === MARKS) {
  try {
    const { run } = await begin({ browser, file: files[1], width: 390 })

    console.log(JSON.stringify(await run(marksIn)))
  } finally {
    await endChrome()
  }
  process.exit()
}

const { pieces, faults } = await readParts('pieces', 'default')
const by = name => pieces.find(each => each.name === name)

check('the parts that can be picked', () =>
  deepStrictEqual(told(pieces), PARTS.trim().split('\n')),
)
check('their words, links and looks', () => {
  deepStrictEqual(by('Fish & chips').words, 'Fish & chips')
  deepStrictEqual(by('Start cooking').words, undefined)
  deepStrictEqual(by('Home').to, 'home')
  deepStrictEqual(by('Pepper').to, undefined)

  const [card, heading, text] = pieces.slice(pieces.indexOf(by('A card')))

  deepStrictEqual(
    [card.radius, card.padding, card.w, card.h, card.ink],
    [12, [1, 2, 3, 4], 390, 42, undefined],
  )
  deepStrictEqual([heading.align, heading.ink], ['center', 'rgb(18, 52, 86)'])
  deepStrictEqual([text.size, text.weight], [14, 700])
  deepStrictEqual(by('New').fill, 'rgba(250, 200, 0, 0.5)')
  deepStrictEqual(by('Header').gap, 8)
  // A line that is as high as its style says, and one that is measured.
  deepStrictEqual([text.leading, heading.leading], [18, 20])
  deepStrictEqual(card.corners, [12, 12, 12, 12])
  deepStrictEqual(by('Button').leading > 13, true)
  deepStrictEqual(by('Fish & chips').margin, [0, 0, 0, 0])
})
check('nothing is wrong with them', () => deepStrictEqual(faults, []))
for (const [name, state, expected] of [
  ['pieces', 'error', FAULTS],
  ['pieces', 'loading', []],
  [
    'wide',
    'default',
    ['wide The page scrolls sideways, as the list with "Prices" goes past its edge.'],
  ],
  ['wide', 'empty', []],
  ['wide', 'loading', []],
]) {
  const { faults: found } = await readParts(name, state)

  check(`${expected.length} faults on ${name}, ${state}`, () =>
    deepStrictEqual(
      found.map(({ is, text }) => `${is} ${text}`),
      expected,
    ),
  )
}
for (const file of [
  ...['pieces', 'hostile', 'parts', 'recipe'].map(at),
  ...files,
]) {
  await checkMarks(file)
}
