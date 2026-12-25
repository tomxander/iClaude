import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import type { Critique, Piece } from '../../types'
import { pictureOf } from '../fixtures/browser'
import type { Shot } from '../fixtures/browser'
import { atBuild, atDesign, designReady } from '../fixtures/lines'
import { recordApproval } from '../../hooks/line/keep'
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
      padding: [8, 8, 8, 8],
      radius: 8,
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
  } = {},
) {
  let files: Record<string, string> = {}
  const table = await atStudio(
    on,
    line,
    { ...world, files: { [at('home')]: HOME, [`${DESIGN}/flows.md`]: FLOWS, ...world.files } },
    async (shot: Shot) => {
      await browserHeld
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

async function post(
  ui: Mounted,
  table: Table,
  data: unknown,
  screen = 'home',
) {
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

describe('the canvas', () => {
  test('all screens, the first of the brief picked, and the one main button', async ($, on) => {
    const { ui, table } = await atCanvas($, on)

    expect(await isShown(ui, 'Home')).toBe(true)
    expect(await label(ui, 'screen-home')).toBe('Home, chosen')
    expect(await label(ui, 'screen-split')).toBe('Split')
    expect(await has(ui, 'approve')).toBe(true)
    expect(await read(ui)).toContain('Ready for your approval.')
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
    await ui.press({ key: 'set-state' })
    await ui.press({ key: 'state-empty' })
    await ui.press({ key: 'set-width' })
    await ui.press({ key: 'width-1440' })
    await drawn(table)

    expect(await isShown(ui, 'Split, empty')).toBe(true)
    expect(table.shots.some(each =>
      each.screen === 'split' && each.state === 'empty' && each.width === 1440,
    )).toBe(true)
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
      files: { [`${DESIGN}/flows.md`]: '## Split the bill\n1. [home] Type it\n' },
    })
    await ui.press({ key: 'approve' })
    await settled(table)

    expect(table.line()?.station).toBe('build')
  })

  test('at Build it is looked at and not changed', async ($, on) => {
    const { ui, table } = await atCanvas($, on, {}, { line: atBuild(), isApproved: true })
    await pick(ui, table, 'home', 'Split it')
    const before = fileOf(table, 'home')
    await ui.press({ key: 'hide' })
    await settled(table)

    expect(await has(ui, 'approve')).toBe(false)
    expect(fileOf(table, 'home')).toBe(before)
  })
})

describe('a part of a screen', () => {
  test('picked, it says what it is; a press on nothing lets it go', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    await pick(ui, table, 'home', 'Split it')
    expect(await read(ui)).toContain('Button, 350 × 44')
    expect(await label(ui, 'set-fill')).toBeDefined()

    await post(ui, table, { none: true })
    expect(await label(ui, 'set-fill')).toBeUndefined()
    expect(await read(ui)).toContain('The app')
  })

  test('what a page could have posted is not taken', async ($, on) => {
    const { ui, table } = await atCanvas($, on)

    for (const data of [null, 7, 'home', { screen: '../x' }, { to: 5 }, { pick: 'z' }]) {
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

    expect(fileOf(table, 'home')).toMatch(/<button[^>]*style="[^"]*var\(--color-/)
    expect(await read(ui)).toContain('Button, 350 × 44')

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
    const { ui, table } = await atCanvas($, on)
    await pick(ui, table, 'home', 'Split it')
    await enter(ui, 'ask-', 'make it calmer')
    await settled(table)
    const before = fileOf(table, 'home')
    await ui.press({ key: 'hide' })
    await settled(table)

    expect(fileOf(table, 'home')).toBe(before)
    expect(await has(ui, 'approve')).toBe(false)
    expect(await read(ui)).toContain('Claude is changing home')
  })
})

describe('the values of the app', () => {
  test('a colour is tried from its shades, on every screen', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    const tokens = `${DESIGN}/tokens.css`
    const before = String((table.files as Record<string, string>)[tokens])
    const accent = (await ui.findAll({ type: 'Button' })).find(({ key }) =>
      String(key).startsWith('set---color-accent'),
    )!
    await ui.press({ key: String(accent.key) })
    await ui.press({ key: `${String(accent.key).slice(4)}-1` })
    await settled(table)

    expect(String((table.files as Record<string, string>)[tokens])).not.toBe(before)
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
    expect(await label(ui, 'step-0')).toBe('1. Home. Type it, chosen')
    expect(await label(ui, 'step-2')).toBe('3. Split, error, not drawn yet')

    await ui.press({ key: 'next' })
    await drawn(table)
    expect(await isShown(ui, 'Split')).toBe(true)
    expect(await label(ui, 'next')).toBe('Start again')

    await ui.press({ key: 'next' })
    await drawn(table)
    await post(ui, table, { screen: 'home', to: 'split' })
    expect(await label(ui, 'step-1')).toBe('2. Split. See who owes what, chosen')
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
        [variantAt('home-b')]: `<head><meta name="description" content="One big number."><meta name="factory-pick" content="It reads at a glance.">${VARIANTS[variantAt('home-b')]}`,
      },
    })
    await ui.press({ key: 'mode-variants' })
    await drawn(table)
    expect(await isShown(ui, 'Now')).toBe(true)
    expect(await isShown(ui, 'B, recommended')).toBe(true)
    expect(await label(ui, 'pick-b')).toBe(
      'B, recommended. One big number. It reads at a glance.',
    )
    // The one there is can be kept as well, which takes the others away.
    expect(await label(ui, 'use')).toBe('Keep this one')
    expect(await has(ui, 'approve')).toBe(false)

    await post(ui, table, { pick: 'b' }, 'pick-b')
    expect(await has(ui, 'approve')).toBe(false)
    await ui.press({ key: 'use' })
    await settled(table)
    expect(fileOf(table, 'home')).toContain('Bill B')
  })
})

