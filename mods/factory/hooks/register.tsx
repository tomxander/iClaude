import type { EngineInterface, On } from 'claude-code'

import { moveWithLine } from './guard/move'
import { refusedWrite } from './guard/paths'
import { refusedCommand } from './guard/shell'
import { prepare, watchCommand, watchTurn, watchWrite } from './guard/watch'
import { standingText } from './guide/text'
import { NOT_READ, runFactory } from './line/command'
import { besidePrompt, noteHeard } from './line/begin'
import { noteHand } from './line/change-design'
import { noteCriticOver, noteJudgeStart, withCritic } from './line/critique'
import { handOff } from './line/hand-off'
import { readLine } from './line/keep'
import { placeOf } from './line/place'
import { noteTurnEnd } from './line/readied'
import { offerTool } from './line/station-tool'
import { brokenPane, linePane } from './panes/line-pane'
import { forgetFaults } from './panes/pictures'
import { noteTurnOver, noteTurnStart, takeUp } from './panes/press'
import { pressedOn } from './canvas/studio'
import { studio } from './panes/studio'
import { runStudio } from './panes/studio-command'

const UNCHECKED =
  'The factory could not check this call, so it was not run. Try again, or tell the person.'

/** Whether it is a file of the factory's design, as Claude writes them. */
const isDesignFile = (path: string) =>
  /\.factory[\\/]design[\\/]/i.test(path)

/** Whether it may be one of the factory's own files, the brief too. */
const isKept = (path: string) => /\.factory[\\/]/i.test(path)

/** Whether a path may be of the design, however it is spelled. */
const isOfDesign = (path: string) => /\bdesign[\\/]/i.test(path)

/** Whether the project has a line, readable or not. */
async function hasLine($: EngineInterface): Promise<boolean> {
  return (await readLine($, await placeOf($))).kind !== 'none'
}

/**
 * Has the factory's panes drawn again, where there is a line for them to show:
 * without one nothing is drawn again on its account.
 */
async function redraw($: EngineInterface): Promise<void> {
  // Not known is as good as there: a pane may be open.
  if (await hasLine($).catch(() => true)) $.ui.invalidate('ui.render')
}

