// Asks a real browser what the factory asks it of a typed value, which the
// test kit can't: every value of the tables in token-values.ts, by the
// question that hooks/checks/token-ask.ts makes of it.
//
//   node --experimental-transform-types tests/fixtures/taken-real.mjs [browser]
//
// No value that is right for its token may be called ignored; what the rules
// leave to the browser has to be refused by it; and the script that takes the
// pictures has to give the same answer in the run it makes anyway. Exits 1
// where one of these fails. What the rules refuse is asked too, only to tell
// how much of it a browser would have let through.

import { execFile } from 'node:child_process'
import { register } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { endChrome } from '../../scripts/chrome.mjs'
import { begin } from '../../scripts/open-page.mjs'
import { takes } from '../../scripts/page/measure.mjs'

// The hooks name each other without `.ts`, as their own loader takes them.
register(
  `data:text/javascript,${encodeURIComponent(
    'export const resolve = (name, context, next) =>' +
      ' next(name, context).catch(() => next(`${name}.ts`, context))',
  )}`,
)

const here = dirname(fileURLToPath(import.meta.url))
const { questionOf } = await import('../../hooks/checks/token-ask.ts')
const { WORDS, whyNot } = await import('../../hooks/checks/token-value.ts')
const { GOOD_VALUES, ONLY_A_BROWSER, SLIPS } = await import('./token-values.ts')

const browser = process.argv[2] ?? 'google-chrome'
const mockup = join(here, 'mockups/design/screens/recipe.html')
const script = join(here, '../../scripts/capture.mjs')
const others = [
  { name: '--color-ink', group: 'color', value: 'rgb(42 31 26)' },
  { name: '--space-1', group: 'space', value: '4px' },
]
const tokenOf = (name, value) => ({ name, value, group: name.split('-')[2] })

let failed = false
const check = (what, isRight, more = []) => {
  console.log(`${isRight ? 'ok   ' : 'FAIL '} ${what}`)
  for (const each of more) console.log(`      ${each}`)
  failed ||= !isRight
}

const { run } = await begin({ browser, file: mockup, width: 390 })
const version = (await run(() => navigator.userAgent)).replace(/^.*(Chrome\/\S+).*$/, '$1')

/** Whether the browser takes `typed` for the token; undefined where not asked. */
const taken = async (name, present, typed) => {
  const ask = questionOf(tokenOf(name, present), typed, others)

  return ask && run(takes, ask)
}
/** Those rows that the browser does not answer with `wanted`. */
const except = async (rows, wanted) => {
  const wrong = []

  for (const [name, present, typed] of rows) {
    if ((await taken(name, present, typed)) !== wanted) wrong.push(`${name}, ${present}: ${typed}`)
  }

  return wrong
}

const good = [
  ...GOOD_VALUES,
  // What a token is now is right too, and so is what the rules suggest.
  ...GOOD_VALUES.map(([name, present]) => [name, present, present]),
  ...SLIPS.flatMap(([name, present, , right]) => (right ? [[name, present, right]] : [])),
]
const ignored = await except(good, true)
check(
  `${version}: none of ${good.length} right values is called ignored`,
  ignored.length === 0,
  ignored,
)

/** A word of each list in a value of the token it is listed for. */
const LISTED = {
  any: ['--space-2', '8px'],
  text: ['--text-body', '1rem'],
  weight: ['--text-weight', '600'],
  space: ['--space-2', '8px'],
  shadow: ['--shadow-card', '0 1px 2px #0003'],
  motion: ['--motion-quick', '200ms'],
}
const words = Object.entries(LISTED).flatMap(([use, [name, present]]) =>
  WORDS[use].map(word => [
    name,
    present,
    use !== 'shadow' || word === 'none' ? word : `${word === 'inset' ? word : ''} 0 1px 2px ${word === 'inset' ? '' : word}`,
  ]),
)
const unlisted = await except(words, true)
check(
  `nor is one of the ${words.length} words that the rules list`,
  unlisted.length === 0,
  unlisted,
)

const passed = await except(ONLY_A_BROWSER, false)
check(
  `all ${ONLY_A_BROWSER.length} that the rules leave to the browser are refused by it`,
  passed.length === 0,
  passed,
)
check(
  'and the rules do leave them to it',
  ONLY_A_BROWSER.every(([name, present, typed]) => whyNot(tokenOf(name, present), typed, others) === undefined),
)

const slips = SLIPS.filter(([, , , right]) => !right)
const either = await except(slips, false)
console.log(
  `      of ${slips.length} slips that the rules refuse without a suggestion, a browser would take ${either.length} for another property:`,
)
for (const each of either) console.log(`        ${each}`)

await endChrome()

// The same from the script that takes the pictures, in the run it makes anyway.
const capture = async question => {
  const began = Date.now()
  const { stdout } = await promisify(execFile)(
    'node',
    [script, browser, mockup, '390', 'default', 'nopng', ...(question ? [JSON.stringify(question)] : [])],
    { maxBuffer: 64 * 1024 * 1024 },
  )

  return { ...JSON.parse(stdout), ms: Date.now() - began }
}
const bad = questionOf(tokenOf('--space-2', '8px'), '8px * 2', others)
const fine = questionOf(tokenOf('--space-2', '8px'), 'calc(var(--space-1) * 2)', others)
const plain = await capture()
const refused = await capture(bad)
const accepted = await capture(fine)

check('the script is not asked: it says nothing of a value', !('isTaken' in plain))
check(`it says that "${bad.value}" is not taken`, refused.isTaken === false)
check(`and that "${fine.value}" is`, accepted.isTaken === true)
check(
  'the picture is the same with the question as without',
  JSON.stringify({ ...refused, isTaken: undefined, ms: 0 }) === JSON.stringify({ ...plain, ms: 0 }),
)
console.log(`      a run took ${plain.ms} ms unasked, ${refused.ms} and ${accepted.ms} ms asked`)

process.exit(failed ? 1 : 0)