describe('what is seen is what counts', () => {
  test('a variant that changed since its picture is not to be used', async ($, on) => {
    const { ui, table } = await atCanvas($, on, { files: VARIANTS })
    await ui.press({ key: 'mode-variants' })
    await drawn(table)
    await post(ui, table, { pick: 'b' }, 'pick-b')
    expect(await label(ui, 'use')).toBe('Use B')
    ;(table.files as Record<string, string>)[variantAt('home-b')] =
      '<section data-state="default"><h1>Never seen</h1></section>'
    await ui.press({ key: 'set-width' })

    expect(await has(ui, 'use')).toBe(false)
  })

  test('used, it can be undone: the screen and the variants are back', async ($, on) => {
    const said: string[] = []
    on('ui.toast', (_$, e) => { said.push(JSON.stringify(e)); return { value: undefined } as never })
    const { ui, table } = await atCanvas($, on, { files: VARIANTS })
    const files = table.files as Record<string, string>
    await ui.press({ key: 'mode-variants' })
    await drawn(table)
    await post(ui, table, { pick: 'b' }, 'pick-b')
    await ui.press({ key: 'use' })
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
    expect(Object.keys(files).some(path => /variants\/home-/.test(path))).toBe(false)
  })

  test('the one there is, kept, leaves no variants', async ($, on) => {
    const { ui, table } = await atCanvas($, on, { files: VARIANTS })
    await ui.press({ key: 'mode-variants' })
    await drawn(table)
    await ui.press({ key: 'use' })
    await settled(table)

    expect(fileOf(table, 'home')).toBe(HOME)
    expect(Object.keys(table.files).some(path => /variants\/home-/.test(path))).toBe(false)
  })

  test('a changed page is not taken again for a pane that is gone', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    ;(table.files as Record<string, string>)[at('home')] = `${HOME} `
    await ui.press({ key: 'set-width' })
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
    const { ui, table } = await atCanvas($, on, {}, { line: atBuild(), isApproved: true })
    await pick(ui, table, 'home', 'Split it')
    await ui.press({ key: 'set-fill' })

    expect(said.at(-1)).toContain('The design is approved')
    expect((await ui.findAll({ type: 'Button' })).some(({ key }) => /^fill-/.test(String(key)))).toBe(false)
    expect((await ui.findAll({ type: 'Input' })).some(({ key }) => /^ask-/.test(String(key)))).toBe(false)
  })

  test('and the design can be opened again from there', async ($, on) => {
    const { ui, table } = await atCanvas($, on, {}, { line: atBuild(), isApproved: true })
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
    await ui.press({ key: 'set-reach' })
    await ui.press({ key: 'reach-one' })
    expect(await label(ui, 'set-reach')).toContain('Only this')
    await pick(ui, table, 'home', 'Add')
    expect(await label(ui, 'set-reach')).toContain('All')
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
    await ui.press({ key: 'rail-layers' })
    await ui.press({ key: 'mode-preview' })
    await drawn(table)
    await ui.press({ key: 'next' })
    await drawn(table)
    const its = (await ui.findAll({ type: 'Button' })).find(({ key }) => /^layer-/.test(String(key)))!
    await ui.press({ key: String(its.key) })
    await drawn(table)

    expect(await isShown(ui, 'Split')).toBe(true)
    expect(await label(ui, 'mode-design')).toContain(', chosen')
  })

  test('what was set by hand can be as it was, much later too', async ($, on) => {
    const { ui, table } = await atCanvas($, on)
    await pick(ui, table, 'home', 'Split it')
    await ui.press({ key: 'set-weight' })
    await ui.press({ key: 'weight-700' })
    await settled(table)
    await drawn(table)
    expect(fileOf(table, 'home')).toContain('font-weight')
    await ui.press({ key: 'weight-as-it-was' })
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
    findings: [{ screen: 'split', area: 'spacing', text: 'The rows are uneven.' }],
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
    expect(text).toContain('The rows are uneven.')

    await ui.press({ key: 'fix-all' })
    await settled(table)
    expect(table.prompts.at(-1)).toContain('The rows are uneven.')
    expect(table.prompts.at(-1)).toContain('home: "Split it" is cut off.')
  })

  test('a finding leads to its screen', async ($, on) => {
    const { ui, table } = await atCanvas($, on, {
      store: { 'critique:/work': critique },
    })
    await ui.press({ key: 'mode-check' })
    const all = await ui.findAll({ type: 'Button' })
    const its = all.find(({ props }) => props.label === 'Show Split')!
    await ui.press({ key: String(its.key) })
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

type Node = { type?: string; props?: Record<string, unknown>; children?: unknown[] }

/** The bar as it is laid out, whatever is chosen, dimmed or said in it. */
function shapeOf(node: unknown): unknown {
  if (typeof node !== 'object' || node === null) return typeof node
  const { type, props = {}, children = [] } = node as Node
  const { key, width, height, gap, flexDirection, justifyContent } = props

  const [first] = children as Node[]
  // The main button has a place of one width, whatever it says.
  const isPlace = first?.type === 'Svg' && Number(first.props?.width) > 100

  return [
    type, key, width, height, gap, flexDirection, justifyContent,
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
    const { ui, table } = await atCanvas($, on, { files: VARIANTS }, { columns })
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

  test('opened again, the design is the person\'s, and can be approved as it is', async ($, on) => {
    on('ui.toast', () => ({ value: undefined }) as never)
    const { ui, table } = await atCanvas(
      $,
      on,
      FIT,
      { line: atBuild(), isApproved: true },
    )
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
      expect(await label(ui, 'hide')).toBe(isHidden ? 'Show' : 'Hide')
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
    await ui.press({ key: 'rail-layers' })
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
    await ui.press({ key: 'use' })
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
    browserHeld = new Promise(done => { letGo = done })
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
    for (let tries = 0; tries < 10 && asked().length === 0; tries++) await wait()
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
    const { ui, table } = await atCanvas($, on, {}, { faults: ['"Split it" is cut off.'] })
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
    files: { [at('home')]: HOME.replace('<button>', '<button>Add</button><button>') },
  })
  await pick(ui, table, 'home', 'Split it')
  await ui.press({ key: 'set-weight' })
  let letGo = () => {}
  browserHeld = new Promise(done => { letGo = done })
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
  expect(text).toContain('Button, 350 × 44')
  expect(text).toContain('Split it')
})
