import type { EngineInterface } from 'claude-code'

import type { Capture, Paint, Question, StateName } from '../../types'
import { NAME_FORM, SCREEN_NAME } from '../docs/brief'
import { isRecord } from '../line/keep'
import { statOf } from '../line/place'
import { lettersFrom } from './letters'
import type { Folder } from './mockups'
import { faultsFrom, piecesFrom } from './parts'

/**
 * Names a browser goes by on the path, in the order to try them: Chrome, then
 * the others that are Chromium inside and take the same commands.
 */
const NAMES = [
  'google-chrome',
  'google-chrome-stable',
  'chromium',
  'chromium-browser',
  'microsoft-edge',
  'microsoft-edge-stable',
  'brave-browser',
]

const MAC = [
  'Google Chrome.app/Contents/MacOS/Google Chrome',
  'Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  'Chromium.app/Contents/MacOS/Chromium',
  'Brave Browser.app/Contents/MacOS/Brave Browser',
]

const WINDOWS = [
  'Google\\Chrome\\Application\\chrome.exe',
  'Microsoft\\Edge\\Application\\msedge.exe',
]

/** Where Playwright keeps a Chromium, in the folder of one `chromium-<n>`. */
const PLAYWRIGHT = [
  'chrome-linux/chrome',
  'chrome-linux64/chrome',
  ...['chrome-mac', 'chrome-mac-arm64', 'chrome-mac-x64'].flatMap(folder => [
    `${folder}/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
    `${folder}/Chromium.app/Contents/MacOS/Chromium`,
  ]),
  'chrome-win/chrome.exe',
  'chrome-win64/chrome.exe',
]

/** Longer than the script allows itself, for it to end its Chrome itself. */
const TIMEOUT_MS = 40_000

/** Said where the reason is of no use to anyone but us; the log has it. */
export const NO_REASON = 'something went wrong as it was taken'

export const NO_BROWSER = 'no Chrome, Chromium or Edge was found on this machine'

async function isFile($: EngineInterface, path: string): Promise<boolean> {
  const found = await statOf($, path).catch(() => null)

  return found?.kind === 'file'
}

/** Every place a browser may be, in the order to look. */
async function placesFor($: EngineInterface): Promise<string[]> {
  const asked = await $.env.get('CHROME_PATH')
  const home = await $.env.get('HOME')
  const local = await $.env.get('LOCALAPPDATA')
  // Windows has none of these names on its path.
  const folders = ((await $.env.get('PATH')) ?? '')
    .split(':')
    .filter(folder => folder.startsWith('/'))
  const drives = ['C:\\Program Files', 'C:\\Program Files (x86)', local]

  return [
    ...(asked ? [asked] : []),
    ...NAMES.flatMap(name => folders.map(folder => `${folder}/${name}`)),
    ...MAC.flatMap(app => [
      `/Applications/${app}`,
      ...(home ? [`${home}/Applications/${app}`] : []),
    ]),
    ...WINDOWS.flatMap(app =>
      drives.filter(Boolean).map(drive => `${drive}\\${app}`),
    ),
    // Where Claude Code's cloud sessions keep the Chromium they come with.
    '/opt/pw-browsers/chromium',
  ]
}

/** The Chromiums Playwright has downloaded, the newest first. */
async function downloaded($: EngineInterface): Promise<string[]> {
  const own = await $.env.get('PLAYWRIGHT_BROWSERS_PATH')
  const home = await $.env.get('HOME')
  const local = await $.env.get('LOCALAPPDATA')
  const caches = [
    // `0` has it kept in a project's own packages.
    ...(own && own !== '0' ? [own] : []),
    ...(home
      ? [`${home}/.cache/ms-playwright`, `${home}/Library/Caches/ms-playwright`]
      : []),
    ...(local ? [`${local}/ms-playwright`] : []),
  ]
  const places: string[] = []

  for (const cache of caches) {
    const entries = await $.fs.list(cache).catch(() => [])
    const builds = entries
      .flatMap(({ name }) => /^chromium-(\d+)$/.exec(name)?.[1] ?? [])
      .sort((a, b) => Number(b) - Number(a))

    places.push(
      ...builds.flatMap(build =>
        PLAYWRIGHT.map(path => `${cache}/chromium-${build}/${path}`),
      ),
    )
  }

  return places
}

// In memory and not in `$.state`: a picture is taken beside a drawing, during
// which no state may be written.
let kept: string | undefined

/**
 * The browser to take pictures with, or undefined where there is none. One
 * found is kept for the session while it is there; one not found is looked for
 * again, since the person may put one there.
 */
export async function findBrowser(
  $: EngineInterface,
): Promise<string | undefined> {
  if (kept !== undefined && (await isFile($, kept))) return kept

  kept = undefined

  for (const path of [...(await placesFor($)), ...(await downloaded($))]) {
    if (await isFile($, path)) {
      kept = path

      return path
    }
  }

  return undefined
}

/** A third of the largest window, in px. */
const MOST_FOOT = 300

const isPaint = (value: unknown): value is Paint =>
  isRecord(value) &&
  ['x', 'y', 'w'].every(key => typeof value[key] === 'number') &&
  ((value.k === 'box' && Array.isArray(value.border)) ||
    (value.k === 'text' &&
      typeof value.s === 'string' &&
      typeof value.color === 'string') ||
    (value.k === 'svg' && typeof value.inner === 'string'))

const isPaints = (value: unknown): value is Paint[] =>
  Array.isArray(value) && value.every(isPaint)

/**
 * A picture, with what the browser said of the values it was asked about, in
 * their order. A script from before it took a list answers the first alone.
 */
export type Answered = Capture & { taken?: boolean[] }

const isAnswer = (value: unknown): value is boolean | boolean[] | undefined =>
  value === undefined ||
  typeof value === 'boolean' ||
  (Array.isArray(value) && value.every(each => typeof each === 'boolean'))

function captureFrom(text: string): Answered | undefined {
  let value: unknown

  try {
    value = JSON.parse(text)
  } catch {
    return undefined
  }

  return isRecord(value) &&
    typeof value.w === 'number' &&
    typeof value.h === 'number' &&
    typeof value.bg === 'string' &&
    isPaints(value.paint) &&
    (value.views === undefined ||
      (Array.isArray(value.views) && value.views.every(isPaints))) &&
    // Taken for none they would let a design through.
    (value.faults === undefined || faultsFrom(value.faults) !== undefined) &&
    isAnswer(value.isTaken)
    ? answered(value as Capture & { isTaken?: boolean | boolean[] })
    : undefined
}

function answered({
  isTaken,
  letters: given,
  pieces: parts,
  faults: wrong,
  foot,
  ...capture
}: Capture & { isTaken?: boolean | boolean[] }): Answered {
  // Without its letters or its parts a picture is still one.
  const letters = lettersFrom(given)
  const pieces = piecesFrom(parts)
  const faults = faultsFrom(wrong)

  return {
    ...capture,
    // No window has more at its foot than it shows.
    ...(typeof foot === 'number' && foot > 0 && foot <= MOST_FOOT && { foot }),
    ...(letters && { letters }),
    ...(pieces && { pieces }),
    ...(faults && { faults }),
    ...(isTaken !== undefined && {
      taken: Array.isArray(isTaken) ? isTaken : [isTaken],
    }),
  }
}

/** Why there is no picture; `isMachine` where no other would do better. */
export type Failed = { failed: string; isMachine?: true }

/** What the script exits with where no browser came to run. */
const NO_START = 2

/** And where its last line is an error's own text and no reason of ours. */
const NO_WORDS = 3

/** Keeps an error's own text for the debug log. */
function unsaid($: EngineInterface, why: string): string {
  try {
    $.ui.log(`no picture: ${why}`, { to: 'debug' })
  } catch {
    // The log is no reason to fail.
  }

  return NO_REASON
}

/**
 * Reads one state of a mockup as a browser draws it, at a width. Never throws:
 * `failed` says why there is no picture, in words that end a sentence. The
 * browser that draws it is asked `ask` too, which costs no run of its own, and
 * for the `letters` of its words as shapes, which takes a little longer.
 */
export async function capture(
  $: EngineInterface,
  {
    root,
    screen,
    width,
    state,
    png,
    folder = 'screens',
    ask,
    letters = false,
  }: {
    root: string
    screen: string
    width: 390 | 1440
    state: StateName
    png?: boolean
    folder?: Folder
    ask?: Question[]
    letters?: boolean
  },
): Promise<Answered | Failed> {
  // A variant's is its screen's with a letter, which a long one has room for.
  const named = folder === 'variants' ? screen.replace(/-[abc]$/, '') : screen

  if (!SCREEN_NAME.test(named)) {
    return { failed: `"${screen}" is no screen name; use ${NAME_FORM}` }
  }

  try {
    const browser = await findBrowser($)

    if (browser === undefined) return { failed: NO_BROWSER, isMachine: true }

    const ran = await $.process.run(
      [
        'node',
        `${$.plugin.root}/scripts/capture.mjs`,
        browser,
        `${root}/.factory/design/${folder}/${screen}.html`,
        String(width),
        state,
        png ? 'png' : 'nopng',
        ...(ask && ask.length > 0 ? [JSON.stringify(ask)] : []),
        ...(letters ? ['letters'] : []),
      ],
      { timeoutMs: TIMEOUT_MS },
    )

    if (ran.exitCode !== 0) {
      const last = ran.stderr.trim().split(/\r?\n/).pop()?.trim()

      if (ran.exitCode === NO_WORDS) return { failed: unsaid($, last ?? '') }

      return {
        failed: last || 'the browser script gave no reason',
        ...(ran.exitCode === NO_START && { isMachine: true }),
      }
    }
    if (ran.isStdoutTruncated) {
      return { failed: 'there is too much on the screen to read' }
    }

    return (
      captureFrom(ran.stdout) ?? {
        failed: 'what the browser script answered could not be read',
      }
    )
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error)

    if (/ENOENT|not found|cannot start/i.test(why)) {
      return {
        failed: 'Node is needed to take pictures and could not be started',
        isMachine: true,
      }
    }

    return {
      failed: /timed out/i.test(why)
        ? `it took longer than ${TIMEOUT_MS / 1000} seconds`
        : unsaid($, why),
    }
  }
}
