// In the page, by the `factory` of reading.mjs, once all else is read: from
// here on the page is letters and nothing of the mockup.

/** How large the letters are set, and the place each has, in px. */
export const PLACE = { size: 100, w: 400, h: 220, x: 60, across: 24 }

/**
 * Sets each letter alone in its place, in the page's own fonts, out of reach
 * of its rules. Answers what stands where, how far the line is from the top
 * of a place in each font, and how wide the blanks are, which are not printed.
 */
export async function setLetters(fonts, place) {
  const { inPage, of } = factory
  const make = name => inPage('createElement')(name)
  const root = inPage('documentElement')
  const body = inPage('body')
  const css = getComputedStyle(body)
  // The app's own choice of letters, which is mostly made for all of it.
  const features = css.fontFeatureSettings
  const variations = css.fontVariationSettings
  const host = make('div')
  const shadow = host.attachShadow({ mode: 'open' })
  const rules = make('style')
  const paper = make('style')
  const plain = 'all: initial !important; display: block !important;'

  of(body, 'remove')()
  root.setAttribute('style', plain)
  host.setAttribute('style', plain)
  rules.textContent = `
    div { font-size: ${place.size}px; line-height: ${place.h}px }
    div { font-optical-sizing: none }
    s { position: absolute; white-space: pre; text-decoration: none }
    b { display: inline-block }
  `
  shadow.append(rules)
  root.append(paper, host)

  const styled = ({ family, weight, isItalic, variant }, size) => {
    const group = make('div')
    const own = variations === 'normal' ? '' : `, ${variations}`

    Object.assign(group.style, {
      fontFamily: family,
      fontWeight: weight,
      fontStyle: isItalic ? 'italic' : 'normal',
      fontVariant: variant || 'normal',
      fontFeatureSettings: features,
      // As the browser itself does for a size, on a font that has it.
      fontVariationSettings: `"opsz" ${size}${own}`,
    })
    shadow.append(group)

    return group
  }
  const put = (group, s) => {
    const span = make('s')

    span.textContent = s
    group.append(span)

    return span
  }
  const widthOf = span => span.getBoundingClientRect().width

  // A font that draws its letters otherwise at each size is as many fonts.
  const trials = fonts.map(font =>
    font.sizes.length > 1
      ? [font.sizes[0], font.sizes.at(-1)].map(({ size }) =>
          put(styled(font, size), 'Hamburgefonstiv 0123'),
        )
      : [],
  )
  const isSized = trials.map(
    ([a, b]) => a !== undefined && Math.abs(widthOf(a) - widthOf(b)) > 0.5,
  )
  trials.flat().forEach(span => span.parentNode.remove())

  const sets = fonts.flatMap(({ key, sizes, ...font }, i) => {
    const one = {
      alone: [...new Set(sizes.flatMap(({ alone }) => alone))],
      beside: [...new Set(sizes.flatMap(({ beside }) => beside))],
    }

    return (isSized[i] ? sizes : [{ ...sizes[0], ...one }]).map(set => {
      const group = styled(font, set.size)
      const foot = make('b')
      const line = put(group, 'x')
      line.append(foot)

      return {
        group,
        line,
        foot,
        set: {
          key: isSized[i] ? `${key}|${set.size}` : key,
          weight: font.weight,
          alone: set.alone.filter(each => /\S/.test(each)),
          beside: set.beside,
        },
        blanks: set.alone
          .filter(each => /\s/.test(each))
          .map(each => [each, put(group, each)]),
      }
    })
  })
  // All is asked for at once, before the places are given out.
  const told = sets.map(({ set, line, foot, blanks }) => ({
    ...set,
    line: foot.getBoundingClientRect().bottom - line.getBoundingClientRect().top,
    blanks: blanks.map(([each, span]) => [each, widthOf(span) / place.size]),
  }))
  let at = 0

  sets.forEach(({ set, group }) => {
    group.replaceChildren()
    for (const each of [...set.alone, ...set.beside]) {
      const { style } = put(group, each)

      style.left = `${(at % place.across) * place.w + place.x}px`
      style.top = `${Math.floor(at / place.across) * place.h}px`
      at++
    }
  })

  const w = place.across * place.w
  const h = Math.max(Math.ceil(at / place.across), 1) * place.h

  // The app may have a paper of its own, with margins.
  paper.textContent = `@page {
    size: ${w}px ${h}px !important;
    margin: 0 !important;
  }`
  host.style.setProperty('height', `${h}px`, 'important')
  await inPage('fonts').ready

  return { sets: told }
}
