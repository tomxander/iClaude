// Draws a page up as a paint list, beside the script that waits for it: a page
// with a great deal of text keeps this thread busy, and not the one that has
// to end Chrome in time.

import { parentPort, workerData } from 'node:worker_threads'

import { lettersFrom } from './letters/index.mjs'
import { wantedIn } from './letters/wanted.mjs'
import { paintOf } from './paint/index.mjs'

const { snapshot, settled, size, isLettered } = workerData
let answer

parentPort.on('message', told => answer(told))

const post = message =>
  new Promise(done => {
    answer = done
    parentPort.postMessage(message)
  })
const ask = asked => post({ asked })
const { result } = JSON.parse(snapshot)
const painted = await paintOf(result, settled, size, ask)

if (isLettered) {
  try {
    // The page is the mockup no more once it is asked for its letters.
    const { pdf, ...set } = await post({ wanted: wantedIn(painted.paint) })

    painted.letters = lettersFrom(Buffer.from(pdf, 'base64'), set)
  } catch {
    // The words are drawn as text then.
  }
}

parentPort.postMessage({ painted: JSON.stringify(painted) })
parentPort.close()
