import { describe, expect, test } from 'claude-code/testing'

import { atBrief, atDesign, designReady } from '../fixtures/lines'
import { CHROME, browserOn, pictureOf } from '../fixtures/browser'
import type { Ran, Shot } from '../fixtures/browser'
import { atTable, factory, station, withPrint } from '../fixtures/person'
import type { World } from '../fixtures/session'
import type { Line } from '../../types'
import type { On } from 'claude-code'

const SCREENS = '/work/.factory/design/screens'

/** At the table with Chrome installed, whose pictures `run` gives. */
async function drawn(
  on: On,
  line: Line,
  run: (shot: Shot) => Ran | Promise<Ran>,
  world: World = {},
) {
  const table = await atTable(on, line, {
    env: { PATH: '/usr/bin' },
    ...world,
    files: { [CHROME]: 'x', ...world.files },
  })

  return { ...table, ...browserOn(on, run) }
}

const picture = (texts?: { s: string; color?: string }[]) =>
  JSON.stringify(pictureOf(texts))

const GREY = 'rgb(170, 170, 170)'

const ready = { action: 'ready' }

describe('the drawn check: ready', () => {
  test('every screen and state is looked at, at both widths, a few at a time', async ($, on) => {
    const { shots, at, line } = await drawn(on, atDesign(), () => picture())

    expect(await station($, ready)).toMatch(/Design is ready/)
    expect(line()).toMatchObject(designReady())
    expect(
      shots
        .map(({ screen, state, width }) => `${screen} ${state} ${width}`)
        .sort(),
    ).toEqual([
      'history default 1440',
      'history default 390',
      'home default 1440',
      'home default 390',
      'split default 1440',
      'split default 390',
      'split empty 1440',
      'split empty 390',
    ])
    expect(shots.every(({ png }) => !png)).toBe(true)
    expect(at.most > 1 && at.most <= 4).toBe(true)
  })

  test('all faults come together, with screen, state and width', async ($, on) => {
    const { line } = await drawn(on, atDesign(), ({ screen, state, width }) =>
      picture([
        ...(screen === 'home' ? [{ s: 'Both', color: GREY }] : []),
        ...(state === 'empty' && width === 390
          ? [{ s: 'Phone', color: GREY }]
          : []),
        { s: 'Fine' },
      ]),
    )

    const text = await station($, ready)
    expect(text).toContain(
      '1. screens/home.html, state "default", at 390 and 1440 px: the text "Both" has contrast 2.32:1 and needs 4.5:1.\n2. screens/split.html, state "empty", at 390 px: the text "Phone" has contrast 2.32:1 and needs 4.5:1.',
    )
    expect(text).not.toContain('3. ')
    expect(line()).toEqual(atDesign())
  })

  test('files out of order are mended first', async ($, on) => {
    const { shots } = await drawn(on, atDesign(), () => picture(), {
      files: { '/work/.factory/design/system.md': '' },
    })

    expect(await station($, ready)).toMatch(/system\.md/)
    expect(shots).toEqual([])
  })

  test('with no browser the design goes through, and the text says why', async ($, on) => {
    const { line } = await atTable(on, atDesign())

    const text = await station($, ready)
    expect(text).toMatch(/Design is ready/)
    expect(text).toMatch(
      /contrast.*could not be checked.*no Chrome, Chromium or Edge/is,
    )
    expect(text).not.toMatch(/download|install/i)
    expect(line()).toMatchObject(designReady())
  })

  test('pictures that fail hold nothing back, and what was seen still counts', async ($, on) => {
    let isGrey = true
    const { line } = await drawn(on, atDesign(), ({ screen }) =>
      screen === 'split'
        ? { exitCode: 1, stderr: 'the page took too long' }
        : picture(isGrey ? [{ s: 'Pale', color: GREY }] : []),
    )

    const held = await station($, ready)
    expect(held).toMatch(
      /not ready.*1\. screens\/history\.html.*2\. screens\/home\.html/s,
    )
    expect(held).toMatch(
      /could not be checked for screens\/split\.html: the page took too long/,
    )
    expect(line()).toEqual(atDesign())

    isGrey = false
    // Another design: what was seen of the first is not asked again.
    expect(await station($, ready)).toMatch(/not ready/)
  })

  test('when picture after picture fails, the rest are not waited for', async ($, on) => {
    const { shots } = await drawn(on, atDesign(), () => new Error('no node'))

    expect(await station($, ready)).toMatch(
      /Design is ready.*could not be checked/s,
    )
    expect(shots.length < 8).toBe(true)
  })
})

