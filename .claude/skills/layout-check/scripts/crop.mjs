#!/usr/bin/env node
// Cuts the same piece out of one or more pictures and puts the pieces under
// each other, so that small things, and jumps between views, can be seen.
//
//   node crop.mjs <out.png> <left,top,width,height> <picture>... [--times 2] [--file]
//
// The piece is given in px of the screen, as the report gives them: check.mjs
// takes its pictures at twice the size. With --file it is in px of the picture
// file, for any other picture. --times makes it larger.

import { parseArgs } from 'node:util'

import { pictureAt, plainly, savePage } from './browser.mjs'

const USE =
  'Use: node crop.mjs <out.png> <left,top,width,height> <picture>... [--times 2] [--file]'

await plainly(async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      times: { type: 'string', default: '1' },
      file: { type: 'boolean', default: false },
    },
  })
  const [out, piece = '', ...pictures] = positionals
  const numbers = piece.split(',').map(each => (each.trim() ? Number(each) : NaN))
  const times = Number(values.times)
  const [left, top, width, height] = numbers.map(each =>
    values.file ? each : each * 2,
  )

  if (
    numbers.length !== 4 ||
    !numbers.every(Number.isFinite) ||
    !(width > 0 && height > 0 && times > 0 && times <= 20) ||
    pictures.length === 0
  ) {
    throw new Error(USE)
  }

  const pieces = (await Promise.all(pictures.map(pictureAt))).map(
    ({ name, source }) =>
      `<p>${name}</p><div style="width:${width * times}px;height:${height * times}px;overflow:hidden"><img src="${source}" style="display:block;transform-origin:0 0;transform:scale(${times}) translate(${-left}px,${-top}px)"></div>`,
  )

  await savePage(out, width * times, pieces.join(''))
})