export function register(on: On) {
  on('tool.call', { tool: ['Write', 'Edit'] }, async ($, e, next) => {
    const refusal = await refusedWrite($, e.file_path)

    if (refusal !== undefined) return { deny: refusal }

    const done = isKept(String(e.file_path))
      ? await watchWrite($, () => next(e))
      : await next(e)

    if (isDesignFile(String(e.file_path))) {
      await noteHand($).catch(() => undefined)
    }
    // The studio reads the files as it is drawn.
    if (isOfDesign(String(e.file_path))) await redraw($)

    return done
  }).catch((_$, e, next) => (next.called ? next(e) : { deny: UNCHECKED }))

  on('tool.call', { tool: 'NotebookEdit' }, async ($, e, next) => {
    const refusal = await refusedWrite($, e.notebook_path)

    return refusal === undefined ? next(e) : { deny: refusal }
  }).catch((_$, e, next) => (next.called ? next(e) : { deny: UNCHECKED }))

  // One refusal, of a command that would move the line, which fails closed by
  // itself. Past it this only looks at what a command did, so where the watch
  // fails the command runs.
  on(
    'tool.call',
    { tool: ['Bash', 'PowerShell', 'Monitor'] },
    async ($, e, next) => {
      const refusal = await refusedCommand($, String(e.command), e.tool)

      if (refusal !== undefined) return { deny: refusal }

      const done = await watchCommand(
        $,
        () => next(e),
        () => next.signal.aborted,
      )

      // It may have changed any file, those of the design too.
      await redraw($)

      return done
    },
  ).catch((_$, e, next) => next(e))

  on('tool.call', { tool: 'EnterWorktree' }, ($, e, next) =>
    moveWithLine($, () => next(e)),
  ).catch((_$, e, next) => next(e))

  // Before Claude can act: a line that came as a file is kept, and the files
  // are taken as they are, for what any tool writes to differ from them.
  on('session.start', async ($, e, next) => {
    await prepare($).catch(() => undefined)
    await noteJudgeStart($).catch(() => undefined)
    await $.command.register({
      name: 'factory',
      description: 'Take an app idea through brief and design before any code',
      argumentHint: '<idea> | approve | back <station> | accept | status | end',
      // One that waited for the turn would approve what came of it unseen.
      immediate: true,
    })
    await $.command.register({
      name: 'studio',
      description: 'Look at the factory design, change it, try it out and check it',
      argumentHint:
        'design | preview | variants | check | <screen> [state] [phone | desktop]',
      immediate: true,
    })
    // With no line the factory has its two commands there, and its tool only
    // by name, behind the search for tools.
    await hasLine($)
      .then(isThere => offerTool($, isThere, true))
      .catch(() => undefined)

    // Not waited for: it looks at every screen.
    void takeUp($).catch(() => undefined)

    return next(e)
  })

  on('command.run', { command: 'factory' }, async ($, e) => ({
    text: await runFactory($, e.args, e.origin),
  })).catch(() => ({
    text: 'The factory could not check who asked, so nothing was done. Try again.',
  }))

  on('command.run', { command: 'studio' }, async ($, e) => {
    void takeUp($).catch(() => undefined)

    return { text: await runStudio($, e.args, e.origin) }
  }).catch(() => ({ text: NOT_READ }))

  // Answered here and not at tool.run, for the person not to be asked to
  // allow it: it changes nothing but the factory's own record of its work.
  on('tool.call', { tool: 'mcp__factory__station' }, async ($, e) => ({
    result: await handOff($, e.action, e.critique),
  })).catch(() => ({
    deny: "The factory could not read or write the line's files. Try again, or tell the person.",
  }))

  on('prompt.submit', async ($, e, next) => {
    const place = await placeOf($)
    const kept = await readLine($, place)
    const text = standingText(kept, place.home)

    // A line that came as a file, or went by another session's doing.
    await offerTool($, kept.kind !== 'none').catch(() => undefined)

    if (text === undefined) return next(e)

    const beside = await besidePrompt($, e.text).catch(() => undefined)
    const context = [...(e.context ?? []), text]

    if (beside === undefined) return next({ ...e, context })

    // First: the turn may have begun by the time this is answered.
    await noteHeard($, true)

    const entered = await next({ ...e, context: [...context, beside] })

    if (entered.drop !== undefined) {
      await noteHeard($, false).catch(() => undefined)
    }

    return entered
  }).catch((_$, e, next) => next(e))

  on('agent.spawn', ($, e, next) => withCritic($, e, () => next(e))).catch(
    (_$, e, next) => next(e),
  )

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      await noteTurnStart($, e.text).catch(() => undefined)
      await prepare($).catch(() => undefined)
    }

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)

    await watchTurn($).catch(() => undefined)
    // Last: a command that waited for the turn is run after this.
    if (e.agentId === undefined) {
      await noteTurnEnd($).catch(() => undefined)
      await noteTurnOver($).catch(() => undefined)
      void takeUp($).catch(() => undefined)
    } else {
      await noteCriticOver($, e.agentId).catch(() => undefined)
    }

    // Claude may have put a browser there.
    forgetFaults()
    // Files changed by hand, or by an agent's command still running, move no
    // line, and may have an approval lapse or a picture grow old.
    await redraw($)

    return done
  })

  // A critique goes in as data, which is a page of it in the chat; the person
  // reads it in the studio.
  on(
    'ui.render',
    { component: 'ToolUse', props: { tool: 'mcp__factory__station' } },
    (_$, e, next) => {
      const { action } = (e.props.input ?? {}) as { action?: unknown }

      return next(
        action === 'critique' && e.props.isExpanded !== true
          ? { ...e, props: { ...e.props, input: { action } } }
          : e,
      )
    },
  ).catch((_$, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: 'factory' }, ($, e) =>
    linePane($, e),
  ).catch(($, e) => brokenPane($, e, NOT_READ))

  on('ui.message', { requestId: 'studio' }, async ($, e, next) => {
    await pressedOn($, e.data)

    return next(e)
  }).catch((_$, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: 'studio' }, ($, e) =>
    studio($, e),
  ).catch(($, e) => brokenPane($, e, NOT_READ))
}