describe('the drawn check: what is out of place', () => {
  const CUT = { is: 'cut', at: 9, text: '"Start cooking" is cut off.' }
  const TWO = { is: 'overlap', text: '"Total" and "Tip" overlap.' }
  const withFaults = (faults: object[]) => JSON.stringify({ ...pictureOf(), faults })

  test('each fault keeps the design back once, with where it shows', async ($, on) => {
    const { shots, line } = await drawn(on, atDesign(), ({ screen, state, width }) =>
      withFaults([
        ...(screen === 'home' && width === 390 ? [CUT, CUT] : []),
        // Of a screen with an empty state as well.
        ...(screen === 'split' ? [CUT] : []),
        ...(state === 'empty' ? [TWO] : []),
      ]),
    )

    const text = await station($, ready)
    expect(text).toMatch(/not ready/)
    expect(text).toContain(
      '1. home (phone): "Start cooking" is cut off.\n2. split (phone and laptop): "Start cooking" is cut off.\n3. split (phone and laptop, empty): "Total" and "Tip" overlap.',
    )
    expect(text).not.toContain('4. ')
    expect(line()).toEqual(atDesign())
    // Those the contrast is measured on, and none more.
    expect(shots).toHaveLength(8)

    // Kept with it: the same design is not looked at again, and is no better.
    expect(await station($, ready)).toContain('1. home (phone): "Start cooking"')
    expect(shots).toHaveLength(8)
  })

  test('they stand beside pale words and pictures that failed', async ($, on) => {
    await drawn(on, designReady(), ({ screen }) =>
      screen === 'home'
        ? JSON.stringify({ ...pictureOf([{ s: 'Pale', color: GREY }]), faults: [CUT] })
        : { exitCode: 1, stderr: 'down' },
    )

    expect(await factory($, 'approve')).toMatch(
      /can’t be approved yet.*1\. The text “Pale” on home is too faint.*2\. home \(phone and laptop\): "Start cooking" is cut off\.\n.*could not be checked for .*: down\./s,
    )
  })
})

