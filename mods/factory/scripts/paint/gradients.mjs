// Gradients of `background-image`, as stops along a line.

import { look } from './asking.mjs'
import { read, withoutAlpha, written } from './colours.mjs'
import { lengthOf, round, split } from './values.mjs'

/** The most stops a repeating gradient is written out to. */
const MOST_STOPS = 200

/** The stops of a gradient along its line, 0 to 1 being its ends. */
function stopsOf(parts, length, isRepeating) {
  const stops = []
  for (const part of parts) {
    const words = split(part, ' ')
    const places = []
    while (words.length > 1 && /^(calc\(|-?[\d.]+(px|%)$)/.test(words.at(-1)))
      places.unshift(words.pop())
    // A place alone only moves the middle between two stops.
    if (/^(calc\(|-?[\d.]+(px|%)$)/.test(words[0])) continue
    const css = words.join(' ')
    const ats = places.map(place =>
      length > 0 ? lengthOf(place, length) / length : 0,
    )
    for (const at of ats.length > 0 ? ats : [undefined])
      stops.push({ css, colour: read(css), at })
  }
  if (stops.length === 0) return []

  stops[0].at ??= 0
  stops.at(-1).at ??= 1
  for (let at = 1; at < stops.length; at++) {
    const before = stops[at - 1].at
    if (stops[at].at === undefined) {
      let next = at
      while (stops[next].at === undefined) next++
      stops[at].at =
        before + (Math.max(stops[next].at, before) - before) / (next - at + 1)
    }
    stops[at].at = Math.max(stops[at].at, before)
  }

  // Between modern colours CSS mixes in oklab, and SVG only in sRGB.
  const isModern = stops.some(
    ({ css }) => !/^(rgba?\(|transparent)/.test(css),
  )
  let mixed = []
  stops.forEach((stop, at) => {
    const before = stops[at - 1]
    if (
      isModern &&
      before &&
      stop.at > before.at &&
      before.css !== stop.css &&
      before.colour[3] > 0 &&
      stop.colour[3] > 0
    ) {
      for (const share of [25, 50, 75]) {
        const part = share / 100
        const css = `color-mix(in oklab, ${withoutAlpha(before.css)}, ${withoutAlpha(stop.css)} ${share}%)`
        mixed.push({
          colour: [
            ...look('colours', css, [0, 0, 0]),
            before.colour[3] + (stop.colour[3] - before.colour[3]) * part,
          ],
          at: before.at + (stop.at - before.at) * part,
        })
      }
    }
    mixed.push(stop)
  })

  const span = mixed.at(-1).at - mixed[0].at
  if (isRepeating && span > 0) {
    const from = Math.floor(-mixed[0].at / span)
    const to = Math.ceil((1 - mixed[0].at) / span)
    if ((to - from) * mixed.length > MOST_STOPS) return []
    mixed = Array.from({ length: to - from }, (_, turn) =>
      mixed.map(stop => ({ ...stop, at: stop.at + (from + turn) * span })),
    ).flat()
  }

  // Fading to nothing keeps its colour in CSS; SVG would go by way of black.
  return mixed.flatMap((stop, at) => {
    if (stop.colour[3] > 0) return [stop]
    const near = [mixed[at - 1], mixed[at + 1]].filter(
      each => each && each.colour[3] > 0,
    )
    return near.length === 0
      ? [stop]
      : near.map(({ colour: [r, g, b] }) => ({
          ...stop,
          colour: [r, g, b, 0],
        }))
  })
}

const TOWARDS = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] }

/** One layer of `background-image` over an area: a gradient, or nothing. */
export function gradientOf(layer, { x, y, w, h }) {
  const [, repeating, kind, body] =
    /^(repeating-)?(linear|radial)-gradient\((.*)\)$/s.exec(layer) ?? []
  if (!kind) return undefined

  const parts = split(body)
  const isColour = /^(#|rgb|hsl|hwb|lab|lch|ok|color|transparent)/.test(
    parts[0],
  )
  const lead = isColour
    ? ''
    : parts
        .shift()
        .replace(
          /\bin [a-z0-9-]+( (shorter|longer|increasing|decreasing) hue)?/,
          '',
        )
        .trim()
  const finish = (stops, more) =>
    stops.length === 0
      ? undefined
      : {
          angle: 0,
          ...more,
          stops: stops.map(({ colour }) => written(colour)),
          at: stops.map(({ at }) => Math.round(at * 1e4) / 1e4),
        }

  if (kind === 'linear') {
    let angle = 180
    if (/^-?[\d.]+deg/.test(lead)) angle = parseFloat(lead)
    else if (lead.startsWith('to ')) {
      const [sx, sy] = lead
        .slice(3)
        .split(' ')
        .map(side => TOWARDS[side] ?? [0, 0])
        .reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0])
      // Into a corner, the line that has the other two at its middle.
      angle =
        (Math.atan2(sx * (sy ? h : 1), -sy * (sx ? w : 1)) * 180) / Math.PI
    }
    const turn = (angle * Math.PI) / 180
    const length = Math.abs(w * Math.sin(turn)) + Math.abs(h * Math.cos(turn))
    return finish(stopsOf(parts, length, Boolean(repeating)), {
      angle: round(angle),
    })
  }

  const [form = '', place = '50% 50%'] = lead.split(/\s*\bat\s+/)
  const [atX = '50%', atY = '50%'] = split(place, ' ')
  const [cx, cy] = [lengthOf(atX, w), lengthOf(atY, h)]
  const sizes = split(form, ' ').filter(word => /^[\d.]|^calc/.test(word))
  const [nearX, farX] = [Math.min(cx, w - cx), Math.max(cx, w - cx)]
  const [nearY, farY] = [Math.min(cy, h - cy), Math.max(cy, h - cy)]
  const isCircle = /circle/.test(form) || sizes.length === 1
  let [rx, ry] = /closest/.test(form) ? [nearX, nearY] : [farX, farY]
  if (sizes.length > 0)
    [rx, ry] = [lengthOf(sizes[0], w), lengthOf(sizes[1] ?? sizes[0], h)]
  else if (isCircle) {
    rx = ry = /closest-side/.test(form)
      ? Math.min(nearX, nearY)
      : /farthest-side/.test(form)
        ? Math.max(farX, farY)
        : Math.hypot(rx, ry)
  } else if (!/side/.test(form)) [rx, ry] = [rx * Math.SQRT2, ry * Math.SQRT2]

  return finish(stopsOf(parts, rx, Boolean(repeating)), {
    radial: {
      x: round(x + cx),
      y: round(y + cy),
      rx: round(rx),
      ry: round(ry),
    },
  })
}
