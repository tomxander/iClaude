import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import type { Critique, Piece } from '../../types'
import { pictureOf } from '../fixtures/browser'
import type { Shot } from '../fixtures/browser'
import { atBuild, atDesign, designReady } from '../fixtures/lines'
import { recordApproval } from '../../hooks/line/keep'
import { inSight } from '../../hooks/canvas/studio'
import { engineOver } from '../fixtures/files'
import { has, read } from '../fixtures/pane'
import type { Mounted } from '../fixtures/pane'
import { studio } from '../fixtures/person'
import { aWhile } from '../fixtures/still'
import {
  DESIGN,
  VARIANTS,
  at,
  atStudio,
  drawn,
  enter,
  mounted,
  settled,
  variantAt,
} from '../fixtures/studio'
import type { Table, World } from '../fixtures/studio'

const TAG = /<(h1|a|button)(?=[\s>])[^>]*>([^<]*)/g

const KINDS = { h1: 'Heading', a: 'Link', button: 'Button' } as const

const SPACES: Record<string, number> = { 1: 4, 2: 8, 3: 16, 4: 32 }

/** The space inside that a look by hand gives, else 8 on each side. */
function paddingIn(tag: string): [number, number, number, number] {
  const px = (text: string) =>
    /^var\(--space-(\d)\)$/.test(text)
      ? SPACES[text.at(-2)!]!
      : parseFloat(text)
  const four: [number, number, number, number] = [8, 8, 8, 8]

  for (const [, side, value] of tag.matchAll(
    /padding-(top|right|bottom|left): ([^;"]+)/g,
  )) {
    four[['top', 'right', 'bottom', 'left'].indexOf(side!)] = px(value!.trim())
  }

  return four
}

/** What a browser would find in these small pages: one part under the other. */
function piecesIn(html: string): Piece[] {
  return [...html.matchAll(TAG)].map((found, place) => {
    const [whole, tag = '', words = ''] = found
    const to = /href="([a-z-]+)\.html"/.exec(whole)?.[1]

    return {
      at: found.index,
      tag,
      kind: KINDS[tag as keyof typeof KINDS],
      name: words,
      in: -1,
      x: 20,
      y: 40 + place * 60,
      w: 350,
      h: 44,
      words,
      ...(to !== undefined && { to }),
      ...(/display: none/.test(whole) && { isHidden: true }),
      fill: 'rgb(194, 65, 12)',
      ink: 'rgb(255, 255, 255)',
      size: 16,
      weight: 400,
      align: 'left',
      padding: paddingIn(whole),
      radius: Number(/border-radius: (\d+)px/.exec(whole)?.[1] ?? 8),
    }
  })
}

const HOME = `<link rel="stylesheet" href="../tokens.css"><section data-state="default"><h1>The bill</h1><button>Split it</button><a href="split.html">Go on</a></section>`

const FLOWS =
  '## Split the bill\n1. [home] Type it\n2. [split] See who owes what\n3. [split:error] It fails\n'

/** The same with nothing missing, for its check to go all the way. */
const FIT: World = {
  files: { [`${DESIGN}/flows.md`]: FLOWS.replace(/3\. .*\n/, '') },
}

/** Until this is done no picture is taken, so that a check goes on. */
let browserHeld: Promise<void> | undefined

/** The studio of the desktop app, over pages whose parts can be pressed. */
async function atCanvas(
  $: Engine,
  on: Parameters<typeof atStudio>[0],
  world: World = {},
  {
    line = designReady(),
    columns = 160,
    faults = [] as string[],
    isApproved = false,
    failing = '', // the screen there is no picture of
  } = {},
) {
  let files: Record<string, string> = {}
  const table = await atStudio(
    on,
    line,
    {
      ...world,
      files: {
        [at('home')]: HOME,
        [`${DESIGN}/flows.md`]: FLOWS,
        ...world.files,
      },
    },
    async (shot: Shot) => {
      await browserHeld
      if (shot.screen === failing) return ''

      const folder = /\/(screens|variants)\//.exec(shot.argv.join(' '))![1]
      const html = files[`${DESIGN}/${folder}/${shot.screen}.html`] ?? ''

      return JSON.stringify({
        ...pictureOf([{ s: `${shot.screen} ${shot.state}` }], shot.width),
        pieces: piecesIn(html),
        faults: faults.map(text => ({ is: 'cut', text })),
      })
    },
  )
  files = table.files as Record<string, string>
  if (isApproved) {
    const approved = new Map(table.kept)
    await recordApproval(engineOver(table.files, approved), '/work', 'design')
    for (const [key, value] of approved) table.kept.set(key, value)
  }
  const ui = await mounted($, 'desktop', { bodyColumns: columns, bodyRows: 50 })
  await drawn(table)

  return { table, ui }
}

const alts = async (ui: Mounted) =>
  (await ui.findAll({ type: 'Svg' as never })).map(({ props }) =>
    String(props.alt),
  )

const isShown = async (ui: Mounted, name: string) =>
  (await alts(ui)).includes(`${name}, on the canvas`)

/** Presses a part of the screen on the canvas, as the pointer posts it. */
async function pick(ui: Mounted, table: Table, screen: string, part: string) {
  const html = String((table.files as Record<string, string>)[at(screen)])
  const { at: place } = piecesIn(html).find(({ name }) => name === part)!

  await post(ui, table, { screen, at: place }, screen)
}

async function post(ui: Mounted, table: Table, data: unknown, screen = 'home') {
  await (
    ui as unknown as {
      post: (data: unknown, target: { in: string }) => Promise<unknown>
    }
  ).post(data, { in: `canvas-${screen}` })
  await drawn(table)
}

const label = async (ui: Mounted, key: string) => {
  const found = await ui.find({ type: 'Button', key })

  return found && String(found.props.label)
}

/** Waits for a press to have come through, however busy the machine is. */
async function until(table: Table, isSo: () => boolean) {
  for (let tries = 0; tries < 40 && !isSo(); tries++) await drawn(table)
  await drawn(table)
}

const fileOf = (table: Table, name: string) =>
  String((table.files as Record<string, string>)[at(name)])

/** What is said in passing, in the order it is. */
function toasts(on: Parameters<typeof atStudio>[0]): string[] {
  const said: string[] = []
  on('ui.toast', (_$, e) => {
    said.push(String((e as { text: string }).text))

    return { value: undefined } as never
  })

  return said
}

describe('the canvas', () => {
  test('all screens, the first of the brief picked, and the one main button', async ($, on) => {
    const { ui, table } = await atCanvas($, on)

    expect(await isShown(ui, 'Home')).toBe(true)
    expect(await label(ui, 'screen-home')).toBe('Home, chosen')
    expect(await label(ui, 'screen-split')).toBe('Split')
    expect(await has(ui, 'approve')).toBe(true)
    // Of the canvas none is taken with a PNG, which nothing there draws.
    expect(table.shots.every(({ png }) => !png)).toBe(true)
    expect(new Set(table.shots.map(({ screen }) => screen))).toEqual(
      new Set(['home', 'split', 'history']),
    )
    expect(table.runs.most).toBeLessThan(3)
  })

  test('another screen, from the list and from the canvas', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    await ui.press({ key: 'screen-split' })
    await drawn(table)
    expect(await label(ui, 'screen-split')).toBe('Split, chosen')

    await post(ui, table, { screen: 'history' }, 'history')
    expect(await label(ui, 'screen-history')).toBe('History, chosen')
  })

  test('the phone or the laptop, and what the screen shows', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    await ui.press({ key: 'screen-split' })
    await ui.press({ key: 'state-empty' })
    await ui.press({ key: 'width-1440' })
    await drawn(table)

    expect(await isShown(ui, 'Split, empty')).toBe(true)
    expect(
      table.shots.some(
        each =>
          each.screen === 'split' &&
          each.state === 'empty' &&
          each.width === 1440,
      ),
    ).toBe(true)
  })

  test('with no browser it says so, and the design can still be approved', async ($, on) => {
    const table = await atStudio(on)
    delete table.files['/usr/bin/google-chrome']
    const ui = await mounted($, 'desktop', { bodyColumns: 160, bodyRows: 50 })
    await drawn(table)

    expect(await read(ui)).toContain('there is none here')
    expect(await has(ui, 'browser')).toBe(true)
    expect(await has(ui, 'approve')).toBe(true)
  })

  test('approving is recorded as anywhere else', async ($, on) => {
    const { ui, table } = await atCanvas($, on, {
      files: {
        [`${DESIGN}/flows.md`]: '## Split the bill\n1. [home] Type it\n',
      },
    })
    await ui.press({ key: 'approve' })
    await settled(table)

    expect(table.line()?.station).toBe('build')
  })

  test('at Build it is looked at and not changed', async ($, on) => {
    const { ui, table } = await atCanvas(
      $,
      on,
      {},
      { line: atBuild(), isApproved: true },
    )
    await pick(ui, table, 'home', 'Split it')
    const before = fileOf(table, 'home')
    await ui.press({ key: 'hide' })
    await settled(table)

    expect(await has(ui, 'approve')).toBe(false)
    expect(fileOf(table, 'home')).toBe(before)
  })
})

