import type { On } from 'claude-code'

import { refusedWrite } from './guard/paths'
import { watchCommand, watchTurn } from './guard/watch'
import { keepMove, placeOf } from './line/place'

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

  on('tool.call', { tool: 'EnterWorktree' }, async ($, e, next) => {
    const left = await placeOf($)
    const ran = await next(e)

    await keepMove($, left)

    return ran
  }).catch((_$, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)

    await watchTurn($).catch(() => undefined)

    return done
  })
}
