// Colours as rgb, whatever form the page gave them in.

import { look } from './asking.mjs'

/** A see-through part at the end of a modern colour. */
export const withoutAlpha = css => css.replace(/\s*\/\s*[^()/]*\)$/, ')')

/** A computed colour as red, green, blue and alpha. */
export function read(css = 'transparent') {
  const text = css.trim()
  const [, r, g, b, a = '1'] =
    /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/.exec(text) ?? []

  if (r !== undefined) return [Number(r), Number(g), Number(b), Number(a)]
  if (text === 'transparent') return [0, 0, 0, 0]

  const rgb = look('colours', withoutAlpha(text), [0, 0, 0])
  const alpha = /\/\s*([\d.]+)(%?)\s*\)$/.exec(text)

  if (/\/\s*none\s*\)$/.test(text)) return [...rgb, 0]

  return [...rgb, alpha ? Number(alpha[1]) / (alpha[2] ? 100 : 1) : 1]
}

export function written([r, g, b, a]) {
  const [red, green, blue] = [r, g, b].map(Math.round)
  const alpha = Math.round(Math.min(Math.max(a, 0), 1) * 1000) / 1000

  return alpha === 1
    ? `rgb(${red}, ${green}, ${blue})`
    : `rgba(${red}, ${green}, ${blue}, ${alpha})`
}

export const faded = ([r, g, b, a], by) => [r, g, b, a * by]
