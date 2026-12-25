// Lays a page out in Chromium and measures it by every rule.

import { pageOf } from '../page.mjs'
import { ROWS } from '../sizes.mjs'
import {
  insideItsBox,
  noStrips,
  nothingOverlaps,
  oneLookForChosen,
  plainNames,
  rowMiddles,
  wholeWords,
} from './everywhere.mjs'
import { approve, frame } from './frame.mjs'
import { lists } from './lists.mjs'
import { panel } from './panel.mjs'
import { places } from './places.mjs'
import { asking, onScreens, screens } from './screens.mjs'
import { toolsOf } from './tools.mjs'

/** In the order they are told. A new rule is a function of the tools. */
const RULES = [
  ...[frame, screens, lists],
  ...[insideItsBox, wholeWords, rowMiddles, nothingOverlaps],
  ...[oneLookForChosen, noStrips, plainNames],
  ...[panel, approve, asking, onScreens, places],
]

/** What runs in the page: the tools and the rules, as the text they are. */
const MEASURE = `(about => {
  const tools = (${toolsOf})(about)
  const { found, places, root } = tools
  const parts = ['bar', 'strip', 'canvas', 'ask']
  const isWhole = parts.every(part => tools[part])
  for (const part of parts) if (!tools[part]) tools.say('missing', part)
  if (isWhole) for (const rule of [${RULES.join(',\n')}]) rule(tools)
  return {
    found,
    places: Object.fromEntries(
      Object.entries(places).map(([key, its]) => [key, its.map(Math.round)]),
    ),
    height: root.getBoundingClientRect().height,
  }
})`

/** How many screens stand in a row of See all in a window this wide. */
const perRowIn = (columns, cell) => {
  const free = columns * cell - 32 - (columns >= 128 ? 176 : 0)

  return Math.max(2, Math.floor((Math.max(160, free) + 40) / 192))
}

/** Lays one state out in this browser page at one size, and measures it. */
export async function measured(page, drawing, { app, files, size, isTyping }) {
  const { columns, name, tree, cell } = drawing

  await page.setContent(
    pageOf(tree, { columns, size, theme: 'dark', isTyping }),
  )
  await page.evaluate(() =>
    Promise.all([...document.images].map(each => each.decode().catch(() => {}))),
  )

  return page.evaluate(
    `${MEASURE}(${JSON.stringify({
      ...{ name, columns, size, isTyping, app, files },
      high: ROWS * size.row,
      perRow: perRowIn(columns, cell === 'unknown' ? 8 : Math.min(8, size.cell)),
    })})`,
  )
}
