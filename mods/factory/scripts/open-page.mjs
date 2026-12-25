// Opens a mockup in Chrome and reads one state of it.

import { realpath } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Worker } from 'node:worker_threads'

import { startChrome } from './chrome.mjs'
import { Failure, within } from './failure.mjs'
import { contentOf, guard } from './guard.mjs'
import { AT, marked } from './marking.mjs'
import { drawings } from './page/drawings.mjs'
import { faults } from './page/faults.mjs'
import { fields } from './page/fields.mjs'
import { inks } from './page/inks.mjs'
import { PLACE, setLetters } from './page/letters.mjs'
import { lines } from './page/lines.mjs'
import { ground, measure, takes, takesEach } from './page/measure.mjs'
import { hiddenByHand, pieces } from './page/pieces.mjs'
import { footOf, heightOf, loadFonts, prepare, stretch } from './page/prepare.mjs'
import { reading } from './page/reading.mjs'
import { turns } from './page/turns.mjs'
import { STYLES } from './paint/index.mjs'

export const HEIGHTS = { 390: 844, 1440: 900 }

/** How long web fonts may hold the page up. */
const LOAD_MS = 6_000
const FONTS_MS = 3_000
/** How long the letters may take; without them the picture still comes. */
const LETTERS_MS = 3_000
const TALLEST_PNG = 4_000
/** An Image of the pane holds 2 MiB, which is this much in base64. */
const MOST_PNG = 2_790_000

/** Runs a function of page/ beside the page, out of its reach. */
async function call(send, contextId, run, given) {
  const { result, exceptionDetails } = await send('Runtime.evaluate', {
    contextId,
    expression: `(${run})(${given.map(each => JSON.stringify(each)).join(', ')})`,
    returnByValue: true,
    awaitPromise: true,
  })

  if (exceptionDetails) {
    throw new Error(
      exceptionDetails.exception?.description?.split('\n')[0] ??
        'the page could not be read',
    )
  }

  return result.value
}

/** Loads the mockup and answers `run`, which calls a function in it. */
async function load(link, session, { address, width }) {
  const send = (name, params) => link.send(name, params, session)
  const loaded = new Promise(done => link.on('Page.loadEventFired', done))

  await send('Emulation.setScriptExecutionDisabled', { value: true })
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] })
  await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height: HEIGHTS[width],
    deviceScaleFactor: 1,
    mobile: false,
  })
  await send('Emulation.setEmulatedMedia', {
    media: 'screen',
    features: [
      { name: 'prefers-color-scheme', value: 'light' },
      { name: 'prefers-reduced-motion', value: 'reduce' },
    ],
  })

  const { frameId, errorText } = await send('Page.navigate', { url: address })

  if (errorText) {
    throw new Failure(`the mockup could not be opened: ${errorText}`)
  }
  if ((await within(loaded, LOAD_MS, 'late')) === 'late') {
    await send('Page.stopLoading')
  }

  const { frameTree } = await send('Page.getFrameTree')

  if (frameTree.frame.url !== address) {
    throw new Failure('the mockup leads on to another page by itself')
  }

  const { executionContextId } = await send('Page.createIsolatedWorld', {
    frameId,
    worldName: 'factory',
  })

  const run = (what, ...given) => call(send, executionContextId, what, given)

  await run(reading)

  return run
}

/** What the page tells of itself beside Chrome's record of it. */
async function settle(run) {
  const told = {}
  const add = more => {
    for (const [mark, facts] of Object.entries(more)) {
      told[mark] = { ...told[mark], ...facts }
    }
  }

  // The turns go first: from then on all is upright.
  for (const each of [turns, drawings, fields, inks, lines]) add(await run(each))

  return { told, ...(await run(ground)) }
}

/** The paint list, drawn up beside this thread for its clock to go on. */
function drawUp(workerData, ask, print) {
  const worker = new Worker(new URL('./draw-up.mjs', import.meta.url), {
    workerData,
  })

  return new Promise((done, fail) => {
    worker.on('error', fail)
    worker.on('message', ({ asked, wanted, painted }) => {
      if (painted !== undefined) done(painted)
      else if (wanted) print(wanted).then(told => worker.postMessage(told), fail)
      else ask(asked).then(told => worker.postMessage(told), fail)
    })
  })
}