/** The fields there are, each by its key with what is in it. */
const texts = async (ui: Mounted) =>
  (await ui.findAll({ type: 'Input' })).map(
    ({ key, props }) =>
      [String(key), String((props as { value?: string }).value ?? '')] as const,
  )

describe('a part of a screen', () => {
  test('picked, it says what it is; a press on nothing lets it go', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    await pick(ui, table, 'home', 'Split it')
    expect(await read(ui)).toContain('Button on Home')
    expect(await label(ui, 'set-fill')).toBeDefined()

    await post(ui, table, { none: true })
    expect(await label(ui, 'set-fill')).toBeUndefined()
    expect(await read(ui)).toContain('The app')
  })

  test('what a page could have posted is not taken', async ($, on) => {
    const { ui, table } = await atCanvas($, on)

    for (const data of [
      null,
      7,
      'home',
      { screen: '../x' },
      { to: 5 },
      { pick: 'z' },
    ]) {
      await post(ui, table, data)
      expect(await label(ui, 'screen-home')).toBe('Home, chosen')
    }
  })

  test('its colour goes into the mockup as a token, and undo takes it out', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    const before = fileOf(table, 'home')
    await pick(ui, table, 'home', 'Split it')
    await ui.press({ key: 'set-fill' })
    const all = await ui.findAll({ type: 'Button' })
    const colour = all.find(
      ({ key, props }) =>
        String(key).startsWith('fill-') && !/chosen/.test(String(props.label)),
    )!
    await ui.press({ key: String(colour.key) })
    await settled(table)
    await drawn(table)

    expect(fileOf(table, 'home')).toMatch(
      /<button[^>]*style="[^"]*var\(--color-/,
    )
    expect(await read(ui)).toContain('Button on Home')

    await ui.press({ key: 'take-back' })
    await until(table, () => fileOf(table, 'home') === before)
    expect(fileOf(table, 'home')).toBe(before)

    await ui.press({ key: 'put-back' })
    await until(table, () => fileOf(table, 'home') !== before)
    expect(fileOf(table, 'home')).toContain('var(--color-')
  })

  test('its words are changed where they stand', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    await pick(ui, table, 'home', 'Split it')
    await enter(ui, 'words-', 'Share it <now>')
    await settled(table)

    expect(fileOf(table, 'home')).toContain('>Share it &lt;now')
  })

  test('without words it is as it was, and says what to do', async ($, on) => {
    const said: string[] = []
    on('ui.toast', (_$, e) => {
      said.push(String((e as { text: string }).text))

      return { value: undefined } as never
    })
    const { ui, table } = await atCanvas($, on)
    await pick(ui, table, 'home', 'Split it')
    const [key] = (await texts(ui)).find(([each]) => each.startsWith('words-'))!
    await enter(ui, 'words-', '  ')
    await settled(table)

    expect(said).toEqual(['Type some words, or hide the part.'])
    expect(fileOf(table, 'home')).toBe(HOME)
    // Drawn by another key, for its own words to be there again.
    expect((await texts(ui)).some(([each]) => each === key)).toBe(false)
  })

  test('hidden from the canvas, it is gone from the screen and not the file', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    await pick(ui, table, 'home', 'Split it')
    await ui.press({ key: 'hide' })
    await until(table, () => fileOf(table, 'home') !== HOME)

    expect(fileOf(table, 'home')).toContain('Split it')
    expect(fileOf(table, 'home')).not.toBe(HOME)
  })

  test('Claude is asked about the part itself', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    await pick(ui, table, 'home', 'Split it')
    await enter(ui, 'ask-', 'make it calmer')
    await settled(table)

    expect(table.prompts.at(-1)).toContain('the button "Split it"')
    expect(table.prompts.at(-1)).toContain('make it calmer')
  })

  test('while Claude is at work nothing is changed under it', async ($, on) => {
    const said = toasts(on)
    const { ui, table } = await atCanvas($, on)
    await pick(ui, table, 'home', 'Split it')
    await enter(ui, 'ask-', 'make it calmer')
    await settled(table)
    const before = fileOf(table, 'home')
    await ui.press({ key: 'hide' })
    await settled(table)

    expect(fileOf(table, 'home')).toBe(before)
    expect(await read(ui)).toContain('Claude is changing home')

    const heard = said.length
    await ui.press({ key: 'approve' })
    await settled(table)
    expect(said.length).toBe(heard + 1)
    expect(table.line()?.station).toBe('design')
  })
})

