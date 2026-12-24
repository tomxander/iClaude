import type { On } from 'claude-code'

import { moveWithLine } from './guard/move'
import { refusedWrite } from './guard/paths'
import { prepare, watchCommand, watchTurn } from './guard/watch'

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

  // These look at what a command did and refuse nothing, so one that fails
  // lets it run.
  on('tool.call', { tool: ['Bash', 'PowerShell', 'Monitor'] }, ($, e, next) =>
    watchCommand($, () => next(e), () => next.signal.aborted),
  ).catch((_$, e, next) => next(e))

  on('tool.call', { tool: 'EnterWorktree' }, ($, e, next) =>
    moveWithLine($, () => next(e)),
  ).catch((_$, e, next) => next(e))

  // Before Claude can act: a line that came as a file is kept, and the files
  // are taken as they are, for what any tool writes to differ from them.
  on('session.start', async ($, e, next) => {
    await prepare($).catch(() => undefined)

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) await prepare($).catch(() => undefined)

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)

    await watchTurn($).catch(() => undefined)

    return done
  })
}
