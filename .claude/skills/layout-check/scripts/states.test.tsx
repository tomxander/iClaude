// Presses its way to every state of the studio and prints what is drawn there.
// It runs in a copy of the mod that draw.mjs makes, not where it lies here.
import { test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

import { APP, FILES, SHOTS } from '../fixtures/app'
import { CELL, COLUMNS, ONLY } from '../fixtures/asked'
import type { Shot } from '../fixtures/browser'
import { designReady } from '../fixtures/lines'
import { studio } from '../fixtures/person'
import { atStudio, drawn, mounted } from '../fixtures/studio'

declare const console: { log: (text: string) => void }

type Ui = Awaited<ReturnType<typeof mounted>>
/** A part of a screen, as the capture of the mod tells it. */
type Part = { at: string; kind: string; name?: string; words?: string; w: number }
type Way = (ui: Ui, parts: Part[]) => Promise<unknown>

const { main, first, below, alike } = APP as {
  main: string
  first: string
  below: string
  alike?: string
}

/** A state takes about a second, and far longer on a busy machine. */
const LONGEST = 60_000

/** The mod's own tests bring these screens, which the app may not have. */
const NOT_THE_APPS = ['home', 'split', 'history']

const buttons = (ui: Ui) => ui.findAll({ type: 'Button' })
const press = (key: string) => (ui: Ui) => ui.press({ key })
const post = (ui: Ui, data: unknown, from: string) =>
  ui.post(data as never, { in: from } as never)

const isThere = async (ui: Ui, key: string) =>
  (await buttons(ui)).some(each => each.key === key)

async function pressIfThere(ui: Ui, key: string) {
  if (await isThere(ui, key)) await ui.press({ key })
}

/** Picks a part, as a press on it in the picture does. */
const pickPart = (ui: Ui, part: Part) =>
  post(ui, { screen: main, at: part.at }, `canvas-${main}`)

/** The app tells how wide a column is as soon as the studio is on show. */
const tellCell = (ui: Ui, cell = CELL ?? 9) => post(ui, { cell }, 'ruler')

/** Picks the button, then goes on from there. */
const picked =
  (key?: string): Way =>
  async (ui, parts) => {
    const its = parts.filter(each => each.kind === 'Button')

    await pickPart(
      ui,
      its.findLast(each => each.words && each.w > 150) ?? its.at(-1) ?? parts[0]!,
    )
    if (key) await ui.press({ key })
  }

const zoomed =
  (key: string, times: number): Way =>
  async ui => {
    for (let i = 0; i < times; i++) await ui.press({ key })
  }

const STATES: Record<string, Way> = {
  start: async () => {},
  laptop: press('width-1440'),
  value: async ui => {
    const its = await buttons(ui)
    const colour =
      its.find(each => /set---color-accent/.test(String(each.key))) ??
      its.find(each => /set---color/.test(String(each.key)))!

    await ui.press({ key: String(colour.key) })
  },
  picked: picked(),
  open: picked('set-fill'),
  words: picked('set-ink'),
  sides: picked('set-sides'),
  hidden: picked('hide'),
  heading: async (ui, parts) =>
    pickPart(ui, parts.find(each => each.kind === 'Heading') ?? parts[0]!),
  alike: async (ui, parts) =>
    pickPart(
      ui,
      parts.find(each => each.name === alike) ??
        parts.find(each => each.kind === 'Link' && each.words) ??
        parts[0]!,
    ),
  all: press('see-all'),
  first: press(`screen-${first}`),
  below: async ui => {
    await ui.press({ key: `screen-${below}` })
    await pressIfThere(ui, 'look-on')
  },
  preview: press('mode-preview'),
  variants: async ui => {
    await ui.press({ key: 'mode-variants' })
    // In a narrow window it is among those that one goes on to.
    for (let page = 0; !(await isThere(ui, 'use-b')) && page < 3; page++) {
      await pressIfThere(ui, 'look-on')
    }
    await post(ui, { pick: 'b' }, 'canvas-pick-b')
  },
  check: press('mode-check'),
  mark: async ui => {
    await ui.press({ key: 'mode-check' })
    const mark = (await buttons(ui)).find(each => /^at-/.test(String(each.key)))!

    await ui.press({ key: String(mark.key) })
  },
  good: async ui => {
    await ui.press({ key: 'mode-check' })
    await pressIfThere(ui, 'all-good')
  },
  space: press('part-space'),
  look: press('part-shape'),
  sizes: press('part-type'),
  colours: ui => pressIfThere(ui, 'part-colour'),
  zoom: zoomed('zoom-in', 2),
  zoomtoo: zoomed('zoom-in', 5),
  lapzoom: async ui => {
    await ui.press({ key: 'width-1440' })
    await ui.press({ key: 'zoom-in' })
  },
  known: ui => tellCell(ui),
  larger: async ui => {
    await tellCell(ui)
    await ui.press({ key: 'zoom-in' })
  },
  smaller: async ui => {
    await tellCell(ui)
    await ui.press({ key: 'zoom-out' })
  },
  allknown: async ui => {
    await tellCell(ui)
    await ui.press({ key: 'see-all' })
  },
}

/** From how many columns on what a state presses is there. */
const FROM: Record<string, number> = {
  first: 128,
  below: 128,
  zoom: 152,
  zoomtoo: 152,
  lapzoom: 152,
  known: 152,
  larger: 152,
  smaller: 152,
  allknown: 152,
}

const mainAt = `/work/.factory/design/screens/${main}.html`

/** Three variants of the main screen, for an app that has none. */
const VARIANTS = Object.keys(FILES).some(path => path.includes('/variants/'))
  ? {}
  : Object.fromEntries(
      [
        ['a', 'On one big number you can read across the table'],
        ['b', 'On the people, each with their own line'],
        ['c', 'On getting to the end in one thumb press'],
      ].map(([letter, bet]) => [
        mainAt.replace('/screens/', '/variants/').replace('.html', `-${letter}.html`),
        [
          `<head><meta name="description" content="${bet}">`,
          letter === 'b'
            ? '<meta name="factory-pick" content="It says who owes what before anything else.">'
            : '',
          FILES[mainAt],
        ].join('\n'),
      ]),
    )

const shotOf = ({ screen, state, width }: Shot) =>
  SHOTS[`${screen} ${state} ${width}`] ??
  SHOTS[`${screen.replace(/-[abc]$/, '')} ${state} ${width}`]!

/** The drawing once it stays as it is: a busy machine draws a change late. */
async function settled(ui: Ui, table: Parameters<typeof drawn>[0]) {
  let before = ''

  for (let tries = 0; tries < 20; tries++) {
    await drawn(table)
    const now = JSON.stringify(await ui.drawn())

    if (now === before) return now
    before = now
  }

  return before
}

async function print($: Engine, on: On, name: string, go: Way) {
  const table = await atStudio(
    on,
    designReady(),
    {
      files: { ...FILES, ...VARIANTS },
      store: { 'critique:/work': APP.critique },
      machine: { surfaces: ['desktop'] },
    } as never,
    shotOf as never,
  )

  await studio($, main)
  for (const other of NOT_THE_APPS) {
    const path = `/work/.factory/design/screens/${other}.html`

    if (!(path in FILES)) delete table.files[path]
  }

  const ui = await mounted($, 'desktop', { bodyColumns: COLUMNS, bodyRows: 50 })

  await drawn(table)
  // The ruler lies over the panel, which has to be wide enough for it.
  if (CELL !== undefined && COLUMNS * 7 > 300) {
    await tellCell(ui)
    await drawn(table)
  }

  const shot = shotOf({ screen: main, state: 'default', width: 390 } as Shot)

  await go(ui, JSON.parse(shot).pieces ?? [])
  console.log(`STATE ${COLUMNS} ${name} ${await settled(ui, table)}`)
  await ui.unmount()
}

for (const [name, go] of Object.entries(STATES)) {
  if (COLUMNS < (FROM[name] ?? 0)) continue
  if (ONLY.length > 0 && !ONLY.includes(name)) continue

  test(`${COLUMNS} ${name}`, { timeoutMs: LONGEST }, ($, on) =>
    print($, on, name, go),
  )
}
