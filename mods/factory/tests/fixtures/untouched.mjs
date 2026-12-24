// Whether getting a mockup ready to be read changes how it looks: a picture of
// it as it is, with the asked state alone, against one of it made ready.
//
//   node tests/fixtures/untouched.mjs <browser> <file> <width> <state> [folder]
//
// What sticks to the window or never stops moving has no one place on a page,
// so those areas are left out, before and after; all else has to be the same.
// With a folder, both pictures are kept there. Exits 1 where they differ.

import { writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { inflateSync } from 'node:zlib'

import { endChrome } from '../../scripts/chrome.mjs'
import { begin, show } from '../../scripts/open-page.mjs'

/** In the page: hides the other states, and nothing else. */
function alone(state) {
  const all = Document.prototype.querySelectorAll.call(document, 'section[data-state]')
  const asked = [...all].find(each => each.dataset.state === state)

  for (const each of all) {
    if (each !== asked && !each.contains(asked)) {
      each.style.setProperty('display', 'none', 'important')
    }
  }
  if (getComputedStyle(asked).display === 'none') {
    asked.style.setProperty('display', 'block', 'important')
  }
}

/** In the page: marks what sticks or moves on and on, once; where it is. */
function loose() {
  const every = selector => [
    ...Document.prototype.querySelectorAll.call(document, selector),
  ]
  const rect = Element.prototype.getBoundingClientRect

  if (!globalThis.stuck) {
    globalThis.stuck = every('body *').filter(each =>
      /sticky|fixed/.test(getComputedStyle(each).position),
    )
    for (const { effect } of Document.prototype.getAnimations.call(document)) {
      if (effect.getComputedTiming().endTime === Infinity) {
        globalThis.stuck.push(effect.target)
      }
    }
  }

  return globalThis.stuck.map(each => {
    const { left, top, right, bottom } = rect.call(each)

    return [left + scrollX, top + scrollY, right + scrollX, bottom + scrollY]
  })
}

/** The pixels of a PNG as Chrome writes it: 8 bits, no interlacing. */
function pixelsOf(png) {
  const parts = []
  let head

  for (let at = 8; at < png.length; ) {
    const size = png.readUInt32BE(at)
    const name = png.toString('latin1', at + 4, at + 8)
    const data = png.subarray(at + 8, at + 8 + size)

    if (name === 'IHDR') head = data
    if (name === 'IDAT') parts.push(data)
    at += size + 12
  }

  const [w, h] = [head.readUInt32BE(0), head.readUInt32BE(4)]
  const step = head[9] === 6 ? 4 : 3
  const raw = inflateSync(Buffer.concat(parts))
  const wide = w * step
  const out = Buffer.alloc(wide * h)

  for (let y = 0; y < h; y++) {
    const kind = raw[y * (wide + 1)]

    for (let x = 0; x < wide; x++) {
      const a = x >= step ? out[y * wide + x - step] : 0
      const b = y > 0 ? out[(y - 1) * wide + x] : 0
      const c = x >= step && y > 0 ? out[(y - 1) * wide + x - step] : 0
      const p = a + b - c
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)]
      const near = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      const add = [0, a, b, (a + b) >> 1, near][kind]

      out[y * wide + x] = raw[y * (wide + 1) + 1 + x] + add
    }
  }

  return { w, h, step, out }
}

const [, , browser, file, width, state, folder] = process.argv
/** How far a shadow may reach out of what it belongs to. */
const AROUND = 30

try {
  const { run, send } = await begin({ browser, file, width: Number(width) })
  const shoot = async name => {
    const h = await run('() => Math.max(Object.getOwnPropertyDescriptor(Document.prototype, "documentElement").get.call(document).scrollHeight, innerHeight)')
    const { data } = await send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: Number(width), height: h, scale: 1 },
    })
    const png = Buffer.from(data, 'base64')

    if (folder) {
      const called = `${basename(file, '.html')}-${state}-${width}-${name}.png`
      await writeFile(join(folder, called), png)
    }

    return { ...pixelsOf(png), areas: await run(loose) }
  }

  await run(alone, state)
  // What moves in comes to rest, as for a person who looks at the page.
  await new Promise(done => setTimeout(done, 1200))

  const before = await shoot('untouched')
  await show(run, state)
  const after = await shoot('ready')
  const areas = [...before.areas, ...after.areas]
  let [off, stuck, first] = [0, 0, '']

  for (let y = 0; y < Math.min(before.h, after.h); y++) {
    for (let x = 0; x < before.w; x++) {
      const at = [before, after].map(({ step, w }) => (y * w + x) * step)
      const isSame = [0, 1, 2].every(
        i => Math.abs(before.out[at[0] + i] - after.out[at[1] + i]) <= 2,
      )
      if (isSame) continue
      if (
        areas.some(
          ([left, top, right, low]) =>
            x >= left - AROUND && x < right + AROUND && y >= top - AROUND && y < low + AROUND,
        )
      ) {
        stuck++
      } else {
        off++
        first ||= `, first at ${x} ${y}`
      }
    }
  }

  const isAsTall = before.h === after.h
  const tall = isAsTall ? `${before.h}` : `${before.h}, made ready ${after.h}`
  console.log(
    `${basename(file)} ${state} ${width}: ${tall} tall, ${off} px differ${first}${stuck ? `, ${stuck} more where something sticks or moves` : ''}`,
  )
  process.exitCode = off === 0 && isAsTall ? 0 : 1
} finally {
  await endChrome()
}
