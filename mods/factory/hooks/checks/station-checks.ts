import type { EngineInterface } from 'claude-code'

import { parseBrief } from '../docs/brief'
import { readBrief, readDesign } from '../docs/files'
import type { DesignFiles } from '../docs/files'
import type { Approvable } from '../line/moves'
import { designProblems } from './design-checks'

/**
 * What only a drawn screen shows, asked once the files are in order.
 * Task 6: where a browser is found, `contrastProblems` of every screen and
 * state in `files`, captured at both widths.
 */
async function drawnProblems(
  _$: EngineInterface,
  _home: string,
  _files: DesignFiles,
): Promise<string[]> {
  return []
}

/**
 * Everything that keeps a station from being ready, in the order to mend it:
 * asked when Claude hands it over and when the person approves it.
 */
export async function stationProblems(
  $: EngineInterface,
  home: string,
  station: Approvable,
): Promise<string[]> {
  if (station === 'brief') {
    const text = await readBrief($, home)

    return text.trim() === ''
      ? ['brief.md is empty or missing.']
      : parseBrief(text).problems
  }

  const files = await readDesign($, home)
  const problems = designProblems(files)

  if (parseBrief(files.brief).problems.length > 0) {
    problems.push(
      'brief.md is approved and frozen; only the person can reopen it, with /factory back brief.',
    )
  }

  return problems.length > 0 ? problems : drawnProblems($, home, files)
}

export const numbered = (problems: string[]) =>
  problems.map((problem, at) => `${at + 1}. ${problem}`).join('\n')
