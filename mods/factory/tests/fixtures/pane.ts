import type { Engine } from 'claude-code/testing'
import type { On, RenderSurface } from 'claude-code'

import { aWhile, pressDone } from './still'

export type Seat = {
  bodyColumns?: number
  bodyRows?: number
  placement?: 'dock' | 'inline' | 'widget'
}

/** One of the factory's panes as a surface draws it. */
export const bare = (
  requestId: string,
  $: Engine,
  surface: RenderSurface = 'terminal',
  { bodyColumns = 48, bodyRows = 40, placement = 'dock' }: Seat = {},
) =>
  $.ui.mount({
    plugin: 'factory',
    component: 'Pane',
    requestId,
    surface,
    props: {
      title: 'Factory',
      isFocused: false,
      bodyColumns,
      placement,
      scroll: { offset: 0, bodyRows },
      view: {},
    },
  })

type Bare = Awaited<ReturnType<typeof bare>>

/** The same, whose presses and fields are waited for until they are through. */
export async function mountedAs(...of: Parameters<typeof bare>) {
  const ui = await bare(...of)
  const { press } = ui
  const { input } = ui as Bare & { input: Bare['press'] }

  return {
    ...ui,
    /** The bare press and entry: through once their handlers have answered. */
    tap: press.bind(ui),
    type: input.bind(ui),
    press: async (target: Parameters<typeof press>[0]) => {
      const pressed = await press.call(ui, target)
      await pressDone()

      return pressed
    },
    input: async (target: Parameters<typeof input>[0]) => {
      const sent = await input.call(ui, target)
      await pressDone()

      return sent
    },
  }
}

export const startTurn = ($: Engine) => $.turn.start({ text: 'go', turnId: 't1' })

export const endTurn = ($: Engine) =>
  $.turn.complete({
    turnId: 't1',
    answer: '',
    durationMs: 1,
    isAborted: false,
    reason: 'answer',
  })

export const startSession = ($: Engine) =>
  $.session.start({ cwd: '/work', surface: null, isInteractive: false })

export type Mounted = Awaited<ReturnType<typeof mountedAs>>

/** Every text and button of the drawing, and what it is busy with. */
export const read = async (ui: Mounted) =>
  [
    ...(await ui.findAll({ type: 'Text' })),
    ...(await ui.findAll({ type: 'Button' })),
    // The terminal draws one itself; elsewhere it comes as a Text.
    ...(await ui.findAll({ type: 'Progress' })),
  ]
    .map(({ text, props }) => text || String(props?.label ?? ''))
    .join('\n')

export const has = async (ui: Mounted, key: string) =>
  (await ui.find({ type: 'Button', key })) !== undefined

/**
 * The panes the factory has open, as Claude Code would hold them: a new one
 * comes to the front, and one opened again stays where it is.
 */
export function paneHost(on: On, { isPlaced = true, isShown = true } = {}) {
  const open: string[] = []
  let front: string | undefined

  on('ui.open', (_$, e) => {
    if (!open.includes(e.id)) {
      open.push(e.id)
      front = e.id
    }

    return {
      value: isPlaced
        ? { isPlaced }
        : { isPlaced, reason: 'no-surface: none is attached' },
    }
  })
  on('ui.close', (_$, e) => {
    open.splice(open.indexOf(e.id), 1)
    if (front === e.id) front = open.at(-1)

    return { value: undefined }
  })
  on('ui.panes', () => ({
    value: open.map(id => ({
      id,
      title: 'Factory',
      isShown: isShown && id === front,
      isFocused: false,
      isPlaced,
    })),
  }))

  return open
}

/** Lets what runs go on until it has come so far. */
export async function until(
  clock: { settle: () => Promise<unknown> },
  isThere: () => boolean | Promise<boolean>,
) {
  for (let tries = 0; tries < 50 && !(await isThere()); tries++) {
    await clock.settle()
    await aWhile(1)
  }
}