describe('a value of a part', () => {
  const styleOf = (table: Table) =>
    /<button style="([^"]*)">Split it/.exec(fileOf(table, 'home'))?.[1] ?? ''

  const shownIn = async (ui: Mounted, id: string) =>
    (await texts(ui)).find(([key]) => key.startsWith(`value-${id}-`))?.[1]

  const chosen = async (ui: Mounted, id: string) =>
    (await ui.findAll({ type: 'Button' }))
      .filter(
        ({ key, props }) =>
          String(key).startsWith(`${id}-`) &&
          /, chosen$/.test(String(props.label)),
      )
      .map(({ key }) => String(key))

  /** The screen with a look by hand, which its picture would tell. */
  async function picked($: Engine, on: Parameters<typeof atStudio>[0]) {
    const its = await atCanvas($, on)
    await pick(its.ui, its.table, 'home', 'Split it')

    return its
  }

  test('each has the number that is so now', async ($, on) => {
    const { ui } = await picked($, on)

    expect(await shownIn(ui, 'size')).toBe('16')
    expect(await shownIn(ui, 'weight')).toBe('400')
    expect(await shownIn(ui, 'padding-across')).toBe('8')
    expect(await shownIn(ui, 'padding-down')).toBe('8')
    expect(await shownIn(ui, 'radius')).toBe('8')
    expect(await chosen(ui, 'weight')).toEqual(['weight-400'])
  })

  test('typed, a plain number is px, and no ready value looks chosen', async ($, on) => {
    const { ui, table } = await picked($, on)
    await enter(ui, 'value-radius', '13')
    await settled(table)

    expect(styleOf(table)).toContain('border-radius: 13px')
    expect(await shownIn(ui, 'radius')).toBe('13')
    expect(await chosen(ui, 'radius')).toEqual([])
  })

  test('typed with its unit, and as a share for a corner', async ($, on) => {
    const { ui, table } = await picked($, on)
    await enter(ui, 'value-size', '1.3rem')
    await settled(table)
    expect(styleOf(table)).toContain('font-size: 1.3rem')
    await enter(ui, 'value-radius', '50%')
    await settled(table)
    expect(styleOf(table)).toContain('border-radius: 50%')
  })

  test('as round as it gets is said and typed as Full', async ($, on) => {
    const { ui, table } = await picked($, on)
    await enter(ui, 'value-radius', 'full')
    await settled(table)
    expect(styleOf(table)).toContain('border-radius: 999px')
  })

  test('one that can not be is refused, and the field has what is so', async ($, on) => {
    const said: string[] = []
    on('ui.toast', (_$, e) => {
      said.push(String((e as { text: string }).text))

      return { value: undefined } as never
    })
    const { ui, table } = await picked($, on)
    const before = fileOf(table, 'home')
    const key = (await texts(ui)).find(([each]) =>
      each.startsWith('value-padding-across'),
    )![0]
    await enter(ui, 'value-padding-across', 'wide')
    await settled(table)

    expect(said).toHaveLength(1)
    expect(fileOf(table, 'home')).toBe(before)
    expect(await shownIn(ui, 'padding-across')).toBe('8')
    // Drawn by another key, for the typed text not to stay.
    expect((await texts(ui)).map(([each]) => each)).not.toContain(key)
  })

  test('plus and minus go by one, and one pair of sides alone', async ($, on) => {
    const { ui, table } = await picked($, on)
    await ui.press({ key: 'plus-padding-across' })
    await ui.press({ key: 'plus-padding-across' })
    await ui.press({ key: 'plus-padding-across' })
    await settled(table)

    expect(await shownIn(ui, 'padding-across')).toBe('11')
    expect(await shownIn(ui, 'padding-down')).toBe('8')
    expect(styleOf(table)).toContain('11px')
    await ui.press({ key: 'minus-padding-across' })
    await settled(table)
    expect(await shownIn(ui, 'padding-across')).toBe('10')
  })

  test('presses of plus in a row are one step of undo', async ($, on) => {
    const { ui, table } = await picked($, on)
    await Promise.all([1, 2, 3].map(() => ui.press({ key: 'plus-radius' })))
    await settled(table)
    expect(styleOf(table)).toContain('border-radius: 11px')
    await ui.press({ key: 'take-back' })
    await until(table, () => fileOf(table, 'home') === HOME)

    expect(fileOf(table, 'home')).toBe(HOME)
  })

  test('the weight goes by a hundred', async ($, on) => {
    const { ui, table } = await picked($, on)
    await ui.press({ key: 'plus-weight' })
    await settled(table)

    expect(await shownIn(ui, 'weight')).toBe('500')
    expect(await chosen(ui, 'weight')).toEqual(['weight-500'])
  })

  test('one corner and one side alone, once they are opened', async ($, on) => {
    const { ui, table } = await picked($, on)
    await ui.press({ key: 'set-sides' })
    const ids = (await texts(ui)).map(([key]) => key)
    for (const id of [
      'padding-top',
      'padding-right',
      'padding-bottom',
      'padding-left',
      'radius-',
    ]) {
      expect(ids.some(key => key.startsWith(`value-${id}`))).toBe(true)
    }
    expect(ids.filter(key => key.startsWith('value-radius-'))).toHaveLength(4)

    await enter(ui, 'value-padding-top', '20')
    await settled(table)
    expect(await shownIn(ui, 'padding-top')).toBe('20')
    expect(await shownIn(ui, 'padding-bottom')).toBe('8')

    await ui.press({ key: 'open-back' })
    // Its two sides differ, so there is no number for both.
    expect(await shownIn(ui, 'padding-down')).toBe('')
    expect(await chosen(ui, 'padding-down')).toEqual([])
  })

  test('a ready value goes in as the token it is', async ($, on) => {
    const { ui, table } = await picked($, on)
    const its = (await ui.findAll({ type: 'Button' })).find(
      ({ key, props }) =>
        /^padding-down---/.test(String(key)) &&
        !/chosen/.test(String(props.label)),
    )!
    await ui.press({ key: String(its.key) })
    await settled(table)

    expect(styleOf(table)).toContain(
      `var(${String(its.key).slice('padding-down-'.length)})`,
    )
    expect(await chosen(ui, 'padding-down')).toEqual([String(its.key)])
  })

  test('Put back has nothing to do before a change, and takes all of them', async ($, on) => {
    const { ui, table } = await picked($, on)
    await ui.press({ key: 'as-it-was' })
    await settled(table)
    expect(fileOf(table, 'home')).toBe(HOME)

    await enter(ui, 'value-radius', '13')
    await settled(table)
    await ui.press({ key: 'plus-size' })
    await settled(table)
    await drawn(table)
    await ui.press({ key: 'as-it-was' })
    await settled(table)
    expect(styleOf(table)).toBe('')
  })

  test('a colour is typed where all of them are', async ($, on) => {
    const { ui, table } = await picked($, on)
    await ui.press({ key: 'set-ink' })
    await enter(ui, 'value-ink', 'teal')
    await settled(table)

    expect(styleOf(table)).toMatch(/color: (teal|#008080)/i)
  })
})

/** An app with sizes and corners too, one of them worked out. */
const SIZED: World = {
  files: {
    [`${DESIGN}/tokens.css`]: `:root {
  --font-body: serif;
  --color-bg: #fff; --color-ink: #111; --color-accent: #a00;
  --text-body: 1rem; --text-large: clamp(1rem, 5vw, 2rem);
  --space-1: 4px; --space-2: 8px;
  --space-3: clamp(1px, 0.5vw, 8px);
  --space-4: clamp(
    1rem,
    5vw,
    2rem
  );
  --radius-card: 8px;
}
`,
  },
}

