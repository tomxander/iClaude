// Has a real browser give the letters of the mockups as shapes, which the test
// kit can't: that all plain words have theirs, that nothing else of the picture
// changes by it, how much they come to and how long they take.
//
//   node tests/fixtures/letters-real.mjs [browser] [mockup.html ...]

import { execFile } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { letterKey, sizedKey } from '../../scripts/letters/key.mjs'
import { wantedIn } from '../../scripts/letters/wanted.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const script = join(here, '../../scripts/capture.mjs')
const [browser = 'google-chrome', ...given] = process.argv.slice(2)
const mockups = given.length
  ? given
  : ['design/screens/recipe', 'four/screens/market', 'four/screens/essay'].map(
      each => join(here, 'mockups', `${each}.html`),
    )
const run = promisify(execFile)
const MOST = 300_000

async function capture(file, width, ...more) {
  const from = performance.now()
  const { stdout } = await run(
    'node',
    [script, browser, file, width, 'default', 'nopng', ...more],
    { maxBuffer: 1e9 },
  )

  return { read: JSON.parse(stdout), ms: performance.now() - from }
}

let isWrong = false

for (const file of mockups) {
  for (const width of ['390', '1440']) {
    const plain = await capture(file, width)
    const { read, ms } = await capture(file, width, 'letters')
    const { letters = {}, ...rest } = read
    const words = read.paint.filter(each => wantedIn([each]).length > 0)
    const missing = words.filter(text => {
      const its = letters[sizedKey(text)] ?? letters[letterKey(text)]

      return [...text.s.normalize('NFC')].some(each => !its?.of[each])
    })
    const length = JSON.stringify(letters).length
    const isSame = JSON.stringify(rest) === JSON.stringify(plain.read)
    const isRight = isSame && missing.length === 0 && length <= MOST

    isWrong ||= !isRight
    console.log(
      `${isRight ? 'ok   ' : 'FAIL '} ${file.split('/').at(-1)} at ${width}:`,
      `${words.length} texts, ${missing.length} with a letter missing,`,
      `${length} characters, ${Math.round(ms - plain.ms)} ms more`,
    )
    if (!isSame) console.log('      the rest of the picture is another')
    for (const { s } of missing.slice(0, 5)) console.log(`      ${s}`)
  }
}

process.exit(isWrong ? 1 : 0)