describe('the drawn check: what is not known', () => {
  const PHOTO = {
    ...pictureOf([{ s: 'On a photo' }]),
  }
  PHOTO.paint.unshift({ k: 'box', x: 0, y: 0, w: 390, h: 400, r: 0, border: [], isImage: true })

  test('texts that could not be measured are named, kept too', async ($, on) => {
    const { clock } = await drawn(on, atDesign(), ({ screen }) =>
      screen === 'home' ? JSON.stringify(PHOTO) : picture(),
    )
    const told =
      'The contrast of 1 text could not be measured, so look at it yourself: "On a photo" on home.'

    expect(await station($, ready)).toMatch(/Design is ready/)
    await clock.advance(5000)
    expect(await factory($, 'approve')).toContain(told)
  })

  test('the person is told of a few, and Claude of all by screen', async ($, on) => {
    const texts = (of: string, count: number) =>
      Array.from({ length: count }, (_, i) => ({ s: `${of} ${i + 1}` }))
    const { clock } = await drawn(on, atDesign(), ({ screen }) => {
      const seen = pictureOf(
        screen === 'home' ? texts('Home', 2) : screen === 'split' ? texts('Split', 9) : [],
      )
      seen.paint.unshift({ ...PHOTO.paint[0]! })

      return JSON.stringify(seen)
    })
    const short =
      'The contrast of 11 texts could not be measured, so look at them yourself: "Home 1" and "Home 2" on home, "Split 1" on split, and 8 more.'

    const told = await station($, ready)
    expect(told).toContain(`${short} Tell the person that too.`)
    expect(told).toContain(
      'All of them, for you to look at: "Home 1", "Home 2" on home; "Split 1", "Split 2", "Split 3", "Split 4", "Split 5", "Split 6", "Split 7", "Split 8", "Split 9" on split.',
    )
    await clock.advance(5000)
    const approved = await factory($, 'approve')
    expect(approved).toContain(short)
    expect(approved).not.toContain('Split 2')
  })

  test('a list without end is cut, and says by how much', async ($, on) => {
    await drawn(on, atDesign(), ({ screen }) => {
      const seen = pictureOf(
        Array.from({ length: screen === 'home' ? 130 : 0 }, (_, i) => ({ s: `Row ${i + 1}` })),
      )
      seen.h = 5000
      seen.paint.unshift({ ...PHOTO.paint[0]!, h: 5000 } as (typeof PHOTO.paint)[0])

      return JSON.stringify(seen)
    })

    const told = await station($, ready)
    expect(told).toContain('contrast of 130 texts')
    expect(told).toContain('"Row 100" on home; and 30 more.')
    expect(told).not.toContain('"Row 101"')
  })

  test('what could not be measured is told beside the faults', async ($, on) => {
    await drawn(on, atDesign(), ({ screen }) => {
      const seen = pictureOf([{ s: 'Pale', color: GREY }])
      if (screen === 'home') {
        seen.paint.push(
          { ...PHOTO.paint[0]!, y: 500 },
          { ...pictureOf([{ s: 'On it' }]).paint[0]!, y: 600 },
        )
      }

      return JSON.stringify(seen)
    })

    expect(await station($, ready)).toMatch(/not ready.*contrast of 1 text could.*All of them.*"On it" on home/s)
  })

  test('a screen that fails by itself takes no other with it', async ($, on) => {
    const { shots } = await drawn(on, atDesign(), ({ screen }) =>
      screen === 'split'
        ? { exitCode: 1, stderr: 'the page took too long' }
        : picture([{ s: 'Pale', color: GREY }]),
    )

    const text = await station($, ready)
    expect(text).toMatch(/history\.html.*Pale.*home\.html.*Pale/s)
    expect(text).toContain(
      'could not be checked for screens/split.html: the page took too long.',
    )
    expect(shots.filter(({ screen }) => screen !== 'split')).toHaveLength(4)
  })

  test('a state that fails is told with its width', async ($, on) => {
    await drawn(on, atDesign(), ({ state, width }) =>
      state === 'empty' && width === 390
        ? { exitCode: 1, stderr: 'odd' }
        : picture(),
    )

    expect(await station($, ready)).toContain(
      'could not be checked for screens/split.html (state "empty" at 390 px): odd.',
    )
  })

  test('when the machine is at fault the rest is not tried, and said so', async ($, on) => {
    let isFirst = true
    const { shots } = await drawn(on, atDesign(), () => {
      const ran = isFirst
        ? { exitCode: 2, stderr: 'the browser did not start' }
        : picture()
      isFirst = false

      return ran
    })

    const text = await station($, ready)
    expect(text).toMatch(/could not be checked for [^:]*: the browser did not start\./)
    expect(text).toMatch(/Not tried after that: screens\//)
    expect(shots.length < 8).toBe(true)
  })
})

describe('the drawn check: what was seen is kept', () => {
  test('approving an unchanged design takes no picture', async ($, on) => {
    const { shots, line, clock } = await drawn(on, atDesign(), () => picture())

    await station($, ready)
    const taken = shots.length
    await clock.advance(5000)
    expect(await factory($, 'approve')).toMatch(/Design is approved/)
    expect(shots).toHaveLength(taken)
    expect(line()?.station).toBe('build')
  })

  test('a changed mockup is looked at again, alone', async ($, on) => {
    const { shots, files, clock } = await drawn(on, atDesign(), () => picture())

    await station($, ready)
    shots.length = 0
    files[`${SCREENS}/split.html`] += '<!-- moved -->'
    await clock.advance(5000)
    // Changed since it was handed over: checked as it is now, and not approved yet.
    expect(await factory($, 'approve')).toMatch(/checked again and is version 2 now/)
    expect(shots).toHaveLength(4)
    expect(shots.every(({ screen }) => screen === 'split')).toBe(true)
    await clock.advance(5000)
    expect(await factory($, 'approve')).toMatch(/Design is approved/)
    expect(shots).toHaveLength(4)
  })

  test('new tokens, or another file a mockup may load, mean looking at all', async ($, on) => {
    const { shots, files } = await drawn(on, atDesign(), () =>
      picture([{ s: 'x', color: GREY }]),
    )

    for (const file of ['tokens.css', 'art/leaf.svg']) {
      await station($, ready)
      shots.length = 0
      await station($, ready)
      expect(shots, file).toEqual([])
      files[`/work/.factory/design/${file}`] =
        `${files[`/work/.factory/design/${file}`] ?? ''}\n`
      await station($, ready)
      expect(shots, file).toHaveLength(8)
      shots.length = 0
    }
  })

  test('a failure is not kept: approving looks again', async ($, on) => {
    let isDown = true
    const { shots, clock, line } = await drawn(on, atDesign(), () =>
      isDown
        ? { exitCode: 1, stderr: 'down' }
        : picture([{ s: 'Pale', color: GREY }]),
    )

    expect(await station($, ready)).toMatch(/could not be checked.*down/s)
    isDown = false
    shots.length = 0
    await clock.advance(5000)
    expect(await factory($, 'approve')).toMatch(/can’t be approved yet.*Pale/s)
    expect(shots).toHaveLength(8)
    expect(line()).toMatchObject(designReady())
  })
})

describe('the drawn check: approve', () => {
  test('without a browser the person is told, and the design is approved', async ($, on) => {
    const { line } = await atTable(on, designReady())

    expect(await factory($, 'approve')).toMatch(
      /Design is approved.*contrast.*could not be checked/is,
    )
    expect(line()?.station).toBe('build')
  })

  test('a fault and a failed picture are told together', async ($, on) => {
    await drawn(on, designReady(), ({ screen }) =>
      screen === 'home'
        ? picture([{ s: 'Pale', color: GREY }])
        : { exitCode: 1, stderr: 'down' },
    )

    expect(await factory($, 'approve')).toMatch(
      /can’t be approved yet.*1\. The text “Pale” on home is too faint: 2\.32:1, where 4\.5:1 is needed\.\nThe contrast of text could not be checked for .*: down\./s,
    )
  })

  test('the brief has nothing to look at', async ($, on) => {
    const { shots } = await drawn(on, atBrief(), () => picture())

    expect(await station($, ready)).not.toMatch(/contrast/)
    expect(shots).toEqual([])
  })

  test('a design from another machine is looked at before it goes straight on', async ($, on) => {
    const claimed = await withPrint(designReady())
    const { shots } = await drawn(
      on,
      claimed,
      () => picture([{ s: 'Pale', color: GREY }]),
      {
        store: { 'approvals:/work': {} },
      },
    )

    expect(await factory($, 'approve')).not.toMatch(/only needs your approval/)
    expect(shots.length > 0).toBe(true)
  })
})
