import type { On } from 'claude-code'

import { refusedWrite } from './guard/paths'
import { watchShell } from './guard/watch'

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

  on('tool.call', { tool: ['Bash', 'PowerShell'] }, ($, e, next) =>
    watchShell($, () => next(e)),
  ).catch((_$, e, next) => (next.called ? next(e) : { deny: UNCHECKED }))
}
