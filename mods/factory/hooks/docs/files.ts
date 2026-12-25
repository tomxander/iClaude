import type { EngineInterface } from 'claude-code'

import type { Line } from '../../types'

import { parseBrief } from './brief'
import { parseFlows } from './flows'
import { statOf } from '../line/place'

/** What the person approves, as text; `''` for a file that is not there. */
export type DesignFiles = {
  brief: string
  flows: string
  tokens: string
  system: string
  screens: Record<string, string> // by screen name, without `.html`
}

/** A file's text, `''` where there is none; one that can't be read throws. */
async function textAt($: EngineInterface, path: string): Promise<string> {
  try {
    return await $.fs.read(path)
  } catch (error) {
    if ((await statOf($, path)) === null) return ''

    throw error
  }
}

export function readBrief($: EngineInterface, home: string): Promise<string> {
  return textAt($, `${home}/.factory/brief.md`)
}

/** The names of the mockups there are, sorted. */
export async function screenNames(
  $: EngineInterface,
  home: string,
): Promise<string[]> {
  const folder = `${home}/.factory/design/screens`

  if ((await statOf($, folder)) === null) return []

  return (await $.fs.list(folder))
    .filter(({ name, kind }) => kind !== 'dir' && /^[^.].*\.html$/.test(name))
    .map(({ name }) => name.slice(0, -'.html'.length))
    .sort()
}

/**
 * What design files are there when Design begins: of another brief, begun and
 * never handed over, or a design that was ready before.
 */
export type Found = 'foreign' | 'begun' | 'made'

/** What is there of a design, or undefined where nothing is. */
export function foundIn(
  files: DesignFiles,
  { systemVersion }: Line,
): Found | undefined {
  if (!isBegun(files)) return undefined

  const listed = parseBrief(files.brief).screens.map(screen => screen.name)
  const drawn = [
    ...Object.keys(files.screens),
    ...parseFlows(files.flows).flows.flatMap(({ steps }) =>
      steps.map(step => step.screen),
    ),
  ]

  if (drawn.length > 0 && !drawn.some(name => listed.includes(name))) {
    return 'foreign'
  }

  return systemVersion > 0 ? 'made' : 'begun'
}

/** Whether anything of a design is there, finished or not. */
export const isBegun = ({ flows, tokens, system, screens }: DesignFiles) =>
  [flows, tokens, system, ...Object.values(screens)].some(
    text => text.trim() !== '',
  )

export async function readDesign(
  $: EngineInterface,
  home: string,
): Promise<DesignFiles> {
  const design = `${home}/.factory/design`
  const screens: Record<string, string> = {}

  for (const name of await screenNames($, home)) {
    screens[name] = await textAt($, `${design}/screens/${name}.html`)
  }

  return {
    brief: await readBrief($, home),
    flows: await textAt($, `${design}/flows.md`),
    tokens: await textAt($, `${design}/tokens.css`),
    system: await textAt($, `${design}/system.md`),
    screens,
  }
}
