import { describe, expect, test } from 'claude-code/testing'

import { capture, findBrowser } from '../../hooks/browser/capture'
import { CHROME, engineWithBrowser, pictureOf } from '../fixtures/browser'
import type { Ran, Shot } from '../fixtures/browser'

const PATH = '/usr/local/bin:/usr/bin'

const asked = {
  root: '/work',
  screen: 'home',
  width: 390,
  state: 'default',
  png: false,
} as const

/** A `$` with Chrome installed, and every run of the script. */
function withChrome(run: (shot: Shot) => Ran) {
  const runs: { shot: Shot; timeoutMs?: number }[] = []
  const $ = engineWithBrowser(
    { [CHROME]: 'x' },
    {
      env: { PATH },
      run: (shot, timeoutMs) => {
        runs.push({ shot, timeoutMs })
        return run(shot)
      },
    },
  )

  return { $, runs }
}

const failure = async (run: (shot: Shot) => Ran, more = {}) => {
  const answer = await capture(withChrome(run).$, { ...asked, ...more })

  return 'failed' in answer ? answer.failed : undefined
}

describe('findBrowser', () => {
  test('no browser gives undefined', async () => {
    expect(await findBrowser(engineWithBrowser({}, { env: { PATH } }))).toBe(
      undefined,
    )
    expect(await findBrowser(engineWithBrowser({}))).toBe(undefined)
  })

  test('CHROME_PATH comes first, then the path by name, then the usual places', async () => {
    const edge =
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
    const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    const files: Record<string, string> = {
      '/my/chrome': 'x',
      '/usr/local/bin/chromium': 'x',
      [CHROME]: 'x',
      [mac]: 'x',
      [edge]: 'x',
      '/opt/pw-browsers/chromium': 'x',
    }
    const env: Record<string, string> = { PATH, CHROME_PATH: '/my/chrome' }

    for (const path of [
      '/my/chrome',
      CHROME,
      '/usr/local/bin/chromium',
      mac,
      edge,
      '/opt/pw-browsers/chromium',
    ]) {
      expect(await findBrowser(engineWithBrowser(files, { env }))).toBe(path)
      delete files[path]
    }
    // CHROME_PATH still names one that is gone.
    expect(await findBrowser(engineWithBrowser(files, { env }))).toBe(undefined)
  })

  test('the answer is kept while it is there', async () => {
    const files: Record<string, string> = { [CHROME]: 'x' }
    const env: Record<string, string> = { PATH }
    const $ = engineWithBrowser(files, { env })

    expect(await findBrowser($)).toBe(CHROME)
    env.PATH = ''
    expect(await findBrowser($)).toBe(CHROME)
    delete files[CHROME]
    expect(await findBrowser($)).toBe(undefined)
  })
})

describe('capture', () => {
  test('runs the script on the mockup and gives what it read', async () => {
    const picture = { ...pictureOf([{ s: 'Hello' }]), png: 'AAAA' }
    const { $, runs } = withChrome(() => `${JSON.stringify(picture)}\n`)

    expect(await capture($, { ...asked, png: true })).toEqual(picture)
    expect(runs[0]!.shot.argv).toEqual([
      'node',
      '/plugin/scripts/capture.mjs',
      CHROME,
      '/work/.factory/design/screens/home.html',
      '390',
      'default',
      'png',
    ])
    // Longer than the script allows itself, for it to clean up after itself.
    expect(runs[0]!.timeoutMs! > 25_000).toBe(true)
  })

  test('a script that exits 1 gives the last line of its stderr', async () => {
    expect(
      await failure(() => ({
        exitCode: 1,
        stderr: 'noise\nhome.html has no state "empty"\n\n',
      })),
    ).toBe('home.html has no state "empty"')
    expect(await failure(() => ({ exitCode: 1 }))).toMatch(/gave no reason/)
  })

  test('no browser, no Node and no time are each said', async () => {
    const none = await capture(engineWithBrowser({}), asked)

    expect('failed' in none && none.failed).toMatch(
      /no Chrome, Chromium or Edge/i,
    )
    expect(await failure(() => new Error('spawn node ENOENT'))).toMatch(/Node/)
    expect(await failure(() => new Error('timed out after 40000 ms'))).toMatch(
      /timed out/,
    )
  })

  test('what is not a picture is a failure', async () => {
    for (const stdout of [
      '',
      'null',
      '{"w":1}',
      '{"w":390,"h":1,"bg":"x","paint":[{"k":"no"}]}',
      'half {',
    ]) {
      expect(await failure(() => stdout), stdout).toMatch(/could not be read/)
    }
    expect(
      await failure(() => ({ stdout: '{"w":', isStdoutTruncated: true })),
    ).toMatch(/too much/)
  })

  test('a name that is no screen name is never made a path', async () => {
    for (const screen of ['../home', 'My Screen', '', 'a/b']) {
      expect(await failure(() => 'x', { screen }), screen).toMatch(/lowercase/)
    }
  })
})
