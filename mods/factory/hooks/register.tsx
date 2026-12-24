import type { On } from 'claude-code'

import { moveWithLine } from './guard/move'
import { refusedWrite } from './guard/paths'
import { refusedCommand } from './guard/shell'
import { prepare, watchCommand, watchTurn } from './guard/watch'
import { TOOL_DESCRIPTION, standingText } from './guide/text'
import { NOT_READ, runFactory } from './line/command'
import { TOOL_INPUT, handOff } from './line/hand-off'
import { readLine } from './line/keep'
import { placeOf } from './line/place'
import { noteTurnEnd } from './line/readied'
import { brokenPane, linePane } from './panes/line-pane'
import { noteTurnOver, noteTurnStart } from './panes/press'

const UNCHECKED =
  'The factory could not check this call, so it was not run. Try again, or tell the person.'

export function register(on: On) {
  on('tool.call', { tool: ['Write', 'Edit'] }, async ($, e, next) => {
    const refusal = await refusedWrite($, e.file_path)

    return refusal === undefined ? next(e) : { deny: refusal }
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

      return refusal === undefined
        ? watchCommand($, () => next(e), () => next.signal.aborted)
        : { deny: refusal }
    },
  ).catch((_$, e, next) => next(e))

  on('tool.call', { tool: 'EnterWorktree' }, ($, e, next) =>
    moveWithLine($, () => next(e)),
  ).catch((_$, e, next) => next(e))

  // Before Claude can act: a line that came as a file is kept, and the files
  // are taken as they are, for what any tool writes to differ from them.
  on('session.start', async ($, e, next) => {
    await prepare($).catch(() => undefined)
    await $.command.register({
      name: 'factory',
      description: 'Take an app idea through brief and design before any code',
      argumentHint: '<idea> | approve | back <station> | accept | status | end',
      // One that waited for the turn would approve what came of it unseen.
      immediate: true,
    })
    await $.tool.register({
      name: 'station',
      description: TOOL_DESCRIPTION,
      inputSchema: TOOL_INPUT,
      isDeferred: false,
    })

    return next(e)
  })

  on('command.run', { command: 'factory' }, async ($, e) => ({
    text: await runFactory($, e.args, e.origin),
  })).catch(() => ({
    text: 'The factory could not check who asked, so nothing was done. Try again.',
  }))

  // Answered here and not at tool.run, for the person not to be asked to
  // allow it: it changes nothing but the factory's own record of its work.
  on('tool.call', { tool: 'mcp__factory__station' }, async ($, e) => ({
    result: await handOff($, e.action, e.critique),
  })).catch(() => ({
    deny: "The factory could not read or write the line's files. Try again, or tell the person.",
  }))

  on('prompt.submit', async ($, e, next) => {
    const place = await placeOf($)
    const text = standingText(await readLine($, place), place.home)

    return next(
      text === undefined ? e : { ...e, context: [...(e.context ?? []), text] },
    )
  }).catch((_$, e, next) => next(e))

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      await noteTurnStart($).catch(() => undefined)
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
      // Files changed by hand move no line, and may have an approval lapse.
      $.ui.invalidate('ui.render')
    }

    return done
  })

  on('ui.render', { component: 'Pane', requestId: 'factory' }, ($, e) =>
    linePane($, e),
  ).catch(($, e) => brokenPane($, e, NOT_READ))
}
