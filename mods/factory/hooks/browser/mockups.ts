import type { EngineInterface } from 'claude-code'

import { designPaths, printOf } from '../line/keep'
import type { Sums } from '../line/keep'

/** The folders of the design a mockup may be in. */
export type Folder = 'screens' | 'variants'

/** Whether a mockup may load it. Others, and the design's texts, it may not. */
const isLoadable = (path: string) => !/\.(html?|md)$/i.test(path)

/**
 * A print of each of these mockups, with all it may load: while it stays, so
 * does what a browser shows of it.
 */
export async function mockupPrints(
  $: EngineInterface,
  home: string,
  names: string[],
  folder: Folder = 'screens',
  sums?: Sums,
): Promise<Map<string, string>> {
  const shared = (await designPaths($, home)).filter(isLoadable)
  const prints = new Map<string, string>()

  for (const name of names) {
    prints.set(
      name,
      await printOf(
        $,
        home,
        [...shared, `design/${folder}/${name}.html`],
        sums,
      ),
    )
  }

  return prints
}