describe('the values of the app', () => {
  const tokensOf = (table: Table) =>
    String((table.files as Record<string, string>)[`${DESIGN}/tokens.css`])

  for (const part of ['type', 'space', 'shape'] as const) {
    test(`each of a kind has its number: ${part}`, async ($, on) => {
      const { ui, table } = await atCanvas($, on, SIZED)
      const before = tokensOf(table)
      await ui.press({ key: `part-${part}` })
      const its = (await ui.findAll({ type: 'Button' })).find(({ key }) =>
        String(key).startsWith('plus---'),
      )!
      await ui.press({ key: String(its.key) })
      await settled(table)
      expect(tokensOf(table)).not.toBe(before)

      await ui.press({ key: 'take-back' })
      await settled(table)
      expect(tokensOf(table)).toBe(before)

      const name = String(its.key).slice('plus-'.length)
      await enter(ui, `value-${name}-`, '19')
      await settled(table)
      expect(tokensOf(table)).toMatch(new RegExp(`${name}: (19px|1\\.1875rem)`))
    })
  }

  test('one that grows with the window is a number too, and never code', async ($, on) => {
    const { ui, table } = await atCanvas($, on, SIZED)
    const before = tokensOf(table)
    await ui.press({ key: 'part-type' })
    const field = (await ui.findAll({ type: 'Input' })).find(({ key }) =>
      String(key).startsWith('value---text-large-'),
    )!

    expect(field.props.value).toBe('19.5')
    expect(await read(ui)).toContain('Grows from 16 to 32')
    expect(await read(ui)).not.toMatch(/clamp\(|calc\(|var\(/)

    await ui.press({ key: 'plus---text-large' })
    await settled(table)
    expect(tokensOf(table)).toContain(
      '--text-large: clamp(1.05128rem, 5.25641vw, 2.10256rem)',
    )

    await ui.press({ key: 'take-back' })
    await settled(table)
    expect(tokensOf(table)).toBe(before)

    await enter(ui, 'value---text-large-', '39')
    await settled(table)
    expect(tokensOf(table)).toContain(
      '--text-large: clamp(2rem, 10vw, 4rem)',
    )
  })

  test('presses in a row go down to nothing and up again, and none is refused', async ($, on) => {
    const said = toasts(on)
    const { ui, table } = await atCanvas($, on, SIZED)
    const before = tokensOf(table)
    await ui.press({ key: 'part-space' })
    for (let times = 0; times < 3; times++) {
      await ui.press({ key: 'minus---space-3' })
    }
    await settled(table)
    expect(tokensOf(table)).toContain(
      '--space-3: calc(clamp(1px, 0.5vw, 8px) * 0);',
    )

    await table.clock.advance(2000)
    await ui.press({ key: 'plus---space-3' })
    await ui.press({ key: 'plus---space-3' })
    await settled(table)
    expect(tokensOf(table)).toMatch(/--space-3: clamp\([\d.]+px, [\d.]+vw, [\d.]+px\);/)

    await ui.press({ key: 'take-back' })
    await settled(table)
    await ui.press({ key: 'take-back' })
    await settled(table)
    expect(tokensOf(table)).toBe(before)
    expect(said).toEqual([])
  })

  test('one in several lines has steps, and undo brings back its lines', async ($, on) => {
    const said = toasts(on)
    const { ui, table } = await atCanvas($, on, SIZED)
    const before = tokensOf(table)
    await ui.press({ key: 'part-space' })
    await ui.press({ key: 'plus---space-4' })
    await settled(table)
    expect(tokensOf(table)).toContain(
      '--space-4: clamp(1.05128rem, 5.25641vw, 2.10256rem);',
    )

    await ui.press({ key: 'take-back' })
    await settled(table)
    expect(tokensOf(table)).toBe(before)
    expect(said).toEqual([])
  })

  test('its number sent as it stands is no change', async ($, on) => {
    const { ui, table } = await atCanvas($, on, SIZED)
    const before = tokensOf(table)
    await ui.press({ key: 'part-type' })
    await enter(ui, 'value---text-large-', '19.5')
    await settled(table)

    expect(tokensOf(table)).toBe(before)
  })

  test('and it can be typed as it is written', async ($, on) => {
    const { ui, table } = await atCanvas($, on, SIZED)
    await ui.press({ key: 'part-type' })
    await enter(ui, 'value---text-large-', 'clamp(2rem, 8vw, 3rem)')
    await settled(table)

    expect(tokensOf(table)).toContain('--text-large: clamp(2rem, 8vw, 3rem)')
  })

  test('a colour is tried from its shades, on every screen', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    const tokens = `${DESIGN}/tokens.css`
    const before = String((table.files as Record<string, string>)[tokens])
    const accent = (await ui.findAll({ type: 'Button' })).find(({ key }) =>
      String(key).startsWith('set---color-accent'),
    )!
    await ui.press({ key: String(accent.key) })
    await ui.press({ key: 'hue-3' })
    await settled(table)

    expect(String((table.files as Record<string, string>)[tokens])).not.toBe(
      before,
    )
    await ui.press({ key: 'take-back' })
    await settled(table)
    expect(String((table.files as Record<string, string>)[tokens])).toBe(before)
  })
})

describe('the preview', () => {
  test('walks a job, by its steps, by Next and by the links of the app', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    await ui.press({ key: 'mode-preview' })
    await drawn(table)
    expect(await isShown(ui, 'Home')).toBe(true)
    expect(await label(ui, 'step-0')).toBe('Home, chosen')
    expect(await label(ui, 'step-2')).toBe('Split, error, not drawn yet')

    await ui.press({ key: 'next' })
    await drawn(table)
    expect(await isShown(ui, 'Split')).toBe(true)
    expect(await label(ui, 'next')).toBe('Start again')

    await ui.press({ key: 'next' })
    await drawn(table)
    await post(ui, table, { screen: 'home', to: 'split' })
    expect(await label(ui, 'step-1')).toBe('Split, chosen')
  })
})

describe('the canvas as a whole', () => {
  test('all screens at once, each opened by a press', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    await ui.press({ key: 'see-all' })
    await drawn(table)
    expect(await isShown(ui, 'Split, empty')).toBe(true)
    expect(await label(ui, 'see-all')).toBe('Back to one screen')

    await post(ui, table, { screen: 'split', state: 'empty' }, 'all-3')
    expect(await label(ui, 'screen-split')).toBe('Split, chosen')
    expect(await label(ui, 'state-empty')).toBe('Empty, chosen')
    expect(await label(ui, 'see-all')).toBe('See all screens')
  })

  test('with all at once no arrow stands there without its words', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    await ui.press({ key: 'see-all' })
    await drawn(table)
    const withArrow: string[] = []
    const walk = (node: unknown) => {
      if (Array.isArray(node)) return node.forEach(walk)
      if (typeof node !== 'object' || node === null) return

      const { children = [] } = node as Node

      if (children.some(each => (each as Node)?.props?.alt === 'leads on')) {
        withArrow.push(JSON.stringify(children))
      }
      walk(children)
    }
    walk(await ui.drawn())

    expect(withArrow.length).toBeGreaterThan(0)
    for (const line of withArrow) expect(line).toContain('"Text"')
  })

  test('what the next screen is come to by is what its link is called', async ($, on) => {
    const { ui } = await atCanvas($, on)
    const [first] = (await read(ui))
      .split('Ask')
      .map(text => text.split('Fit')[1]!)

    expect(first!.trim().split('\n').slice(0, 3)).toEqual([
      'Home',
      'Go on',
      'Split',
    ])
  })

  test('every screen that is cut can be gone on in, and is then the one', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    expect(await has(ui, 'look-on')).toBe(false)

    await post(ui, table, { cell: 9 })
    await ui.press({ key: 'zoom-in' })
    await ui.press({ key: 'zoom-in' })
    await drawn(table)
    expect(await isShown(ui, 'Split')).toBe(true)
    expect(await has(ui, 'look-on')).toBe(true)

    await ui.press({ key: 'look-on-split' })
    await drawn(table)
    expect(await label(ui, 'screen-split')).toBe('Split, chosen')
    expect(await has(ui, 'look-back')).toBe(true)
  })

  test('one screen without a picture says so in its own place', async ($, on) => {
    const { ui } = await atCanvas($, on, {}, { failing: 'split' })
    const text = await read(ui)
    expect(text).toContain('There is no picture of Split')
    expect(text).not.toContain('There is no picture of Home')
    expect(await has(ui, 'try-again-split')).toBe(true)
    const spots = (await ui.findAll({ type: 'Client' as never })).map(
      ({ key }) => key,
    )
    expect(spots).toContain('canvas-home')
  })

  test('without a job to walk there are the screens to look at', async ($, on) => {
    const { ui } = await atCanvas($, on, {
      files: { [`${DESIGN}/flows.md`]: '' },
    })
    await ui.press({ key: 'mode-preview' })
    const text = await read(ui)
    expect(text).toContain('Screens')
    expect(text).not.toContain('Jobs')
    expect(await label(ui, 'screen-home')).toBe('Home, chosen')
  })

  test('with less room there are fewer screens, and one is gone to the next', async ($, on) => {
    const { ui, table } = await atCanvas($, on, {}, { columns: 72 })
    expect(await isShown(ui, 'Split')).toBe(false)
    expect(await label(ui, 'see-all')).toBe('See all screens')

    await ui.press({ key: 'screen-next' })
    await drawn(table)
    expect(await isShown(ui, 'Split')).toBe(true)
    expect(await isShown(ui, 'Home')).toBe(false)
  })

  test('with many states and more to draw, a small window leaves out the arrows alone', async ($, on) => {
    const { ui, table } = await atCanvas($, on, { files: VARIANTS }, { columns: 72 })
    await ui.press({ key: 'mode-variants' })
    await drawn(table)
    expect(await has(ui, 'variants')).toBe(true)
    expect(await has(ui, 'see-all')).toBe(true)
    const spots = await ui.findAll({ type: 'Client' as never })
    const shown = String(spots[0]!.key).slice('canvas-'.length)

    await post(ui, table, { cell: 5 }, shown)
    expect(await has(ui, 'screen-next')).toBe(false)
    expect(await has(ui, 'see-all')).toBe(true)
    await post(ui, table, { cell: 9 }, shown)
    expect(await has(ui, 'screen-next')).toBe(true)
  })

  test('the one before is there as long as two have room', () => {
    const stops = Array(6).fill({}) as Parameters<typeof inSight>[0]['stops']
    const shown = [4, 3, 2, 1].map(count => inSight({ stops, here: 2 }, count))

    expect(shown).toEqual([[1, 2, 3, 4], [1, 2, 3], [1, 2], [2]])
    expect(inSight({ stops, here: 0 }, 2)).toEqual([0, 1])
    expect(inSight({ stops, here: 5 }, 3)).toEqual([3, 4, 5])
  })

  test('with less room one goes on to the rest of them, and begins there anew', async ($, on) => {
    const { ui, table } = await atCanvas($, on, {}, { columns: 32 })
    await ui.press({ key: 'see-all' })
    await drawn(table)
    const names = async () =>
      (await ui.findAll({ type: 'Client' as never })).map(({ key }) =>
        String(key),
      )
    const first = await names()
    expect(await label(ui, 'see-all')).toBe('Back to one screen')
    expect(await has(ui, 'look-back')).toBe(false)

    await ui.press({ key: 'look-on' })
    await drawn(table)
    const second = await names()
    expect(first).toContain('canvas-all-0')
    expect(second).not.toContain('canvas-all-0')
    expect(second.some(key => key.startsWith('canvas-all-'))).toBe(true)

    await ui.press({ key: 'see-all' })
    await ui.press({ key: 'see-all' })
    await drawn(table)
    expect(await names()).toEqual(first)
  })

  test('the size has its place in every view, and says why it is given', async ($, on) => {
    const said = toasts(on)
    const { ui, table } = await atCanvas($, on, { files: VARIANTS })
    const before = (await ui.findAll({ type: 'Button' })).map(({ key }) => key)
    const placeOf = (keys: unknown[]) =>
      ['zoom-out', 'zoom-fit', 'zoom-in'].map(
        key => keys.indexOf(key) - keys.indexOf('width-1440'),
      )
    expect(placeOf(before)).toEqual([1, 2, 3])

    for (const key of ['see-all', 'mode-variants']) {
      await ui.press({ key })
      await drawn(table)
      const keys = (await ui.findAll({ type: 'Button' })).map(each => each.key)
      expect(placeOf(keys)).toEqual([1, 2, 3])
      await ui.press({ key: 'zoom-in' })
      await settled(table)
      expect(said.at(-1)).toContain('as large as there is room for')
    }
  })
})

