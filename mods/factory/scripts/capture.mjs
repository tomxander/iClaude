#!/usr/bin/env node
// Reads one state of a mockup as Chrome lays it out, and prints it as one line
// of JSON: the `Capture` of types/index.d.ts.
//
//   node capture.mjs <browser> <file> <width> <state> <png|nopng>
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

function argumentsOf([browser, file, width, state, png]) {
  if (
    !browser ||
    !file ||
    !HEIGHTS[width] ||
    !/^(default|empty|loading|error)$/.test(state) ||
    !/^(no)?png$/.test(png)
  ) {
    throw new Failure(
      'usage: capture.mjs <browser> <file> <390|1440> <default|empty|loading|error> <png|nopng>',
    )
  }

  return { browser, file, width: Number(width), state, isPng: png === 'png' }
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