/** A picture of the page from its top, as tall as an Image can take it. */
async function screenshot(send, width, h) {
  for (const part of [1, 0.5, 0.25]) {
    const height = Math.ceil(Math.min(h, TALLEST_PNG) * part)
    const { data } = await send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width, height, scale: 1 },
    })

    if (data.length <= MOST_PNG) return data
  }

  return undefined
}

/** The letters of `fonts` as printed, and what stands where; or nothing. */
async function printLetters(run, send, fonts) {
  const print = async () => {
    const { sets } = await run(setLetters, fonts, PLACE)
    const { data } = await send('Page.printToPDF', {
      preferCSSPageSize: true,
      generateTaggedPDF: false,
    })

    return { pdf: data, sets, place: PLACE }
  }

  return within(print().catch(() => undefined), LETTERS_MS)
}

/** Where the mockup and its design really are. */
async function placesOf(file) {
  const main = await realpath(file).catch(() => {
    throw new Failure(`${file} is not there`)
  })
  const design = await realpath(dirname(dirname(resolve(file))))

  if (dirname(dirname(main)) !== design) {
    throw new Failure('the mockup is a link to a file outside the design')
  }

  return { main, design }
}

/**
 * The mockup as it is served: each part says where the file has it. One in
 * UTF-16, which Chrome tells by its first two bytes, is served as it is.
 */
const markedFile = file =>
  /^(?:fffe|feff)/.test(file.toString('hex', 0, 2))
    ? file
    : Buffer.from(marked(file.toString()))

/** Opens a mockup in a Chrome of its own, as it is. */
export async function begin({ browser, file, width }) {
  const { main, design } = await placesOf(file)
  const address = pathToFileURL(resolve(file)).href
  const body = markedFile(await contentOf(main))
  const link = await startChrome(browser)
  const { targetInfos } = await link.send('Target.getTargets')
  const page = targetInfos.find(({ type }) => type === 'page')
  const { sessionId: session } = await link.send('Target.attachToTarget', {
    targetId: page.targetId,
    flatten: true,
  })

  guard(link, session, { address, body, design, main })

  return {
    run: await load(link, session, { address, width }),
    send: (name, params) => link.send(name, params, session),
    sendRaw: (name, params) => link.sendRaw(name, params, session),
  }
}

/** Shows a state of an open mockup as a whole; answers how tall it is. */
export async function show(run, state) {
  if ((await run(prepare, state)).isMissing) {
    throw new Failure(`it has no <section data-state="${state}">`)
  }
  await within(run(loadFonts), FONTS_MS)
  await run(stretch)

  return run(heightOf)
}

/**
 * Opens a state of a mockup and answers all there is to draw it up from, with
 * `ask` for what turns out to be missing.
 */
export async function open({ browser, file, width, state, isPng, question }) {
  const { run, send, sendRaw } = await begin({ browser, file, width })
  // Of the browser itself: the page has no say in it.
  const isTaken = !question
    ? undefined
    : Array.isArray(question)
      ? await run(takesEach, question)
      : await run(takes, question)

  await run(hiddenByHand)

  const h = await show(run, state)
  const foot = await run(footOf)
  // These first, since reading the page further changes it.
  const parts = {
    pieces: await run(pieces, state, AT),
    faults: await run(faults),
    ...(foot > 0 && { foot }),
  }
  const png = isPng ? await screenshot(send, width, h) : undefined
  const settled = await settle(run)
  const snapshot = await sendRaw('DOMSnapshot.captureSnapshot', {
    computedStyles: STYLES,
  })

  return {
    page: { snapshot, settled, size: { w: width, h } },
    png,
    isTaken,
    parts,
    ask: asked => run(measure, asked),
    // Last of all, since nothing of the mockup is left then.
    print: fonts => printLetters(run, send, fonts),
  }
}

/**
 * One state of a mockup at a width, as the JSON of a `Capture`, with whether
 * the browser takes the value that was asked about, where one was.
 */
export async function read(asked) {
  const { page, png, isTaken, parts, ask, print } = await open(asked)
  const { isLettered } = asked
  const painted = await drawUp({ ...page, isLettered }, ask, print)
  const head = JSON.stringify({
    ...page.size,
    ...(png && { png }),
    isTaken,
    ...parts,
  })

  // Put together as text: the list may be long.
  return `${head.slice(0, -1)},${painted.slice(1)}`
}