describe('the variants', () => {
  test('none yet: Claude is asked for three', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    await ui.press({ key: 'mode-variants' })
    await ui.press({ key: 'variants' })
    await settled(table)

    expect(table.prompts.at(-1)).toContain('Make 3 variants of the home screen')
  })

  test('side by side, with the one Claude would take, and used by a press', async ($, on) => {
    const { ui, table } = await atCanvas($, on, {
      files: {
        ...VARIANTS,
        [variantAt('home-b')]:
          `<head><meta name="description" content="One big number."><meta name="factory-pick" content="It reads at a glance.">${VARIANTS[variantAt('home-b')]}`,
      },
    })
    await ui.press({ key: 'mode-variants' })
    await drawn(table)
    expect(await isShown(ui, 'Now')).toBe(true)
    expect(await isShown(ui, 'B  One big number')).toBe(true)
    expect(await read(ui)).toContain('It reads at a glance.')
    // The one there is can be kept as well, which takes the others away.
    expect(await label(ui, 'use-original')).toBe('Keep this one')

    await post(ui, table, { pick: 'b' }, 'pick-b')
    await ui.press({ key: 'use-b' })
    await settled(table)
    expect(fileOf(table, 'home')).toContain('Bill B')
  })
})

describe('approving', () => {
  const looksOf = async (ui: Mounted) => {
    const { props } = (await ui.find({ type: 'Button', key: 'approve' }))!

    return { label: props.label, variant: props.variant }
  }

  test('looks as everywhere beside variants, and a press says why it waits', async ($, on) => {
    const said = toasts(on)
    const { ui, table } = await atCanvas($, on, { files: VARIANTS })
    const before = await looksOf(ui)
    await ui.press({ key: 'mode-variants' })
    await drawn(table)

    expect(await looksOf(ui)).toEqual(before)
    await ui.press({ key: 'approve' })
    await settled(table)
    expect(said.at(-1)).toContain('Choose a variant of Home,')
    expect(table.line()?.station).toBe('design')
  })
})

describe('the size on the canvas', () => {
  const sizeOf = async (ui: Mounted) => {
    const [, size] = /(Fit|\d+%)/.exec(await read(ui)) ?? []

    return size === 'Fit' ? size : parseInt(size!)
  }
  const measure = async (ui: Mounted, table: Table, cell: number) => {
    await (
      ui as unknown as {
        post: (data: unknown, target: { in: string }) => Promise<unknown>
      }
    ).post({ cell }, { in: 'ruler' })
    await drawn(table)
  }

  test('no number is said for it before it is known', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    expect(await sizeOf(ui)).toBe('Fit')

    await measure(ui, table, 9)
    // Three phones, with 16 between them and at both sides.
    const wide = (160 * 9 - 176 - 301 - 16 * 4) / 3
    expect(await sizeOf(ui)).toBe(
      Math.round(Math.min(wide / 390, 632 / 844) * 100),
    )
  })

  for (const cell of [7, 8, 9]) {
    test(`each step goes its way from there, a column of ${cell} px`, async ($, on) => {
      const { ui, table } = await atCanvas($, on)
      await measure(ui, table, cell)
      const fitted = await sizeOf(ui)
      await ui.press({ key: 'zoom-in' })
      expect(await sizeOf(ui)).toBeGreaterThan(Number(fitted))

      await ui.press({ key: 'zoom-fit' })
      expect(await sizeOf(ui)).toBe(fitted!)
      await ui.press({ key: 'zoom-out' })
      expect(await sizeOf(ui)).toBeLessThan(Number(fitted))
    })
  }

  test('not known, a plus is over the most it can be and a minus under the least', async ($, on) => {
    const { ui } = await atCanvas($, on)
    await ui.press({ key: 'zoom-in' })
    expect(await sizeOf(ui)).toBeGreaterThan(77)
    await ui.press({ key: 'zoom-fit' })
    await ui.press({ key: 'zoom-out' })
    // As wide as three have room for with a column of 7.
    expect(await sizeOf(ui)).toBeLessThan(50)
  })
})

