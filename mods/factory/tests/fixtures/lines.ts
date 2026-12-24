import { recordApproval, writeLine } from '../../hooks/line/keep'
import { approveStation, readyStation, startLine } from '../../hooks/line/moves'
import type { Moved } from '../../hooks/line/moves'
import type { Line } from '../../types'
import { engineOver } from './files'
import type { Files } from './files'

export const lineOf = (moved: Moved): Line => {
  if ('refused' in moved) throw new Error(moved.refused)
  return moved.line
}

const through = (line: Line) => lineOf(approveStation(lineOf(readyStation(line))))

export const atBrief = () => lineOf(startLine('A recipe app'))
export const briefReady = () => lineOf(readyStation(atBrief()))
export const atDesign = () => through(atBrief())
export const designReady = () => lineOf(readyStation(atDesign()))
export const atBuild = () => through(atDesign())

export type Project = { files: Files; store: Record<string, unknown> }

/**
 * A project at `/work` whose line the factory wrote as given, beside what the
 * mod's store holds once the person has approved the files behind it.
 */
export async function projectAt(
  line: Line,
  made: Files = {
    '/work/.factory/brief.md': '# Brief\n',
    '/work/.factory/design/flows.md': '# Flows\n',
  },
): Promise<Project> {
  const files: Files = { ...made }
  const store = new Map<string, unknown>()
  const $ = engineOver(files, store)

  await writeLine($, '/work', line, 0)

  for (const station of ['brief', 'design'] as const) {
    if (line.status[station] === 'approved') {
      await recordApproval($, '/work', station)
    }
  }

  return { files, store: Object.fromEntries(store) }
}
