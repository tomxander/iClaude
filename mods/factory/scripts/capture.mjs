#!/usr/bin/env node
// Reads one state of a mockup as Chrome lays it out, and prints it as one line
// of JSON: the `Capture` of types/index.d.ts.
//
//   node capture.mjs <browser> <file> <width> <state> <png|nopng> [question] [letters]
//
// `letters` has the letters of its words come along as shapes, which takes a
// little longer.
//
// A question is `{"value": "8px", "properties": ["padding"]}`: whether Chrome
// takes the value for any of the properties is answered as `isTaken`. A list
// of them is answered with a list, one answer for each.
//
// On failure it exits 1, or 2 where the browser did not start, the reason on
// the last line of stderr. The mockup is not trusted: no script of its runs,
// it is handed only the design folder's own files by this script, and it
// reaches no host but Google's fonts. Chrome gets a new profile; both are gone
// when this ends, however it ends. For that nothing here may take long: this
// thread keeps the time and hears the signals.

import { endChrome } from './chrome.mjs'
import { Failure } from './failure.mjs'
import { HEIGHTS, read } from './open-page.mjs'
import { sweep } from './run-folder.mjs'

const LIMIT_MS = 25_000

/** The most questions of one run: each is one more call into the page. */
const MOST_ASKED = 100

const asQuestion = ({ value, properties }) =>
  typeof value === 'string' &&
  Array.isArray(properties) &&
  properties.every(each => typeof each === 'string')
    ? { value, properties }
    : undefined

/** The question, or the list of them, as passed; undefined where it is none. */
function questionIn(text) {
  try {
    const asked = JSON.parse(text)

    if (!Array.isArray(asked)) return asQuestion(asked)

    const all = asked.map(asQuestion)

    return all.length <= MOST_ASKED && all.every(Boolean) ? all : undefined
  } catch {
    return undefined
  }
}

function argumentsOf([browser, file, width, state, png, ...more]) {
  const isLettered = more.at(-1) === 'letters'
  const [asked, ...others] = isLettered ? more.slice(0, -1) : more
  const question = asked === undefined ? undefined : questionIn(asked)

  if (
    !browser ||
    !file ||
    !HEIGHTS[width] ||
    !/^(default|empty|loading|error)$/.test(state) ||
    !/^(no)?png$/.test(png) ||
    (asked !== undefined && !question) ||
    others.length > 0
  ) {
    throw new Failure(
      'usage: capture.mjs <browser> <file> <390|1440> <default|empty|loading|error> <png|nopng> [question] [letters]',
    )
  }

  return {
    browser,
    file,
    width: Number(width),
    state,
    isPng: png === 'png',
    question,
    isLettered,
  }
}

let isEnding = false

/** Ends Chrome, then this script: with a line of output, or with a reason. */
async function finish(line, error) {
  if (isEnding) return
  isEnding = true

  await endChrome().catch(() => undefined)

  const [stream, text] =
    error === undefined
      ? [process.stdout, line]
      : [process.stderr, String(error?.message ?? error).replace(/\s+/g, ' ')]
  await new Promise(done => stream.write(`${text}\n`, done))
  // 3 says that the line is an error's own, and not in words for the person.
  process.exit(
    error === undefined
      ? 0
      : error?.isMachine
        ? 2
        : error instanceof Failure
          ? 1
          : 3,
  )
}

const failed = error => void finish(undefined, error)

for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
  process.on(signal, () =>
    failed(new Failure('it was stopped before the picture was taken')),
  )
}
process.on('uncaughtException', failed)
process.on('unhandledRejection', failed)
setTimeout(
  failed,
  LIMIT_MS,
  new Failure(`the page took longer than ${LIMIT_MS / 1000} seconds to read`),
)

try {
  const asked = argumentsOf(process.argv.slice(2))

  await sweep()
  await finish(await read(asked))
} catch (error) {
  await finish(undefined, error)
}
