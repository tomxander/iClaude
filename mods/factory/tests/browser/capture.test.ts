import { describe, expect, test } from 'claude-code/testing'

import { capture, findBrowser } from '../../hooks/browser/capture'
import { mockupPrints } from '../../hooks/browser/mockups'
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

  test('a browser under another of its names is found too', async () => {
    const env = { PATH: '/usr/bin', HOME: '/home/me' }

    for (const path of [
      '/usr/bin/google-chrome-stable',
      '/usr/bin/microsoft-edge',
      '/usr/bin/microsoft-edge-stable',
      '/usr/bin/brave-browser',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
      '/home/me/Applications/Chromium.app/Contents/MacOS/Chromium',
    ]) {
      expect(await findBrowser(engineWithBrowser({ [path]: 'x' }, { env })), path).toBe(path)
    }
    // Chrome before the others, where there are several.
    expect(
      await findBrowser(
        engineWithBrowser(
          { '/usr/bin/brave-browser': 'x', '/usr/bin/google-chrome-stable': 'x', '/usr/bin/microsoft-edge': 'x' },
          { env },
        ),
      ),
    ).toBe('/usr/bin/google-chrome-stable')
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

describe('findBrowser: what Playwright downloaded', () => {
  const chromes = [
    ['/home/me/.cache/ms-playwright', 'chrome-linux64/chrome'],
    [
      '/home/me/Library/Caches/ms-playwright',
      'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
    ],
    ['C:\\Users\\me\\AppData\\Local/ms-playwright', 'chrome-win64/chrome.exe'],
    ['/caches/pw', 'chrome-linux/chrome'],
  ] as const

  for (const [cache, inside] of chromes) {
    test(`in ${cache}, the newest first`, async () => {
      const env: Record<string, string> = {
        PATH,
        HOME: '/home/me',
        LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local',
        PLAYWRIGHT_BROWSERS_PATH: '/caches/pw',
      }
      const files = Object.fromEntries(
        ['chromium-998', 'chromium-1200', 'chromium-1090', 'firefox-2000'].map(
          build => [`${cache}/${build}/${inside}`, 'x'],
        ),
      )
      expect(await findBrowser(engineWithBrowser(files, { env }))).toBe(
        `${cache}/chromium-1200/${inside}`,
      )
      delete files[`${cache}/chromium-1200/${inside}`]
      expect(await findBrowser(engineWithBrowser(files, { env }))).toBe(
        `${cache}/chromium-1090/${inside}`,
      )
    })
  }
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

  test('values are asked about in the same run, and the answers come with the picture', async () => {
    const ask = [
      { value: '8px * 2', properties: ['padding', 'gap'] },
      { value: '8px', properties: ['padding', 'gap'] },
    ]
    const page = pictureOf()

    for (const isTaken of [[true, true], [false, true]]) {
      const { $, runs } = withChrome(() => JSON.stringify({ ...page, isTaken }))

      expect(await capture($, { ...asked, ask })).toEqual({ ...page, taken: isTaken })
      expect(runs).toHaveLength(1)
      expect(runs[0]!.shot.argv.slice(6)).toEqual(['nopng', JSON.stringify(ask)])
    }

    // A script from before it took a list answers the first alone.
    const older = withChrome(() => JSON.stringify({ ...page, isTaken: false }))

    expect(await capture(older.$, { ...asked, ask })).toEqual({ ...page, taken: [false] })

    // With nothing to ask, nothing is passed.
    const none = withChrome(() => JSON.stringify(page))

    expect(await capture(none.$, { ...asked, ask: [] })).toEqual(page)
    expect(none.runs[0]!.shot.argv.slice(6)).toEqual(['nopng'])

    const { $ } = withChrome(() => JSON.stringify(page))

    // An older script, or no answer: the picture is one all the same.
    expect(await capture($, { ...asked, ask })).toEqual(page)
    expect(
      await failure(() => JSON.stringify({ ...page, isTaken: 'no' }), { ask }),
    ).toMatch(/could not be read/)
  })

  test('letters are asked for last, and come only where they are letters', async () => {
    const page = pictureOf()
    const letters = { 'Charter|400||': { em: 1000, of: { a: [500, 'm0 0l10-5.5z'], ' ': [250, ''], AV: [-80, ''] } } }
    const ask = [{ value: '8px', properties: ['gap'] }]
    const { $, runs } = withChrome(() => JSON.stringify({ ...page, letters }))

    expect(await capture($, { ...asked, letters: true })).toEqual({ ...page, letters })
    expect(runs[0]!.shot.argv.slice(6)).toEqual(['nopng', 'letters'])
    await capture($, { ...asked, ask, letters: true })
    expect(runs[1]!.shot.argv.slice(6)).toEqual(['nopng', JSON.stringify(ask), 'letters'])

    // Without them the picture is one all the same.
    for (const wrong of [
      'x',
      { a: { em: 0, of: {} } },
      { a: { em: 1000, of: { a: [1] } } },
      { a: { em: 1000, of: { a: ['1', 'm0 0z'] } } },
      { a: { em: 1000, of: { a: [1, 'm0 0A1 1z'] } } },
      { a: { em: 1000, of: { a: [1, 'm0 0"/><script>'] } } },
      { a: { em: 1000, of: { a: [1, `m${'1 '.repeat(20_000)}`] } } },
      { a: { em: 1000, of: { a: [1, `m${'9'.repeat(400)} 0l1 1z`] } } },
    ]) {
      const { $ } = withChrome(() => JSON.stringify({ ...page, letters: wrong }))
      expect(await capture($, { ...asked, letters: true }), JSON.stringify(wrong).slice(0, 60)).toEqual(page)
    }
  })

  test('a variant is drawn from its own folder', async () => {
    const { $, runs } = withChrome(() => JSON.stringify(pictureOf()))

    await capture($, { ...asked, screen: 'home-a', folder: 'variants' })
    expect(runs[0]!.shot.argv[3]).toBe('/work/.factory/design/variants/home-a.html')
  })

  test('the print of a mockup is its own and that of what it may load', async () => {
    const files: Record<string, string> = {
      '/work/.factory/design/tokens.css': 'a',
      '/work/.factory/design/system.md': 'a',
      '/work/.factory/design/screens/home.html': 'a',
      '/work/.factory/design/screens/split.html': 'a',
      '/work/.factory/design/variants/home-a.html': 'b',
    }
    const $ = engineWithBrowser(files)
    const now = async () => [
      ...(await mockupPrints($, '/work', ['home', 'split'])).values(),
      ...(await mockupPrints($, '/work', ['home-a'], 'variants')).values(),
    ]
    const isKept = (a: string[], b: string[]) => a.map((each, i) => each === b[i])
    const first = await now()

    expect(new Set(first).size).toBe(3)
    files['/work/.factory/design/system.md'] = 'b'
    files['/work/.factory/design/screens/split.html'] = 'b'
    expect(isKept(first, await now())).toEqual([true, false, true])
    files['/work/.factory/design/tokens.css'] = 'b'
    expect(isKept(first, await now())).toEqual([false, false, false])
  })

  test('a fault of the machine is told from one of the page', async () => {
    const answer = async (ran: Ran) => capture(withChrome(() => ran).$, asked)

    expect(await answer({ exitCode: 1, stderr: 'odd' })).toEqual({ failed: 'odd' })
    expect(await answer({ exitCode: 2, stderr: 'no start' })).toEqual({
      failed: 'no start',
      isMachine: true,
    })
    expect(await answer(new Error('spawn node ENOENT'))).toMatchObject({ isMachine: true })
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
      /longer than 40 seconds/,
    )
  })

  test('an error’s own text goes to the log and to nobody else', async () => {
    for (const ran of [
      new Error('state.set: denied: it was made while ui.render is dispatched'),
      { exitCode: 3, stderr: 'TypeError: x is not a function' },
    ]) {
      expect(await failure(() => ran)).toBe(
        'something went wrong as it was taken',
      )
    }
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

  test('what scrollers keep out of view is looked over as the rest is', async () => {
    const page = pictureOf([{ s: 'In view' }])
    const views = [pictureOf([{ s: 'Far down' }]).paint]
    const { $ } = withChrome(() => JSON.stringify({ ...page, views }))

    expect(await capture($, asked)).toEqual({ ...page, views })
    for (const wrong of ['x', [1], [[{ k: 'text' }]]]) {
      const stdout = JSON.stringify({ ...page, views: wrong })
      expect(await failure(() => stdout), stdout).toMatch(/could not be read/)
    }
  })

  test('a name that is no screen name is never made a path', async () => {
    for (const screen of ['../home', 'My Screen', '', 'a/b']) {
      expect(await failure(() => 'x', { screen }), screen).toMatch(/lowercase/)
    }
  })
})
