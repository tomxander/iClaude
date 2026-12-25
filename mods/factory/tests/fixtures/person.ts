import { mock } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, PromptOrigin } from 'claude-code'

import type { Critique, Judging, Line, Pressed } from '../../types'
import { BRIEF, GOOD } from './design'
import { fingerprint } from '../../hooks/line/keep'
import { engineOver } from './files'
import type { Files } from './files'
import { projectAt } from './lines'
import { session } from './session'
import type { World } from './session'
import { afresh, stir, stirPress } from './still'

export const LINE_FILE = '/work/.factory/line.json'

/**
 * A session in a project whose line stands as given over a good brief and
 * design, approved as the line says; and the prompts the factory sends.
 */
export async function atTable(
  on: On,
  line?: Line,
  world: World & {
    /** Whether a prompt sent now is refused, as while a command is answered. */
    isHeld?: () => boolean
    /** Whether a row the factory adds to the conversation is refused. */
    refusesNotes?: boolean
    /** Whether the factory's prompts are dropped, by a hook or by Escape. */
    drops?: boolean | (() => boolean | Promise<boolean>)
    /** Whether a write of this state is refused, as while something is drawn. */
    refusesState?: (key: string) => boolean
  } = {},
) {
  const good = line
    ? await projectAt(line, line.station === 'brief'
        ? { '/work/.factory/brief.md': BRIEF }
        : GOOD)
    : { files: {} as Files, store: {} }
  const project = await session(on, {
    ...world,
    files: Object.assign(good.files, world.files),
    store: { ...good.store, ...world.store },
  })
  const prompts: string[] = []
  const clock = mock.clock(on)
  const shown = new Map<string, unknown>()

  afresh()

  on('state.set', (_$, e, next) => {
    if (world.refusesState?.(e.key)) {
      return { deny: 'it was made while ui.render is being dispatched' }
    }

    shown.set(e.key, e.value)
    stir()
    if (e.key === 'pressed') stirPress(e.value)

    return next(e)
  })

  if (world.refusesNotes) {
    on('session.append', { door: 'note' }, (_$, e, next) =>
      e.message.type === 'user' ? { deny: 'no' } : next(e),
    )
  }
  const { appended } = mock.session(on)
  const textsOf = (type: string) => () =>
    appended()
      .filter(({ message }) => message.type === type)
      .map(({ message }) =>
        message.content
          .map(block => (block.type === 'text' ? block.text : ''))
          .join(''),
      )

  on('prompt.submit', async (_$, e) => {
    if (world.isHeld?.()) throw new Error('it would wait on the turn')

    const { drops } = world

    if (typeof drops === 'function' ? await drops() : drops) {
      return { drop: 'not now' }
    }

    prompts.push(e.text)
    return { text: e.text, context: e.context }
  })

  return {
    ...project,
    prompts,
    clock,
    /** The critique that is kept with the line; undefined where none is. */
    critique: () => project.kept.get('critique:/work') as Critique | undefined,
    /** The one that runs, as the panes would show it. */
    judging: () => shown.get('judging') as Judging | null | undefined,
    /** What the last press came to, as the panes would show it. */
    pressed: () => shown.get('pressed') as Pressed | undefined,
    /** What the mod last kept in its state under a key. */
    state: (key: string) => shown.get(key),
    /** The line the panes would show; undefined where none was set. */
    shownLine: () => shown.get('line') as Line | null | undefined,
    /** What the factory told Claude where the person does not see it typed. */
    told: textsOf('user'),
    /** What it showed the person outside an answer. */
    notices: textsOf('system'),
    /** The line as the factory keeps it. */
    line: () => {
      const text = project.kept.get('line:/work')

      return typeof text === 'string' ? (JSON.parse(text) as Line) : undefined
    },
  }
}

/** The line with the print of the good brief it was approved with. */
export const withPrint = async (line: Line): Promise<Line> => ({
  ...line,
  briefPrint: await fingerprint(
    engineOver({ '/work/.factory/brief.md': BRIEF }),
    '/work',
    'brief',
  ),
})

/** What `/factory <args>` answers. */
export async function factory(
  $: Engine,
  args = '',
  origin: PromptOrigin = { kind: 'composer' },
  command = 'factory',
): Promise<string> {
  const { text } = await $.command.run({
    command,
    args,
    origin,
    presentation: { isFullscreen: false, columns: 100 },
  })

  return text ?? ''
}

/** What the factory's own tool answers Claude. */
export async function station(
  $: Engine,
  input: Record<string, unknown>,
): Promise<string> {
  const { result, deny, text } = await $.tool.call({
    tool: 'mcp__factory__station',
    ...input,
  })

  return typeof result === 'string' ? result : (deny ?? text ?? '')
}

/** What `/studio <args>` answers. */
export const studio = ($: Engine, args = '', origin?: PromptOrigin) =>
  factory($, args, origin, 'studio')
