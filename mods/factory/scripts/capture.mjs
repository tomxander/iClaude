#!/usr/bin/env node
// Reads one state of a mockup as Chrome lays it out, and prints it as one line
// of JSON: the `Capture` of types/index.d.ts.
//
//   node capture.mjs <browser> <file> <width> <state> <png|nopng>
//
// On failure it exits 1, the reason on the last line of stderr. The mockup is
// not trusted: no script of its runs, it is handed only the design folder's
// own files by this script, and it reaches no host but Google's fonts. Chrome
// gets a new profile; both are gone when this ends, however it ends.

import { spawn } from 'node:child_process'
import { mkdtemp, readFile, realpath, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import {
  dirname,
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import {
  STYLES,
  heightOf,
  measure,
  paintOf,
  prepare,
  settle,
} from './read-page.mjs'

const LIMIT_MS = 25_000
/** How long web fonts may hold the page up. */
const LOAD_MS = 6_000
const FONTS_MS = 3_000
const TALLEST_PNG = 4_000
/** The mod can take 4 MiB in one answer: this leaves room for the rest. */
const MOST_PNG = 3_000_000
const MOST_FILE = 20 * 1024 * 1024
const HEIGHTS = { 390: 844, 1440: 900 }

const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com']

const TYPES = {
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
}

const POLICY = [
  "default-src 'none'",
  `style-src 'unsafe-inline' file: https://${FONT_HOSTS[0]}`,
  `font-src data: file: https://${FONT_HOSTS[1]}`,
  'img-src data: file:',
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

const FLAGS = [
  '--headless=new',
  '--remote-debugging-port=0',
  // Beside the port, a pipe nothing is sent on: Chrome leaves when it closes,
  // which it does even where this script is killed outright.
  '--remote-debugging-pipe',
  '--no-first-run',
  '--no-default-browser-check',
  '--no-pings',
  '--disable-background-networking',
  '--disable-breakpad',
  '--disable-component-update',
  '--disable-default-apps',
  '--disable-extensions',
  '--disable-sync',
  '--hide-scrollbars',
  '--force-color-profile=srgb',
  '--password-store=basic',
  '--use-mock-keychain',
  // Whatever is not asked for through the page, such as a preconnect, ends at
  // a proxy that is not there; the font hosts alone are let past it.
  '--proxy-server=http://127.0.0.1:9',
  `--proxy-bypass-list=<-loopback>;${FONT_HOSTS.join(';')}`,
]

/** Why there is no picture, in words for the person. */
class Failure extends Error {}

/** `promise`, or `late` where it takes longer. */
function within(promise, ms, late) {
  let timer
  const limit = new Promise(done => {
    timer = setTimeout(done, ms, late)
  })

  return Promise.race([promise, limit]).finally(() => clearTimeout(timer))
}

/* Chrome: starting it, and ending it with all it started. */

let chrome
let profile
let socket

const isRunning = child => child.exitCode === null && child.signalCode === null

/** Stops the Chrome this script started, by the group it leads. */
function killGroup({ pid }) {
  if (pid === undefined) return Promise.resolve()

  if (process.platform === 'win32') {
    return new Promise(done => {
      spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' })
        .on('error', done)
        .on('exit', done)
    })
  }

  try {
    process.kill(-pid, 'SIGKILL')
  } catch {
    // None of them is left.
  }

  return Promise.resolve()
}

async function endChrome() {
  const child = chrome

  if (child) {
    const gone = isRunning(child)
      ? new Promise(done => child.once('exit', done))
      : Promise.resolve()

    if (socket?.readyState === 1) {
      socket.send(JSON.stringify({ id: 0, method: 'Browser.close' }))
      await within(gone, 1_500)
    }
    await killGroup(child)
    await within(gone, 3_000)
    chrome = undefined
  }
  if (profile) {
    await rm(profile, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 50,
    })
    profile = undefined
  }
}

const isRootRefusal = said => /running as root without --no-sandbox/i.test(said)

/** Starts Chrome on a new profile and answers where it listens. */
async function startOnce(browser, extra) {
  profile = await mkdtemp(join(tmpdir(), 'factory-chrome-'))
  chrome = spawn(
    browser,
    [...FLAGS, ...extra, `--user-data-dir=${profile}`, 'about:blank'],
    {
      // A group of its own, for all of it to be ended together.
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'],
      windowsHide: true,
    },
  )
  for (const pipe of chrome.stdio) pipe?.on('error', () => undefined)

  let said = ''

  return new Promise((done, fail) => {
    chrome.on('error', error =>
      fail(new Failure(`the browser could not be started: ${error.message}`)),
    )
    chrome.stderr.setEncoding('utf8').on('data', text => {
      said = (said + text).slice(-20_000)
      const address = /DevTools listening on (ws:\/\/\S+)/.exec(said)?.[1]
      if (address) done({ address })
    })
    // `close`, for all it said to be there.
    chrome.on('close', () => done({ said }))
  })
}

async function startChrome(browser) {
  let started = await startOnce(browser, [])

  // Chrome refuses its sandbox to root, as in a container. For that one case,
  // told by its own words, it is started without: the page still runs no
  // script and is still handed only the design's files.
  if (
    started.said !== undefined &&
    isRootRefusal(started.said) &&
    process.getuid?.() === 0
  ) {
    await endChrome()
    started = await startOnce(browser, ['--no-sandbox'])
  }
  if (started.address) return started.address

  const last = started.said.trim().split('\n').pop()?.trim()

  throw new Failure(`the browser did not start${last ? `: ${last}` : ''}`)
}

/* Talking to it. */

function connect(address) {
  const waiting = new Map()
  const heard = new Map()
  let last = 0

  socket = new WebSocket(address)
  socket.onmessage = ({ data }) => {
    const { id, method, params, result, error } = JSON.parse(data)

    if (id === undefined) return heard.get(method)?.(params)

    const { done, fail, name } = waiting.get(id) ?? {}
    waiting.delete(id)
    if (error) fail?.(new Error(`${name}: ${error.message}`))
    else done?.(result)
  }

  const lost = new Promise((_, fail) => {
    socket.onclose = () => fail(new Failure('the browser went away'))
  })
  lost.catch(() => undefined)

  return {
    opened: Promise.race([
      lost,
      new Promise((done, fail) => {
        socket.onopen = done
        socket.onerror = () =>
          fail(new Failure('the browser could not be reached'))
      }),
    ]),
    send: (name, params = {}, sessionId) =>
      Promise.race([
        lost,
        new Promise((done, fail) => {
          waiting.set(++last, { done, fail, name })
          socket.send(
            JSON.stringify({ id: last, method: name, params, sessionId }),
          )
        }),
      ]),
    on: (method, hear) => heard.set(method, hear),
  }
}

/* What the page may have. */

/** The file a `file:` address leads to, where it is the design's to load. */
async function designFile(address, design, main) {
  const url = new URL(address)

  // On Windows a host makes it another machine's file.
  if (url.protocol !== 'file:' || url.host !== '') return undefined

  const asked = fileURLToPath(url)
  const real = await realpath(asked)

  if (real === main) return undefined

  const inside = relative(design, real)
  // Another drive of Windows is not reached by `..`.
  const isInside =
    inside !== '' && !/^\.\.(?:[\\/]|$)/.test(inside) && !isAbsolute(inside)
  const type = TYPES[extname(real).toLowerCase()]

  // What starts with a dot is left out of the design's print.
  if (
    !isInside ||
    !type ||
    inside.split(sep).some(part => part.startsWith('.'))
  ) {
    return undefined
  }

  return { type, body: await contentOf(real) }
}

async function contentOf(path) {
  const found = await stat(path)

  if (!found.isFile() || found.size > MOST_FILE)
    throw new Error('not a file to load')

  return readFile(path)
}

const isFont = ({ url, method }, type) => {
  const { protocol, host } = new URL(url)

  return (
    method === 'GET' &&
    protocol === 'https:' &&
    FONT_HOSTS.includes(host) &&
    /^(Stylesheet|Font)$/.test(type)
  )
}

/** Answers every request of the page itself, or refuses it. */
function guard({ send, on }, session, { address, body, design, main }) {
  let isServed = false

  const answer = (requestId, type, content, more = []) =>
    send(
      'Fetch.fulfillRequest',
      {
        requestId,
        responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: type }, ...more],
        body: content.toString('base64'),
      },
      session,
    )

  const decide = async ({ requestId, request, resourceType }) => {
    if (resourceType === 'Document') {
      // The mockup once, and no page it would lead to or hold. An answer
      // without content leaves the mockup standing; a refusal would not.
      if (isServed || request.url !== address) {
        await send(
          'Fetch.fulfillRequest',
          { requestId, responseCode: 204 },
          session,
        )
        return true
      }
      isServed = true
      await answer(requestId, 'text/html; charset=utf-8', body, [
        { name: 'Content-Security-Policy', value: POLICY },
      ])
      return true
    }
    if (isFont(request, resourceType)) {
      await send('Fetch.continueRequest', { requestId }, session)
      return true
    }

    const file = await designFile(request.url, design, main)
    if (!file) return false
    await answer(requestId, file.type, file.body)
    return true
  }

  on('Fetch.requestPaused', paused => {
    void decide(paused)
      .catch(() => false)
      .then(isAnswered =>
        isAnswered
          ? undefined
          : send(
              'Fetch.failRequest',
              { requestId: paused.requestId, errorReason: 'BlockedByClient' },
              session,
            ),
      )
      .catch(() => undefined)
  })
}

