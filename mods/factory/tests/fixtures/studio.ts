import type { Engine } from 'claude-code/testing'
import type { On, RenderSurface } from 'claude-code'

import type { Line } from '../../types'
import { CHROME, browserOn, pictureOf } from './browser'
import type { Ran, Shot } from './browser'
import type { Files } from './files'
import { designReady } from './lines'
import { endTurn, mountedAs, startTurn } from './pane'
import type { Mounted, Seat } from './pane'
import { atTable } from './person'
import { aWhile, still } from './still'

/** What draws the studio in tabs; the desktop app has the canvas. */
export const SURFACES = ['terminal', 'vscode', 'mobile'] as const

export const DESIGN = '/work/.factory/design'
export const at = (name: string) => `${DESIGN}/screens/${name}.html`
export const variantAt = (name: string) => `${DESIGN}/variants/${name}.html`

/** The start of a PNG file of this size, which is all that is read of one. */
export const pngOf = (width: number, height: number) => {
  const bytes = new Uint8Array(33)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
  bytes.set([0x49, 0x48, 0x44, 0x52], 12)
  const view = new DataView(bytes.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)

  return btoa(String.fromCharCode(...bytes))
}

export const PNG = pngOf(390, 844)

export const page = (...sections: [string, string][]) =>
  `<link rel="stylesheet" href="../tokens.css">${sections
    .map(
      ([state, inner]) => `<section data-state="${state}">${inner}</section>`,
    )
    .join('')}`

/** Three screens that say in words which they are. */
export const SCREENS: Files = {
  [at('home')]: page(['default', '<h1>The bill</h1><button>Split it</button>']),
  [at('split')]: page(
    ['default', '<h1>Who owes what</h1>'],
    ['empty', '<h1>Nobody yet</h1>'],
  ),
  [at('history')]: page(['default', '<h1>Past meals</h1>']),
}

export const VARIANTS: Files = Object.fromEntries(
  ['a', 'b', 'c'].map(letter => [
    variantAt(`home-${letter}`),
    page(['default', `<h1>Bill ${letter.toUpperCase()}</h1>`]),
  ]),
)

export const answerOf = ({ screen, state, width }: Shot) => ({
  ...pictureOf([{ s: `${screen} ${state} ${width}` }], width),
  png: PNG,
})

export type World = Parameters<typeof atTable>[2] & {
  /** The machine the session is on, and what draws it. */
  machine?: { sysname?: string; isHosted?: boolean; surfaces?: RenderSurface[] }
}

/** The studio over a line, with a browser that names what it is shown. */
export async function atStudio(
  on: On,
  line: Line | undefined = designReady(),
  {
    files,
    machine: {
      sysname = 'Linux',
      isHosted,
      surfaces = ['terminal'] as RenderSurface[],
    } = {},
    ...world
  }: World = {},
  run: (shot: Shot) => Ran | Promise<Ran> = shot =>
    JSON.stringify(answerOf(shot)),
) {
  const { shots, at: runs } = browserOn(on, run)
  const table = await atTable(on, line, {
    ...world,
    env: { PATH: '/usr/bin', ...world.env },
    files: { [CHROME]: '', ...SCREENS, ...files },
  })
  on('session.surfaces', () => ({ value: surfaces }))
  if (isHosted !== undefined) {
    on('session.info', () => ({ value: { isHosted } as never }))
  }
  on('session.machine', () => ({
    value: {
      sysname,
      release: '6',
      machine: 'x86_64',
      packageManagers: [],
      runtimes: [],
    },
  }))

  return { ...table, shots, runs }
}

export const mounted = ($: Engine, surface?: RenderSurface, seat?: Seat) =>
  mountedAs('studio', $, surface, seat)

export type Table = Awaited<ReturnType<typeof atStudio>>

/**
 * Lets the pictures come that are on their way, until nothing has moved for a
 * while: prints are worked out in real time, which no mocked clock waits for.
 */
export async function drawn({
  clock,
  shots,
  runs,
}: Pick<Table, 'clock' | 'shots' | 'runs'>) {
  let still = 0
  let before = ''

  for (let tries = 0; tries < 200 && still < 8; tries++) {
    await clock.advance(1)
    await clock.settle()
    await aWhile(4)
    const now = `${shots.length} ${runs.now}`
    still = now === before ? still + 1 : 0
    before = now
  }
}

export const picture = async (ui: Mounted) =>
  (await ui.find({ type: 'Image' })) ??
  (await ui.find({ type: 'Svg' as never }))

export const words = async (ui: Mounted) => {
  const found = await picture(ui)

  return found ? String(found.props.source ?? '') : ''
}

/** The change field, on the terminal and elsewhere. */
export const field = (ui: Mounted) => ui.find({ type: 'Input', key: 'change' })

export const ask = (ui: Mounted, text: string) =>
  (
    ui as Mounted & {
      input: (target: { key: string; text: string }) => Promise<unknown>
    }
  ).input({ key: 'change', text })

/** Has this session's Claude write a file of the design, in a turn of its own. */
export async function atItself($: Engine) {
  await startTurn($)
  await $.tool.call({
    tool: 'Write',
    file_path: `${DESIGN}/system.md`,
    content: '# System',
  })
  await endTurn($)
}

/** A prompt that waits, as one does that is sent while a turn runs. */
export function waits() {
  let answer = (_isDropped: boolean) => {}
  const sent = new Promise<boolean>(resolve => {
    answer = resolve
  })

  return {
    drops: () => sent,
    goes: () => answer(false),
    isDropped: () => answer(true),
  }
}

/** Waits until the mod does nothing more, in real time too. */
export const settled = ({ clock }: Pick<Table, 'clock'>) => still(clock)

/** Types into any field of the studio and sends it. */
export async function enter(ui: Mounted, key: string, text: string) {
  const fields = await ui.findAll({ type: 'Input' })
  // One for a value has another key after each try.
  const its = fields.find(each => String(each.key).startsWith(key))

  return (
    ui as Mounted & {
      input: (target: { key: string; text: string }) => Promise<unknown>
    }
  ).input({ key: String(its?.key ?? key), text })
}

export const TOKENS = `${DESIGN}/tokens.css`
