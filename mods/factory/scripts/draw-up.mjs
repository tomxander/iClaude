// Draws a page up as a paint list, beside the script that waits for it: a page
// with a great deal of text keeps this thread busy, and not the one that has
// to end Chrome in time.

import { parentPort, workerData } from 'node:worker_threads'

import { paintOf } from './paint/index.mjs'

const { snapshot, settled, size } = workerData
let answer

parentPort.on('message', told => answer(told))

const ask = asked =>
  new Promise(done => {
    answer = done
    parentPort.postMessage({ asked })
  })
const { result } = JSON.parse(snapshot)
const painted = await paintOf(result, settled, size, ask)

parentPort.postMessage({ painted: JSON.stringify(painted) })
parentPort.close()
