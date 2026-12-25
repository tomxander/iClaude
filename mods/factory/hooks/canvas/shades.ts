import type { Rgb } from '../checks/colour'
import { hexOf } from '../checks/token-colour'

type Lch = [light: number, chroma: number, hue: number]

const toLinear = (value: number) => {
  const c = value / 255

  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

const toSrgb = (c: number) =>
  255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)

/** A colour in OKLCH, in which a step looks as large anywhere. */
export function lchOf(rgb: Rgb): Lch {
  const [r, g, b] = rgb.map(toLinear) as Rgb
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s

  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    Math.hypot(x, y),
    (Math.atan2(y, x) * 180) / Math.PI,
  ]
}

function rgbOf([light, chroma, hue]: Lch): Rgb {
  const x = chroma * Math.cos((hue * Math.PI) / 180)
  const y = chroma * Math.sin((hue * Math.PI) / 180)
  const l = (light + 0.3963377774 * x + 0.2158037573 * y) ** 3
  const m = (light - 0.1055613458 * x - 0.0638541728 * y) ** 3
  const s = (light - 0.0894841775 * x - 1.291485548 * y) ** 3

  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(toSrgb) as Rgb
}

/** The colour, with less of its hue where a screen can't show as much. */
export function hexFor([light, chroma, hue]: Lch): string {
  let most = chroma

  for (;;) {
    const rgb = rgbOf([light, most, hue])

    if (most < 0.002 || rgb.every(each => each > -1 && each < 256)) {
      return hexOf(
        rgb.map(each => Math.round(Math.min(Math.max(each, 0), 255))) as Rgb,
      )
    }

    most *= 0.92
  }
}

const COUNT = 8

/**
 * What a colour can be tried as: lighter and darker, itself in its place, and
 * as light and as strong in other hues, itself first.
 */
export function shadesOf(rgb: Rgb): { tones: string[]; hues: string[] } {
  const [light, chroma, hue] = lchOf(rgb)
  const own = hexOf(rgb)
  const steps = Array.from({ length: COUNT }, (_, at) => 0.97 - at * 0.115)
  const nearest = steps.reduce(
    (best, step, at) =>
      Math.abs(step - light) < Math.abs(steps[best]! - light) ? at : best,
    0,
  )

  return {
    tones: steps.map((step, at) =>
      at === nearest ? own : hexFor([step, chroma, hue]),
    ),
    hues: Array.from({ length: COUNT }, (_, at) =>
      at === 0
        ? own
        : // A grey has no hue to turn, so it is given a little of each.
          hexFor([light, Math.max(chroma, 0.04), hue + (at * 360) / COUNT]),
    ),
  }
}