describe('what is seen is what counts', () => {
  test('a variant that changed since its picture is not to be used', async ($, on) => {
    const { ui, table } = await atCanvas($, on, { files: VARIANTS })
    await ui.press({ key: 'mode-variants' })
    await drawn(table)
    await post(ui, table, { pick: 'b' }, 'pick-b')
    expect(await label(ui, 'use-b')).toBe('Use B')
    ;(table.files as Record<string, string>)[variantAt('home-b')] =
      '<section data-state="default"><h1>Never seen</h1></section>'
    await ui.press({ key: 'width-1440' })
    await ui.press({ key: 'use-b' })
    await settled(table)

    expect(fileOf(table, 'home')).toBe(HOME)
    expect(
      Object.keys(table.files).filter(path => /variants\/home-/.test(path)),
    ).toHaveLength(3)
  })

  test('used, it can be undone: the screen and the variants are back', async ($, on) => {
    const said: string[] = []
    on('ui.toast', (_$, e) => {
      said.push(JSON.stringify(e))
      return { value: undefined } as never
    })
    const { ui, table } = await atCanvas($, on, { files: VARIANTS })
    const files = table.files as Record<string, string>
    await ui.press({ key: 'mode-variants' })
    await drawn(table)
    await post(ui, table, { pick: 'b' }, 'pick-b')
    await ui.press({ key: 'use-b' })
    await until(table, () => files[variantAt('home-b')] === undefined)
    expect(fileOf(table, 'home')).toContain('Bill B')

    await ui.press({ key: 'take-back' })
    await until(table, () => files[variantAt('home-b')] !== undefined)
    expect(said).toEqual([])
    expect(fileOf(table, 'home')).toBe(HOME)
    for (const [path, text] of Object.entries(VARIANTS)) {
      expect(files[path]).toBe(text)
    }

    await ui.press({ key: 'put-back' })
    await until(table, () => files[variantAt('home-b')] === undefined)
    expect(fileOf(table, 'home')).toContain('Bill B')
    expect(Object.keys(files).some(path => /variants\/home-/.test(path))).toBe(
      false,
    )
  })

  test('the one there is, kept, leaves no variants', async ($, on) => {
    const { ui, table } = await atCanvas($, on, { files: VARIANTS })
    await ui.press({ key: 'mode-variants' })
    await drawn(table)
    await ui.press({ key: 'use-original' })
    await settled(table)

    expect(fileOf(table, 'home')).toBe(HOME)
    expect(
      Object.keys(table.files).some(path => /variants\/home-/.test(path)),
    ).toBe(false)
  })

  test('a changed page is not taken again for a pane that is gone', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    ;(table.files as Record<string, string>)[at('home')] = `${HOME} `
    await ui.press({ key: 'width-1440' })
    await ui.unmount()
    ;(table.files as Record<string, string>)[at('home')] = `${HOME}  `
    await drawn(table)
    const runs = table.shots.length
    await drawn(table)
    await drawn(table)

    expect(table.shots.length).toBe(runs)
  })
})

describe('what can not be done now says why', () => {
  const toasts = (on: Parameters<typeof atStudio>[0]) => {
    const said: string[] = []
    on('ui.toast', (_$, e) => {
      said.push(String((e as { text: string }).text))

      return { value: undefined } as never
    })

    return said
  }

  test('a setting at Build', async ($, on) => {
    const said = toasts(on)
    const { ui, table } = await atCanvas(
      $,
      on,
      {},
      { line: atBuild(), isApproved: true },
    )
    await pick(ui, table, 'home', 'Split it')
    await ui.press({ key: 'set-fill' })

    expect(said.at(-1)).toContain('The design is approved')
    expect(await has(ui, 'open-back')).toBe(false)
    const before = fileOf(table, 'home')
    await ui.press({ key: 'plus-radius' })
    await enter(ui, 'value-size', '20')
    expect(said.at(-1)).toContain('The design is approved')
    expect(fileOf(table, 'home')).toBe(before)
    expect(
      (await ui.findAll({ type: 'Input' })).some(({ key }) =>
        /^ask-/.test(String(key)),
      ),
    ).toBe(false)
  })

  test('and the design can be opened again from there', async ($, on) => {
    const { ui, table } = await atCanvas(
      $,
      on,
      {},
      { line: atBuild(), isApproved: true },
    )
    await ui.press({ key: 'reopen' })
    await until(table, () => table.line()?.station === 'design')

    expect(table.line()?.station).toBe('design')
  })

  test('a link to a screen that is not there', async ($, on) => {
    const said = toasts(on)
    const { ui, table } = await atCanvas($, on)
    await ui.press({ key: 'mode-preview' })
    await drawn(table)
    await post(ui, table, { screen: 'home', to: 'settings' })

    expect(said.at(-1)).toBe('Settings is not drawn yet.')
    expect(await isShown(ui, 'Home')).toBe(true)
  })

  test('words for Claude while a change is checked are sent after it', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    await pick(ui, table, 'home', 'Split it')
    await ui.press({ key: 'hide' })
    await enter(ui, 'ask-', 'make it calmer')
    await settled(table)
    await table.clock.advance(5_000)
    await settled(table)

    expect(table.prompts.at(-1)).toContain('make it calmer')
  })
})

describe('a change is seen, and is of what it says', () => {
  test('"Only this" is for the part it was chosen for', async ($, on) => {
    const { ui, table } = await atCanvas($, on, {
      files: { [at('home')]: HOME.replace('<a ', '<button>Add</button><a ') },
    })
    await pick(ui, table, 'home', 'Split it')
    expect(await label(ui, 'reach-all')).toBe('Both alike, chosen')
    await ui.press({ key: 'reach-one' })
    expect(await label(ui, 'reach-one')).toBe('Only this one, chosen')
    await pick(ui, table, 'home', 'Add')
    expect(await label(ui, 'reach-all')).toBe('Both alike, chosen')
  })

  test('a part pressed in Check is picked to be changed', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    await ui.press({ key: 'mode-check' })
    await drawn(table)
    await pick(ui, table, 'home', 'Split it')

    expect(await label(ui, 'mode-design')).toContain(', chosen')
    expect(await label(ui, 'set-fill')).toBeDefined()
  })

  test('a layer of a walked screen is picked on that screen', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    await ui.press({ key: 'mode-preview' })
    await drawn(table)
    await ui.press({ key: 'next' })
    await drawn(table)
    await ui.press({ key: 'mode-design' })
    await drawn(table)
    const its = (await ui.findAll({ type: 'Button' })).find(({ key }) =>
      /^layer-/.test(String(key)),
    )!
    await ui.press({ key: String(its.key) })
    await drawn(table)

    expect(await isShown(ui, 'Split')).toBe(true)
    expect(await label(ui, 'mode-design')).toContain(', chosen')
  })

  test('what was set by hand can be as it was, much later too', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    await pick(ui, table, 'home', 'Split it')
    await ui.press({ key: 'weight-700' })
    await settled(table)
    await drawn(table)
    expect(fileOf(table, 'home')).toContain('font-weight')
    await ui.press({ key: 'as-it-was' })
    await settled(table)

    expect(fileOf(table, 'home')).not.toContain('font-weight')
  })
})