/** Runs a function of read-page.mjs beside the page, out of its reach. */
async function call({ send }, session, contextId, run, ...given) {
  const { result, exceptionDetails } = await send(
    'Runtime.evaluate',
    {
      contextId,
      expression: `(${run})(${given.map(each => JSON.stringify(each)).join(', ')})`,
      returnByValue: true,
      awaitPromise: true,
    },
    session,
  )

  if (exceptionDetails) {
    throw new Error(
      exceptionDetails.exception?.description?.split('\n')[0] ??
        'the page could not be read',
    )
  }

  return result.value
}

async function read({ browser, file, width, state, isPng }) {
  const main = await realpath(file).catch(() => {
    throw new Failure(`${file} is not there`)
  })
  const design = await realpath(dirname(dirname(resolve(file))))

  if (dirname(dirname(main)) !== design) {
    throw new Failure('the mockup is a link to a file outside the design')
  }

  const address = pathToFileURL(resolve(file)).href
  const body = await contentOf(main)
  const chromeAt = await startChrome(browser)
  const link = connect(chromeAt)

  await link.opened

  const { targetInfos } = await link.send('Target.getTargets')
  const page = targetInfos.find(({ type }) => type === 'page')
  const { sessionId: session } = await link.send('Target.attachToTarget', {
    targetId: page.targetId,
    flatten: true,
  })
  const send = (name, params) => link.send(name, params, session)
  const loaded = new Promise(done => link.on('Page.loadEventFired', done))

  guard(link, session, { address, body, design, main })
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

  if (errorText)
    throw new Failure(`the mockup could not be opened: ${errorText}`)
  if ((await within(loaded, LOAD_MS, 'late')) === 'late')
    await send('Page.stopLoading')

  const { executionContextId } = await send('Page.createIsolatedWorld', {
    frameId,
    worldName: 'factory',
  })
  const run = (what, ...given) =>
    call(link, session, executionContextId, what, ...given)
  const shown = await run(prepare, state)

  if (shown.missing) {
    throw new Failure(`it has no <section data-state="${state}">`)
  }

  await within(run('() => document.fonts.ready.then(() => true)'), FONTS_MS)

  const h = await run(heightOf)
  // First, since reading the page changes it.
  const png = isPng ? await screenshot(send, width, h) : undefined
  const settled = await run(settle)
  const snapshot = await send('DOMSnapshot.captureSnapshot', {
    computedStyles: STYLES,
    includePaintOrder: true,
  })
  const painted = await paintOf(snapshot, settled, { w: width, h }, asked =>
    run(measure, asked),
  )

  return { w: width, h, ...painted, ...(png && { png }) }
}

/** A picture of the page from its top, as tall as the mod can take it. */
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
async function finish(line, why) {
  if (isEnding) return
  isEnding = true

  await endChrome().catch(() => undefined)

  const [stream, text] =
    why === undefined
      ? [process.stdout, line]
      : [process.stderr, why.replace(/\s+/g, ' ')]
  await new Promise(done => stream.write(`${text}\n`, done))
  process.exit(why === undefined ? 0 : 1)
}

const failed = error => finish(undefined, error?.message ?? String(error))

for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
  process.on(
    signal,
    () => void finish(undefined, 'it was stopped before the picture was taken'),
  )
}
process.on('uncaughtException', failed)
process.on('unhandledRejection', failed)
setTimeout(
  () =>
    void finish(
      undefined,
      `the page took longer than ${LIMIT_MS / 1000} seconds to read`,
    ),
  LIMIT_MS,
)

if (typeof WebSocket === 'undefined') {
  await failed(
    new Failure(
      `Node 22 or newer is needed to take pictures, and this is ${process.version}`,
    ),
  )
}

try {
  await finish(JSON.stringify(await read(argumentsOf(process.argv.slice(2)))))
} catch (error) {
  await failed(error)
}
