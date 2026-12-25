#!/usr/bin/env node
// Puts many pictures on one sheet, side by side and made smaller, each with
// its name, to see every view at once. Small things are not seen on it.
//
//   node sheet.mjs <out.png> <picture>... [--across 3] [--width 640]
//
// --width is that of one picture on the sheet, in px.

import { parseArgs } from 'node:util'

import { pictureAt, plainly, savePage } from './browser.mjs'

const USE =
  'Use: node sheet.mjs <out.png> <picture>... [--across 3] [--width 640]'

await plainly(async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      across: { type: 'string', default: '3' },
      width: { type: 'string', default: '640' },
    },
  })
  const [out, ...pictures] = positionals
  const across = Number(values.across)
  const width = Number(values.width)

  if (!(across >= 1 && across <= 12 && width >= 50) || pictures.length === 0) {
    throw new Error(USE)
  }

  const cells = (await Promise.all(pictures.map(pictureAt))).map(
    ({ name, source }) =>
      `<div><p>${name}</p><img src="${source}" style="display:block;width:${width}px"></div>`,
  )

  await savePage(
    out,
    across * (width + 8) + 8,
    `<div style="display:grid;grid-template-columns:repeat(${across},${width}px);gap:8px;padding:8px">${cells.join('')}</div>`,
  )
})