describe('the check', () => {
  const critique: Critique = {
    at: 1,
    systemVersion: 1,
    scores: {
      hierarchy: 4,
      spacing: 2,
      type: 4,
      colour: 4,
      consistency: 4,
      accessibility: 4,
      flow: 4,
    },
    findings: [
      {
        screen: 'split',
        area: 'spacing',
        part: 'Who owes what',
        text: 'The rows are uneven.',
      },
    ],
  }

  test('what was measured and what Claude found, fixed in one go', async ($, on) => {
    const { ui, table } = await atCanvas(
      $,
      on,
      { store: { 'critique:/work': critique } },
      { faults: ['"Split it" is cut off.'] },
    )
    await ui.press({ key: 'mode-check' })
    const text = await read(ui)
    expect(text).toContain('"Split it" is cut off.')

    await ui.press({ key: 'fix-all' })
    await settled(table)
    expect(table.prompts.at(-1)).toContain('The rows are uneven.')
    expect(table.prompts.at(-1)).toContain('home: "Split it" is cut off.')
  })

  test('of more than three only the one looked at is told in full, the others by a line', async ($, on) => {
    const area = 'consistency'
    const findings = [
      { screen: 'home', area, text: 'First words.' },
      { screen: 'split', area, text: 'Second words.' },
      { screen: 'home', area, text: 'Third words.' },
      { area, title: 'Two signs for back', text: 'Words on the whole app.' },
    ]
    const { ui, table } = await atCanvas($, on, {
      store: { 'critique:/work': { ...critique, findings } },
    })
    await ui.press({ key: 'mode-check' })
    await drawn(table)
    const isTold = async () => {
      const texts = await ui.findAll({ type: 'Text' })

      return findings.map(each => {
        const its = texts.find(({ text }) => text === each.text)!

        return its.props.wrap === undefined
      })
    }

    expect(await isTold()).toEqual([true, false, false, false])
    // One of no screen can be read too.
    const all = await ui.findAll({ type: 'Button' })
    const its = all.find(
      ({ props }) => props.label === 'Two signs for back, read it',
    )!
    await ui.press({ key: String(its.key) })
    await drawn(table)
    expect(await isTold()).toEqual([false, false, false, true])
  })

  test('those that have no room are a press away, and so is what is good', async ($, on) => {
    const findings = Array.from({ length: 9 }, (_, at) => ({
      screen: 'split',
      area: 'spacing',
      title: `Finding ${at + 1}`,
      text: 'The rows are uneven.',
    }))
    const { ui, table } = await atCanvas($, on, {
      store: { 'critique:/work': { ...critique, findings } },
    })
    await ui.press({ key: 'mode-check' })
    await drawn(table)
    const shown = async () =>
      (await ui.findAll({ type: 'Button' }))
        .map(({ key }) => String(key))
        .filter(key => key.startsWith('at-'))
    const first = await shown()
    const { length } = first
    expect(length).toBeLessThan(9)
    expect(await label(ui, 'more-troubles')).toBe(`${9 - length} more`)

    await ui.press({ key: 'more-troubles' })
    await drawn(table)
    expect((await shown())[0]).toBe(`at-${length}`)
    while ((await label(ui, 'more-troubles')) !== 'The first ones') {
      await ui.press({ key: 'more-troubles' })
      await drawn(table)
    }
    await ui.press({ key: 'more-troubles' })
    await drawn(table)
    expect(await shown()).toEqual(first)

    expect(await read(ui)).not.toContain('Every row is even')
    await ui.press({ key: 'all-good' })
    await drawn(table)
    expect(await read(ui)).toContain('Every row is even')
    await ui.press({ key: 'open-back' })
    await drawn(table)
    expect(await shown()).toEqual(first)
  })

  test('up to three are all told in full', async ($, on) => {
    const { ui, table } = await atCanvas($, on, {
      store: {
        'critique:/work': {
          ...critique,
          findings: ['One.', 'Two.', 'Three.'].map(text => ({
            screen: 'split',
            area: 'flow',
            text,
          })),
        },
      },
    })
    await ui.press({ key: 'mode-check' })
    await drawn(table)
    const text = await read(ui)

    for (const each of ['One.', 'Two.', 'Three.']) expect(text).toContain(each)
  })

  test('a finding leads to its screen', async ($, on) => {
    const { ui, table } = await atCanvas($, on, {
      store: { 'critique:/work': critique },
    })
    await ui.press({ key: 'mode-check' })
    const all = await ui.findAll({ type: 'Button' })
    const its = all.find(
      ({ props }) => props.label === 'The space is off, show Split',
    )!
    await ui.press({ key: String(its.key) })
    await drawn(table)

    expect(await label(ui, 'screen-split')).toBe('Split, chosen')
  })

  test('its numbers on the canvas are pressed as the parts are', async ($, on) => {
    const { ui, table } = await atCanvas($, on, {
      store: { 'critique:/work': critique },
    })
    await ui.press({ key: 'mode-check' })
    await drawn(table)
    const spots = (await ui.findAll({ type: 'Client' as never })).flatMap(
      ({ props }) =>
        (
          props as unknown as {
            props: { spots?: { post: { mark?: number } }[] }
          }
        ).props.spots ?? [],
    )
    const { post: its } = spots.find(
      ({ post: { mark } }) => mark !== undefined,
    )!
    await post(ui, table, its, (its as { screen?: string }).screen)

    expect(await label(ui, 'mode-check')).toBe('Check, chosen')
    expect(
      await label(ui, `screen-${(its as { screen?: string }).screen}`),
    ).toContain(', chosen')
  })

  test('what is of no one part has its number after the name of the screen', async ($, on) => {
    const { ui, table } = await atCanvas($, on, {
      store: {
        'critique:/work': {
          ...critique,
          findings: [
            { screen: 'split', area: 'spacing', text: 'It is all too low.' },
          ],
        },
      },
    })
    await ui.press({ key: 'mode-check' })
    await drawn(table)
    await ui.press({ key: 'pin-1' })
    await drawn(table)

    expect(await label(ui, 'screen-split')).toBe('Split, chosen')
  })
})

describe('the command', () => {
  for (const [word, key] of [
    ['design', 'mode-design'],
    ['preview', 'mode-preview'],
    ['variants', 'mode-variants'],
    ['check', 'mode-check'],
    ['flows', 'mode-preview'],
    ['critique', 'mode-check'],
  ] as const) {
    test(`/studio ${word} shows it`, async ($, on) => {
      const { ui } = await atCanvas($, on)
      await studio($, word)

      expect(await label(ui, key)).toContain(', chosen')
    })
  }
})

type Node = {
  type?: string
  props?: Record<string, unknown>
  children?: unknown[]
}

/** The bar as it is laid out, whatever is chosen, dimmed or said in it. */
function shapeOf(node: unknown): unknown {
  if (typeof node !== 'object' || node === null) return typeof node
  const { type, props = {}, children = [] } = node as Node
  const { key, width, height, gap, flexDirection, justifyContent } = props

  const [first] = children as Node[]
  // The main button has a place of one width, whatever it says.
  const isPlace = first?.type === 'Svg' && Number(first.props?.width) > 100

  return [
    type,
    key,
    width,
    height,
    gap,
    flexDirection,
    justifyContent,
    isPlace ? first.props?.width : children.map(shapeOf),
  ]
}

function keyed(node: unknown, key: string): Node | undefined {
  if (typeof node !== 'object' || node === null) return undefined
  const its = node as Node

  return its.props?.key === key
    ? its
    : (its.children ?? []).map(each => keyed(each, key)).find(Boolean)
}

