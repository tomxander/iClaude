// Chrome: starting it, talking to it, and ending it with all it started.
//
// It is driven over a pipe that only this script holds. A port would let any
// program of the machine have it read files as the person; and Chrome leaves
// when the pipe closes, which it does even where this script is killed.

import { spawn } from 'node:child_process'

import { Failure, within } from './failure.mjs'
import { makeFolder, noteOwner, profileIn, removeFolder } from './run-folder.mjs'

/** The hosts web fonts come from: the only ones Chrome is let near. */
export const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com']

const FLAGS = [
  '--headless=new',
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

/** The most one message may hold: more is no mockup. */
const MOST_MESSAGE = 256 * 1024 * 1024

/** The longest path a socket may have, with room for the names Chrome adds. */
const LONGEST_HOME = 32

let chrome
let folder
let link
let isEnding = false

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

let ending

/** Ends the Chrome there is and takes its folder away, once for all who ask. */
const endRun = () =>
  (ending ??= clearRun().finally(() => {
    ending = undefined
  }))

async function clearRun() {
  const child = chrome
  const its = folder

  if (child) {
    const gone = isRunning(child)
      ? new Promise(done => child.once('exit', done))
      : Promise.resolve()

    link?.close()
    if (link) await within(gone, 1_500)
    await killGroup(child)
    await within(gone, 3_000)
  }
  if (its) await removeFolder(its)
  chrome = undefined
  folder = undefined
  link = undefined
}

/** Ends Chrome for good: one still being started is not let start. */
export function endChrome() {
  isEnding = true

  return endRun()
}

/** Reads and writes DevTools messages on Chrome's pipe, a NUL after each. */
function connect(child) {
  const [, , , input, output] = child.stdio
  const waiting = new Map()
  const heard = new Map()
  let parts = []
  let held = 0
  let last = 0
  let lose
  const lost = new Promise((_, fail) => {
    lose = why => fail(new Failure(why))
  })

  lost.catch(() => undefined)
  child.on('exit', () => lose('the browser went away'))

  const take = text => {
    // Chrome writes the number first, and only its answers have one.
    const id = Number(/^\{"id":(\d+)[,}]/.exec(text)?.[1])
    const asked = waiting.get(id)

    if (asked?.isRaw && !text.startsWith('"error"', text.indexOf(',') + 1)) {
      waiting.delete(id)

      return asked.done(text)
    }

    const { method, params, result, error } = JSON.parse(text)

    if (!asked) return heard.get(method)?.(params)

    waiting.delete(id)
    if (error) asked.fail(new Error(`${asked.name}: ${error.message}`))
    else asked.done(result)
  }

  output.on('data', data => {
    let from = 0

    for (let at = data.indexOf(0); at >= 0; at = data.indexOf(0, from)) {
      const text = Buffer.concat([...parts, data.subarray(from, at)]).toString()

      parts = []
      held = 0
      from = at + 1
      take(text)
    }
    if (from < data.length) {
      parts.push(data.subarray(from))
      held += data.length - from
    }
    if (held > MOST_MESSAGE) lose('there is too much on the page to read')
  })

  const post = (id, name, params, sessionId) =>
    input.write(`${JSON.stringify({ id, method: name, params, sessionId })}\0`)
  const ask = (name, params, sessionId, isRaw) =>
    Promise.race([
      lost,
      new Promise((done, fail) => {
        waiting.set(++last, { done, fail, name, isRaw })
        post(last, name, params, sessionId)
      }),
    ])

  return {
    send: (name, params = {}, sessionId) => ask(name, params, sessionId, false),
    /** The answer as Chrome wrote it, for who has the time to read it. */
    sendRaw: (name, params, sessionId) => ask(name, params, sessionId, true),
    on: (method, hear) => heard.set(method, hear),
    close: () => post(++last, 'Browser.close', {}),
  }
}

/** Starts Chrome on a new profile; `said` is why it did not come up. */
async function startOnce(browser, extra) {
  if (isEnding) return { said: '' }

  // From here to the end of the start nothing waits, for a signal to find
  // either nothing or all that is to be ended.
  folder = makeFolder()
  noteOwner(folder)
  chrome = spawn(
    browser,
    [
      ...FLAGS,
      ...extra,
      `--user-data-dir=${profileIn(folder)}`,
      'about:blank',
    ],
    {
      // A group of its own, for all of it to be ended together.
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'],
      windowsHide: true,
      // What it leaves in the temporary folder goes with the run's own.
      ...(folder.length <= LONGEST_HOME && {
        env: { ...process.env, TMPDIR: folder },
      }),
    },
  )

  const child = chrome
  let said = ''

  for (const pipe of child.stdio) pipe?.on('error', () => undefined)
  child.stderr.setEncoding('utf8').on('data', text => {
    said = (said + text).slice(-20_000)
  })

  const ended = new Promise((done, fail) => {
    child.on('error', error =>
      fail(
        new Failure(`the browser could not be started: ${error.message}`, true),
      ),
    )
    // `close`, for all it said to be there.
    child.on('close', () => done({ said }))
  })

  if (child.pid) noteOwner(folder, child.pid)
  link = connect(child)

  const up = link.send('Browser.getVersion').then(
    () => ({ link }),
    () => ended,
  )

  return Promise.race([up, ended])
}

const isRootRefusal = said => /running as root without --no-sandbox/i.test(said)

/** Why Chrome did not come up, out of all it said. */
function reasonIn(said) {
  if (/no usable sandbox/i.test(said)) {
    return 'this system does not let the browser use its sandbox; Google Chrome installed as a package usually may, and CHROME_PATH can name it'
  }

  const lines = said
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
  const told =
    lines.find(line => /:(FATAL|ERROR):/.test(line)) ??
    lines.findLast(line => !/^(#\d+ |\[end of stack trace\])/.test(line))

  // Without the time and place in Chrome's own code.
  return told?.replace(/^\[[^\]]*\]\s*/, '')
}

/** Starts Chrome and answers the link to it. */
export async function startChrome(browser) {
  let started = await startOnce(browser, [])

  // Chrome refuses its sandbox to root, as in a container. For that one case,
  // told by its own words, it is started without: the page still runs no
  // script and is still handed only the design's files.
  if (
    !started.link &&
    isRootRefusal(started.said) &&
    process.getuid?.() === 0
  ) {
    await endRun()
    started = await startOnce(browser, ['--no-sandbox'])
  }
  if (started.link) return started.link

  const why = reasonIn(started.said)

  throw new Failure(`the browser did not start${why ? `: ${why}` : ''}`, true)
}
