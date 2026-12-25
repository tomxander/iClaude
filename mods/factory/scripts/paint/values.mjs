// Computed CSS values, taken apart.

/** Parts of a CSS list at its outer commas (or spaces). */
export function split(list = '', by = ',') {
  const parts = ['']
  let depth = 0

  for (const char of list) {
    if (char === '(') depth++
    if (char === ')') depth--
    if (char === by && depth === 0) parts.push('')
    else parts[parts.length - 1] += char
  }

  return parts.map(part => part.trim()).filter(part => part !== '')
}

/** The part of a list that goes with layer `at`: a short list starts anew. */
export const nth = (list, at) => {
  const parts = split(list)

  return parts[at % parts.length] ?? ''
}

/** A computed length or percentage in px, sums of both included. */
export function lengthOf(css, whole) {
  let sum = 0

  for (const [, sign, value, unit] of css.matchAll(
    /([+-]\s*)?([\d.]+(?:e-?\d+)?)(px|%)/g,
  )) {
    const size = unit === '%' ? (Number(value) / 100) * whole : Number(value)
    sum += sign?.startsWith('-') ? -size : size
  }

  return sum
}

export const px = value => parseFloat(value) || 0
export const round = value => Math.round(value * 10) / 10
export const isNear = (a, b, by = 0.6) => Math.abs(a - b) <= by

/** The value of something slow to find, found once for each element. */
export const once = make => {
  const known = new WeakMap()

  return element => {
    if (!known.has(element)) known.set(element, make(element))

    return known.get(element)
  }
}