for (const columns of [50, 72, 159]) {
  test(`at ${columns} columns nothing in the bar moves from mode to mode`, async ($, on) => {
    const { ui, table } = await atCanvas(
      $,
      on,
      { files: VARIANTS },
      { columns },
    )
    const seen = new Set<string>()

    for (const mode of ['design', 'preview', 'variants', 'check']) {
      await ui.press({ key: `mode-${mode}` })
      await drawn(table)
      const bar = JSON.stringify(shapeOf(keyed(await ui.drawn(), 'bar')))
      expect(bar).toContain('take-back')
      seen.add(bar)
    }

    expect(seen.size).toBe(1)
  })
}

for (const columns of [30, 50, 61, 62, 91, 109, 110, 200]) {
  test(`at ${columns} columns every mode is drawn`, async ($, on) => {
    const { ui } = await atCanvas($, on, {}, { columns })

    for (const mode of ['preview', 'variants', 'check', 'design']) {
      await ui.press({ key: `mode-${mode}` })
      expect(await label(ui, `mode-${mode}`)).toContain(', chosen')
      // An app cannot tell two of one key apart.
      const keys = (await ui.findAll({ type: 'Button' })).map(({ key }) => key)
      expect(new Set(keys).size).toBe(keys.length)
    }
  })
}

test('a design with no screens yet says what comes', async ($, on) => {
  const table = await atStudio(on, atDesign())
  for (const name of ['home', 'split', 'history']) delete table.files[at(name)]
  const ui = await mounted($, 'desktop', { bodyColumns: 160, bodyRows: 50 })
  await drawn(table)

  expect(await read(ui)).toContain('Claude draws the screens')
})

describe('what a second look at the studio found', () => {
  const partOf = (table: Table, screen: string, part: string) =>
    piecesIn(fileOf(table, screen)).find(({ name }) => name === part)!.at

  test("opened again, the design is the person's, and can be approved as it is", async ($, on) => {
    on('ui.toast', () => ({ value: undefined }) as never)
    const { ui, table } = await atCanvas($, on, FIT, {
      line: atBuild(),
      isApproved: true,
    })
    const asked = table.prompts.length
    await ui.press({ key: 'reopen' })
    await until(table, () => table.line()?.station === 'design')
    await table.clock.advance(5_000)
    await until(table, () => table.line()?.status.design === 'ready')

    expect(table.prompts.length).toBe(asked)
    expect(table.line()?.status.design).toBe('ready')
    expect(await has(ui, 'approve')).toBe(true)
  })

  test('hidden, shown and hidden again without a wait', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    await pick(ui, table, 'home', 'Split it')
    for (const isHidden of [true, false, true]) {
      await ui.press({ key: 'hide' })
      await settled(table)
      expect(/display: none/.test(fileOf(table, 'home'))).toBe(isHidden)
      expect(await label(ui, 'hide')).toBe(isHidden ? 'Show it' : 'Hide it')
      await drawn(table)
      expect((await read(ui)).includes('Not on the screen.')).toBe(
        isHidden,
      )
    }
  })

  test('after an undo the field holds the words of the file', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    await pick(ui, table, 'home', 'Split it')
    await enter(ui, 'words-', 'Share')
    await settled(table)
    await ui.press({ key: 'take-back' })
    await settled(table)
    expect(fileOf(table, 'home')).toBe(HOME)
    await enter(ui, 'words-', 'Divide')
    await settled(table)

    expect(fileOf(table, 'home')).toContain('>Divide</button>')
  })

  test('another part is picked from the list right after a change before it', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    await pick(ui, table, 'home', 'The bill')
    await enter(ui, 'words-', 'What we owe for it all')
    await settled(table)
    await ui.press({ key: `layer-${partOf(table, 'home', 'Split it')}` })
    await enter(ui, 'words-', 'Share')
    await settled(table)

    expect(fileOf(table, 'home')).toContain('>Share</button>')
    expect(fileOf(table, 'home')).toContain('What we owe for it all')
  })

  test('Use is undone though there are new variants, and those stay', async ($, on) => {
    const { ui, table } = await atCanvas($, on, { files: VARIANTS })
    const files = table.files as Record<string, string>
    await ui.press({ key: 'mode-variants' })
    await drawn(table)
    await post(ui, table, { pick: 'b' }, 'pick-b')
    await ui.press({ key: 'use-b' })
    await until(table, () => files[variantAt('home-b')] === undefined)
    files[variantAt('home-b')] = '<p>New</p>'
    await drawn(table)
    await ui.press({ key: 'take-back' })
    await until(table, () => fileOf(table, 'home') === HOME)

    expect(fileOf(table, 'home')).toBe(HOME)
    expect(files[variantAt('home-b')]).toBe('<p>New</p>')
  })

  test('of two things asked during a check, the last is the one that is sent', async ($, on) => {
    on('ui.toast', () => ({ value: undefined }) as never)
    const { ui, table } = await atCanvas($, on, FIT)
    await pick(ui, table, 'home', 'Split it')
    let letGo = () => {}
    browserHeld = new Promise(done => {
      letGo = done
    })
    const wait = async () => {
      for (let at = 0; at < 12; at++) {
        await table.clock.advance(100)
        await table.clock.settle()
        await aWhile(5)
      }
    }
    await ui.press({ key: 'hide' })
    for (let tries = 0; tries < 20 && !table.pressed(); tries++) await wait()
    await wait()
    const blue = enter(ui, 'ask-', 'make it blue')
    await wait()
    const green = enter(ui, 'ask-', 'make it green')
    await wait()
    const asked = () => table.prompts.filter(each => /make it/.test(each))
    expect(asked()).toHaveLength(0)

    letGo()
    browserHeld = undefined
    for (let tries = 0; tries < 10 && asked().length === 0; tries++)
      await wait()
    await wait()
    await Promise.all([blue, green])
    expect(asked()).toHaveLength(1)
    expect(asked()[0]).toContain('make it green')
  })

  test('Claude is told which variant is looked at', async ($, on) => {
    const { ui, table } = await atCanvas($, on, { files: VARIANTS })
    await ui.press({ key: 'mode-variants' })
    await drawn(table)
    await post(ui, table, { pick: 'b' }, 'pick-b')
    await enter(ui, 'ask-', 'make the title bigger')
    await settled(table)

    expect(table.prompts.at(-1)).toContain('I am looking at variant B')
  })

  test('one fault sent is not told as sent of the other screens', async ($, on) => {
    const { ui, table } = await atCanvas(
      $,
      on,
      {},
      { faults: ['"Split it" is cut off.'] },
    )
    await ui.press({ key: 'mode-check' })
    for (let tries = 0; tries < 40 && !(await has(ui, 'fix-0')); tries++) {
      await drawn(table)
    }
    await ui.press({ key: 'fix-0' })
    await settled(table)

    expect((await read(ui)).match(/\bSent\b/g)).toHaveLength(1)
  })
})

test('the picked part stays picked while a change to all alike is drawn', async ($, on) => {
  const { ui, table } = await atCanvas($, on, {
    files: {
      [at('home')]: HOME.replace('<button>', '<button>Add</button><button>'),
    },
  })
  await pick(ui, table, 'home', 'Split it')
  let letGo = () => {}
  browserHeld = new Promise(done => {
    letGo = done
  })
  const pressed = ui.press({ key: 'weight-700' })
  for (let at = 0; at < 12; at++) {
    await table.clock.advance(20)
    await table.clock.settle()
    await aWhile(5)
  }
  const text = await read(ui)
  letGo()
  browserHeld = undefined
  await pressed

  expect(fileOf(table, 'home').match(/font-weight/g)).toHaveLength(2)
  expect(text).toContain('Button on Home')
  expect(text).toContain('Split it')
})
