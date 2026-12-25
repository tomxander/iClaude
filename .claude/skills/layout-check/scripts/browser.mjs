// Chromium through Playwright, which is installed beside node and not here,
// and what the two small tools for pictures share.

import { readFile, stat } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { basename, dirname, resolve } from 'node:path'

export function chromium() {
  try {
    return createRequire(import.meta.url)('playwright').chromium
  } catch {
    throw new Error(
      'Playwright was not found. It has to be where node finds it: installed for this machine, or named in NODE_PATH.',
    )
  }
}

const escaped = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;')

/** The name of a picture, and what an <img> takes to show it. */
export async function pictureAt(path) {
  const data = await readFile(path).catch(() => {
    throw new Error(`There is no picture at ${path}.`)
  })

  return {
    name: escaped(basename(path)),
    source: `data:image/png;base64,${data.toString('base64')}`,
  }
}

/** Saves a page of this width, as high as it comes, as a picture. */
export async function savePage(out, width, html) {
  const folder = dirname(resolve(out))

  if (!(await stat(folder).catch(() => undefined))?.isDirectory()) {
    throw new Error(`There is no folder ${folder}.`)
  }

  const browser = await chromium().launch()

  try {
    const page = await browser.newPage({
      viewport: { width: Math.ceil(width), height: 100 },
    })

    await page.setContent(
      `<!doctype html><style>body{margin:0;background:#c3c}p{margin:0;font:12px/20px sans-serif;color:#fff}</style>${html}`,
    )
    await page.screenshot({ path: out, fullPage: true })
  } finally {
    await browser.close()
  }
}

/** Runs a small tool: a mistake is one plain sentence and ends with 2. */
export async function plainly(work) {
  try {
    await work()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 2
  }
}
