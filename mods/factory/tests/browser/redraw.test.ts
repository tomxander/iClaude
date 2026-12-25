import { describe, expect, test } from 'claude-code/testing'

import { redraw, redrawFrom, thumb } from '../../hooks/browser/redraw'
import type { Capture, Paint } from '../../types'

type Box = Extract<Paint, { k: 'box' }>
type Text = Extract<Paint, { k: 'text' }>
type Svg = Extract<Paint, { k: 'svg' }>

const box = (more: Partial<Box> = {}): Box => ({
  k: 'box',
  x: 10,
  y: 20,
  w: 100,
  h: 50,
  r: 0,
  border: [],
  ...more,
})

const text = (more: Partial<Text> = {}): Text => ({
  k: 'text',
  x: 10,
  y: 40,
  w: 60,
  s: 'Hello',
  color: 'rgb(0, 0, 0)',
  size: 16,
  weight: 400,
  family: 'Georgia, serif',
  ...more,
})

const icon = (inner: string, more: Partial<Svg> = {}): Svg => ({
  k: 'svg',
  x: 0,
  y: 0,
  w: 24,
  h: 24,
  viewBox: '0 0 24 24',
  attrs: {},
  inner,
  ...more,
})

const page = (paint: Paint[], more: Partial<Capture> = {}): Capture => ({
  w: 390,
  h: 800,
  bg: 'rgb(250, 250, 250)',
  paint,
  ...more,
})

const drawn = (...paint: Paint[]) => redraw(page(paint), 0).svg

/** Whether the tags open and close in order, as XML must for it to show. */
function isWellFormed(svg: string) {
  const open: string[] = []

  for (const [, close, name, self] of svg.matchAll(
    /<(\/)?([A-Za-z]+)(?:\s+[\w:-]+="[^"<>]*")*\s*(\/)?>/g,
  )) {
    if (close) {
      if (open.pop() !== name) return false
    } else if (!self) open.push(name!)
  }

  const rest = svg.replace(/<\/?[A-Za-z]+(?:\s+[\w:-]+="[^"<>]*")*\s*\/?>/g, '')

  return (
    open.length === 0 &&
    !/[<>]/.test(rest) &&
    !/&(?!(?:amp|lt|gt|quot|apos);)/.test(svg)
  )
}

describe('redraw', () => {
  test('a box, a text and an icon', () => {
    const svg = drawn(
      box({ fill: 'rgb(1, 2, 3)', r: 8 }),
      text(),
      icon('<path d="M1 1L9 9"/>', { attrs: { stroke: 'rgb(9, 9, 9)' } }),
    )

    expect(svg).toMatch(
      /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" [^>]*viewBox="0 0 390 800"/,
    )
    expect(svg).toContain(
      '<rect x="10" y="20" width="100" height="50" rx="8" fill="rgb(1, 2, 3)"/>',
    )
    expect(svg).toMatch(
      /<text x="10" y="40"[^>]*font-size="16"[^>]*textLength="60"[^>]*>Hello<\/text>/,
    )
    expect(svg).toMatch(
      /<svg x="0" y="0" width="24" height="24" viewBox="0 0 24 24" stroke="rgb\(9, 9, 9\)"><path d="M1 1L9 9"\/><\/svg>/,
    )
    expect(isWellFormed(svg)).toBe(true)
  })

  test('text is escaped, and characters XML has no place for are dropped', () => {
    const svg = drawn(
      text({ s: '<b>&"\u0000\u000b\ud800x', family: '"A&B", x" onload="y' }),
    )

    expect(svg).toContain('>&lt;b&gt;&amp;&quot;x</text>')
    expect(svg).not.toContain(' onload="')
    expect(isWellFormed(svg)).toBe(true)
  })

  test('a gradient runs corner to corner along its angle', () => {
    const svg = drawn(
      box({
        x: 0,
        y: 0,
        w: 1440,
        h: 220,
        gradient: { angle: 135, stops: ['rgb(1, 1, 1)', 'rgb(2, 2, 2)'] },
      }),
    )
    const at = (name: string) =>
      Number(new RegExp(` ${name}="(-?[\\d.]+)"`).exec(svg)?.[1])

    expect(svg).toContain('gradientUnits="userSpaceOnUse"')
    // 1,173.8 px long through (720, 110): 415 px to each side on each axis.
    expect([at('x1'), at('y1'), at('x2'), at('y2')].map(Math.round)).toEqual([
      305, -305, 1135, 525,
    ])
    expect(
      Math.abs(Math.hypot(at('x2') - at('x1'), at('y2') - at('y1')) - 1173.8) <
        0.1,
    ).toBe(true)
  })

  test('stops keep their places, past the ends of the line too', () => {
    const svg = drawn(
      box({
        gradient: {
          angle: 90,
          stops: ['rgb(1, 1, 1)', 'rgb(2, 2, 2)', 'rgb(3, 3, 3)'],
          at: [0, 0.5, 2],
        },
      }),
    )

    expect(svg).toMatch(/x1="10" y1="45" x2="210" y2="45"/)
    expect(svg).toContain('<stop offset="0.25" stop-color="rgb(2, 2, 2)"/>')
  })

  test('borders: whole, dashed, one side, and one side of a round box', () => {
    const all: Box['border'] = [1, 1, 1, 1].map(w => [w, 'rgb(5, 5, 5)'])
    const left: Box['border'] = [
      [0, 'rgb(0, 0, 0)'],
      [0, 'rgb(0, 0, 0)'],
      [0, 'rgb(0, 0, 0)'],
      [4, 'rgb(7, 7, 7)'],
    ]

    // Drawn inside its edge, as CSS does.
    expect(drawn(box({ border: all, r: 8 }))).toContain(
      '<rect x="10.5" y="20.5" width="99" height="49" rx="7.5" fill="none" stroke="rgb(5, 5, 5)" stroke-width="1"/>',
    )
    expect(drawn(box({ border: all, strokes: ['dashed', 'dashed', 'dashed', 'dashed'] }))).toMatch(
      /stroke-dasharray="/,
    )
    // Two lines of a third each, and a dotted line along one side.
    const thick: Box['border'] = [6, 6, 6, 6].map(w => [w, 'rgb(5, 5, 5)'])
    expect(
      drawn(box({ border: thick, strokes: ['double', 'double', 'double', 'double'] })).match(
        /stroke-width="2"/g,
      ),
    ).toHaveLength(2)
    expect(
      drawn(box({ border: left, strokes: ['solid', 'solid', 'solid', 'dotted'] })),
    ).toMatch(/<path d="M12 \d+V\d+" [^>]*stroke-dasharray="0 8"/)
    expect(
      drawn(box({ border: left, strokes: ['solid', 'solid', 'solid', 'double'] })).match(
        /fill="rgb\(7, 7, 7\)"/g,
      ),
    ).toHaveLength(2)
    expect(drawn(box({ border: left }))).toContain(
      '<rect x="10" y="20" width="4" height="50" fill="rgb(7, 7, 7)"/>',
    )
    // Of a round box, the side is the part of the border's own shape: inside
    // it a corner is rounded less by the width of the side it meets each way.
    expect(drawn(box({ border: left, r: 8 }))).toContain(
      '<path d="M18 20H102A8 8 0 0 1 110 28V62A8 8 0 0 1 102 70H18A8 8 0 0 1 10 62V28A8 8 0 0 1 18 20ZM18 20H102A8 8 0 0 1 110 28V62A8 8 0 0 1 102 70H18A4 8 0 0 1 14 62V28A4 8 0 0 1 18 20Z" fill-rule="evenodd" fill="rgb(7, 7, 7)"/>',
    )
  })

  test('a round border of several colours is one ring, each side with its part of it', () => {
    const grey = 'rgb(221, 221, 221)'
    const blue = 'rgb(0, 102, 204)'
    const spinner = box({
      x: 0, y: 0, w: 40, h: 40, r: 20,
      border: [[5, blue], [5, grey], [5, grey], [5, grey]],
    })
    const svg = drawn(spinner)
    const ring =
      'M20 0H20A20 20 0 0 1 40 20V20A20 20 0 0 1 20 40H20A20 20 0 0 1 0 20V20A20 20 0 0 1 20 0ZM20 5H20A15 15 0 0 1 35 20V20A15 15 0 0 1 20 35H20A15 15 0 0 1 5 20V20A15 15 0 0 1 20 5Z'

    // Each colour has its sides' parts of the ring and no more: nothing is
    // painted under another side. The parts of one colour are one cut, for no
    // seam to show between them.
    expect(svg).not.toContain('<rect x="0" y="0" width="40" height="5"')
    expect(svg).toContain(`<clipPath id="factory-0"><path d="M0 0L40 0L20 20Z"/></clipPath>`)
    expect(svg).toContain(
      `<clipPath id="factory-1"><path d="M40 0L40 40L20 20ZM40 40L0 40L20 20ZM0 40L0 0L20 20Z"/></clipPath>`,
    )
    expect(svg).toContain(
      `<path d="${ring}" fill-rule="evenodd" fill="${blue}" clip-path="url(#factory-0)"/>`,
    )
    expect(svg).toContain(
      `<path d="${ring}" fill-rule="evenodd" fill="${grey}" clip-path="url(#factory-1)"/>`,
    )
    expect(svg.match(/fill-rule="evenodd"/g)).toHaveLength(2)
  })

  test('a see-through side leaves its part of the ring open', () => {
    const blue = 'rgb(0, 102, 204)'
    const sides = (top: string): Box['border'] => [[4, top], [4, blue], [4, blue], [4, blue]]
    const spinner = (top: string) =>
      drawn(box({ x: 0, y: 0, w: 40, h: 40, r: 20, border: sides(top) }))

    for (const clear of ['rgba(0, 0, 0, 0)', 'transparent', '#0000', 'rgb(0 0 0 / 0%)']) {
      const svg = spinner(clear)

      // The usual spinner: three sides, and a gap where the fourth is.
      expect(svg.match(/fill-rule="evenodd"/g), clear).toHaveLength(1)
      expect(svg, clear).toContain(
        '<clipPath id="factory-0"><path d="M40 0L40 40L20 20ZM40 40L0 40L20 20ZM0 40L0 0L20 20Z"/></clipPath>',
      )
      expect(svg, clear).toMatch(/fill="rgb\(0, 102, 204\)" clip-path="url\(#factory-0\)"\/>/)
    }

    // Half see-through, it is painted alone, with no other colour under it.
    const pink = spinner('rgba(200, 0, 0, 0.3)')

    expect(pink.match(/fill-rule="evenodd"/g)).toHaveLength(2)
    expect(pink).not.toMatch(/fill-rule="evenodd" fill="[^"]*"\/>/)
    expect(pink).toMatch(/fill="rgba\(200, 0, 0, 0\.3\)" clip-path="url\(#factory-0\)"\/>/)
  })

  test('a tab with a see-through bottom has no line there', () => {
    const line = 'rgb(200, 200, 200)'
    const svg = drawn(
      box({
        corners: [8, 8, 0, 0],
        border: [[1, line], [1, line], [1, 'rgba(0, 0, 0, 0)'], [1, line]],
      }),
    )

    expect(svg.match(/fill-rule="evenodd"/g)).toHaveLength(1)
    // Top, right and left; of the bottom, nothing.
    expect(svg).toContain(
      '<clipPath id="factory-0"><path d="M10 20L110 20L85 45L35 45ZM110 20L110 70L85 45ZM10 70L10 20L35 45Z"/></clipPath>',
    )
    expect(svg).toMatch(/fill="rgb\(200, 200, 200\)" clip-path="url\(#factory-0\)"\/>/)
  })

  test('a corner larger than half its box is kept where the others leave it room', () => {
    const line = 'rgb(200, 200, 200)'
    const sides: Box['border'] = [[2, 'rgb(0, 102, 204)'], [2, line], [2, line], [2, line]]
    // A half-round gauge: both top corners as wide as half the box, and as tall as all of it.
    const gauge = drawn(box({ x: 0, y: 0, w: 100, h: 50, corners: [50, 50, 0, 0], border: sides }))

    expect(gauge).toContain('M50 0H50A50 50 0 0 1 100 50V50H0V50A50 50 0 0 1 50 0Z')
    // A quarter circle, one corner as large as the box.
    const quarter = drawn(box({ x: 0, y: 0, w: 60, h: 60, corners: [60, 0, 0, 0], border: sides }))

    expect(quarter).toContain('M60 0H60V60H0V60A60 60 0 0 1 60 0Z')
    // Corners that ask for more than a side has are all made smaller alike, as CSS does.
    const pill = drawn(box({ x: 0, y: 0, w: 100, h: 40, r: 999, border: sides }))

    expect(pill).toContain('M20 0H80A20 20 0 0 1 100 20V20A20 20 0 0 1 80 40H20A20 20 0 0 1 0 20V20A20 20 0 0 1 20 0Z')
    const lopsided = drawn(box({ x: 0, y: 0, w: 100, h: 40, corners: [80, 40, 0, 0], border: sides }))

    // 80 and 40 share a side of 100, and 80 a side of 40: all by a half.
    expect(lopsided).toContain('M40 0H80A20 20 0 0 1 100 20V40H0V40A40 40 0 0 1 40 0Z')
  })

  test('a thick side of a round card keeps the thin line round its corners', () => {
    const line = 'rgb(200, 200, 200)'
    const mark = 'rgb(160, 0, 0)'
    const svg = drawn(
      box({ r: 8, border: [[1, line], [1, line], [1, line], [6, mark]] }),
    )

    expect(svg).toMatch(/fill="rgb\(200, 200, 200\)" clip-path="url\(#factory-\d\)"/)
    // The left side from its edge inwards, cut along the lines of its corners.
    expect(svg).toContain('<path d="M10 70L10 20L60 28.33L60 61.67Z"/>')
    expect(svg).toMatch(/fill="rgb\(160, 0, 0\)" clip-path="url\(#factory-\d\)"/)
    expect(svg).not.toMatch(/fill-rule="evenodd" fill="[^"]*"\/>/)
  })

  test('such a border lies on whole pixels, as a browser paints it', () => {
    const line = 'rgb(94, 103, 133)'
    const none: [number, string] = [0, line]
    const svg = drawn(
      box({ x: 16, y: 107.2, w: 358, h: 48, corners: [8, 8, 0, 0], border: [none, none, [2, line], none] }),
    )

    // From 107 to 155, the line in the two rows above that.
    expect(svg).toContain(
      '<path d="M24 107H366A8 8 0 0 1 374 115V155H16V115A8 8 0 0 1 24 107ZM24 107H366A8 8 0 0 1 374 115V153H16V115A8 8 0 0 1 24 107Z" fill-rule="evenodd" fill="rgb(94, 103, 133)"/>',
    )
  })

  test('a side whose line is broken, or that has no colour, is drawn as before', () => {
    const line = 'rgb(200, 200, 200)'
    const dotted = drawn(
      box({
        r: 8,
        border: [[2, line], [2, line], [2, line], [2, 'rgb(1, 1, 1)']],
        strokes: ['solid', 'solid', 'solid', 'dotted'],
      }),
    )

    expect(dotted).toMatch(/stroke-dasharray="0 4"/)
    expect(dotted).not.toContain('fill-rule')
  })

  test('a square box of several colours is drawn in strips, as it was', () => {
    const svg = drawn(
      box({ border: [[2, 'rgb(1, 1, 1)'], [2, 'rgb(2, 2, 2)'], [2, 'rgb(2, 2, 2)'], [2, 'rgb(2, 2, 2)']] }),
    )

    expect(svg).toContain('<rect x="10" y="20" width="100" height="2" fill="rgb(1, 1, 1)"/>')
    expect(svg).not.toContain('fill-rule')
  })

  test('what cuts off a turned box from outside is not turned with it', () => {
    const edge = { x: 0, y: 0, w: 30, h: 100, corners: [0, 0, 0, 0] as [number, number, number, number] }
    const svg = drawn(box({ fill: 'rgb(1, 1, 1)', turn: [0, 1, -1, 0, 0, 0], edge }))

    expect(svg).toMatch(/<g clip-path="url\(#[\w-]+\)"><g transform="matrix\(0 1 -1 0 0 0\)"><rect/)
    expect(isWellFormed(svg)).toBe(true)
  })

  test('corners of their own, and what a parent cuts off', () => {
    const svg = drawn(
      box({ fill: 'rgb(1, 1, 1)', corners: [12, 12, 0, 0] }),
      text({ clip: { x: 0, y: 0, w: 30, h: 100, corners: [0, 0, 0, 0] } }),
    )

    expect(svg).toMatch(
      /<path d="M22 20H98A12 12 0 0 1 110 32V70H10V32A12 12 0 0 1 22 20Z"/,
    )
    expect(svg).toMatch(
      /<clipPath id="[\w-]+"><rect x="0" y="0" width="30" height="100"\/><\/clipPath>/,
    )
    expect(isWellFormed(svg)).toBe(true)
  })

  test('letters: spacing, slant, lines and turns', () => {
    const svg = drawn(
      text({
        spacing: 2,
        isItalic: true,
        decoration: 'underline line-through',
        turn: [0, 1, -1, 0, 5, 6],
      }),
    )

    expect(svg).toContain('letter-spacing="2"')
    expect(svg).toContain('font-style="italic"')
    expect(svg).toContain('text-decoration="underline line-through"')
    expect(svg).toContain('transform="matrix(0 1 -1 0 5 6)"')
  })

  test('what is faded together is one group, nested ones too', () => {
    const svg = drawn(
      box({ fill: '#111', fade: [[1, 0.8]] }),
      text({ s: 'one', fade: [[1, 0.8]] }),
      text({ s: 'two', fade: [[1, 0.8], [2, 0.5]] }),
      text({ s: 'three' }),
    )

    expect(svg.match(/opacity="0\.8"/g)).toHaveLength(1)
    expect(svg).toMatch(
      /<g opacity="0\.8"><rect.*one<\/text>.*<g opacity="0\.5">.*two<\/text>.*<\/g><\/g>.*three/,
    )
    expect(isWellFormed(svg)).toBe(true)
  })

  test('letters: their figures, capitals, and a gradient to fill them', () => {
    const svg = drawn(
      text({
        variant: 'small-caps tabular-nums',
        wordSpacing: 3,
        gradient: {
          angle: 90,
          stops: ['rgb(1, 1, 1)', 'rgb(2, 2, 2)'],
          over: { x: 10, y: 0, w: 60, h: 40 },
        },
      }),
    )

    expect(svg).toContain('font-variant="small-caps tabular-nums"')
    expect(svg).toContain('word-spacing="3"')
    expect(svg).toMatch(/<linearGradient id="([\w-]+)".*<text[^>]*fill="url\(#\1\)"/)
  })

  test('an image is a grey box with a cross', () => {
    expect(drawn(box({ isImage: true }))).toMatch(
      /<rect[^>]*\/><path d="M10 20L110 70M110 20L10 70"/,
    )
  })
})

describe('redraw: what a page may not bring along', () => {
  const HOSTILE = [
    '<script>alert(1)</script>',
    '<script><![CDATA[ </g> ]]></script>',
    '<foreignObject><body onload="x()"><iframe src="https://e.vil"/></body></foreignObject>',
    '<style>*{background:url(https://e.vil)}</style>',
    '<image href="https://e.vil/a.png"/>',
    '<use href="https://e.vil/a.svg#x"/>',
    '<use xlink:href="#a"/>',
    '<a href="javascript:x()"><circle r="1"/></a>',
    '<animate attributeName="href" to="javascript:x()"/><set attributeName="onload" to="x()"/>',
    '<path onload="x()" ONCLICK=x() d="M0 0"/>',
    '<path style="fill:url(https://e.vil)" fill="url(https://e.vil#a)" d="M0 0"/>',
    '<path fill="url(&#x68;ttps://e.vil)" stroke="URL( //e.vil )" d="M0 0"/>',
    '<path d="M0 0" filter="url(\'https://e.vil#f\')" mask="url(//e.vil#m)"/>',
    '<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><text>&e;</text>',
    '<?xml-stylesheet href="https://e.vil"?>',
    '<!-- --><script>1</script><!-- -->',
    '<g><path d="M0 0"',
    '</svg><script>alert(1)</script><svg>',
    '<svg:script>alert(1)</svg:script>',
    '<scr<script>ipt>alert(1)</script>',
    '<path d="M0 0"/onload=x()>',
    '<path d="a>b" id="x"><script>y</script></path>',
  ]

  test('an SVG with onload and a script comes out without them', () => {
    const svg = drawn(
      icon(
        '<g onload="x()"><script>alert(1)</script><circle cx="5" cy="5" r="3"/></g>',
        {
          attrs: { onload: 'x()', fill: 'none' },
        },
      ),
    )

    expect(svg).toContain(
      'fill="none"><g><circle cx="5" cy="5" r="3"/></g></svg>',
    )
    expect(svg).not.toMatch(/onload|script|alert/)
  })

  test('nothing that runs, loads or leaves gets through', () => {
    for (const inner of HOSTILE) {
      const svg = drawn(icon(inner))
      const own = svg.replace('http://www.w3.org/2000/svg', '')

      expect(own, inner).not.toMatch(
        /script|foreignObject|<style|style=|<image|<use|<a[ >]|<animate|<set|\son\w+\s*=|href|e\.vil|javascript|file:|<!|<\?|CDATA/i,
      )
      expect(isWellFormed(svg), inner).toBe(true)
    }
  })

  test('drawing inside an icon stays: gradients, clips and text', () => {
    const inner =
      '<defs><linearGradient id="a"><stop offset="0" stop-color="rgb(1, 1, 1)"/></linearGradient></defs><rect width="9" height="9" fill="url(#a)"/><text x="1" y="2">A &amp; &lt;B</text>'

    // With names of their own, which no other drawing has.
    expect(drawn(icon(inner)).replace(/factory-\w+-a\b/g, 'a')).toContain(inner)
    const two = drawn(icon(inner), icon(inner, { x: 40 }))
    const ids = [...two.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id)
    expect(new Set(ids).size).toBe(2)
  })

  test('a drawing within one that may paint past its edge still does', () => {
    const inner = '<svg x="50%" y="50%" overflow="visible"><path d="M-9 0L9 9"/></svg>'

    expect(drawn(icon(inner))).toContain(inner)
    expect(drawn(icon(inner.replace('visible', 'scroll')))).not.toContain('overflow')
  })

  test('drawings that repeat others without end are not drawn', () => {
    const bomb = (name: string, reference: string) =>
      Array.from(
        { length: 9 },
        (_, i) =>
          `<${name} id="m${i}">${`<rect width="9" height="9" ${reference}="url(#m${i + 1})"/>`.repeat(10)}</${name}>`,
      ).join('') + `<rect width="9" height="9" ${reference}="url(#m0)"/>`

    for (const inner of [
      bomb('mask', 'mask'),
      bomb('pattern', 'fill'),
      bomb('clipPath', 'clip-path'),
      '<mask id="a"><rect mask="url(#a)"/></mask><rect mask="url(#a)"/>',
    ]) {
      const svg = drawn(icon(inner))
      expect(svg, inner.slice(0, 40)).not.toMatch(/<mask|<pattern|m1/)
      expect(svg).toContain('#d4d4d4')
    }
    // A browser takes the first with an id, and so must the count.
    for (const twin of ['<g id="ID"></g>', '<g id="ID"/>']) {
      const inner = bomb('mask', 'mask').replace(
        /<mask id="(m\d)">/g,
        (whole, id) => whole + twin.replace('ID', id),
      )
      const svg = drawn(icon(inner))
      expect(svg, twin).not.toMatch(/<mask/)
      expect(svg).toContain('#d4d4d4')
    }
    // A paint that a group hands down is painted by each shape in it.
    const tiles = `<pattern id="p" width="4" height="4">${'<rect width="1" height="1"/>'.repeat(60)}</pattern>`
    const shapes = (count: number) => '<rect width="9" height="9"/>'.repeat(count)
    for (const inner of [
      `${tiles}<g fill="url(#p)">${shapes(200)}</g>`,
      `${tiles}<g stroke="url(#p)"><g>${shapes(200)}</g></g>`,
    ]) {
      const svg = drawn(icon(inner))
      expect(svg, inner.slice(-40)).not.toContain('<pattern')
      expect(svg).toContain('#d4d4d4')
    }
    // Not by one that has a paint of its own, nor does a few of them cost much.
    for (const inner of [
      `${tiles}<g fill="url(#p)">${'<rect width="9" height="9" fill="#123"/>'.repeat(200)}</g>`,
      `${tiles}<g fill="url(#p)">${shapes(3)}</g>`,
      // A gradient is no more to a shape than a colour.
      `<linearGradient id="g"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><g fill="url(#g)">${'<path d="M0 0h9"/>'.repeat(1500)}</g>`,
    ]) {
      expect(drawn(icon(inner)), inner.slice(0, 60)).not.toContain('#d4d4d4')
    }
    // A mask that fades by a gradient is ordinary.
    const fade =
      '<linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient><mask id="m"><rect width="9" height="9" fill="url(#g)"/></mask><rect width="9" height="9" mask="url(#m)"/>'
    expect(drawn(icon(fade))).toMatch(/<mask .*mask="url/)
  })

  test('an id is written once, for the first that has it', () => {
    const svg = drawn(
      icon(
        '<mask id="a"><g id="a"><rect id="b"/></g></mask><circle id="b" r="3"/><path id="a" d="M0 0"/>',
      ),
    )
    const named = [...svg.matchAll(/<(\w+)[^>]* id="factory-\w+-(\w+)"/g)]

    expect(named.map(([, name, id]) => `${name} ${id}`)).toEqual(['mask a', 'rect b'])
    expect(svg).toMatch(/<circle r="3"\/><path d="M0 0"\/>/)
  })

  test('colours, numbers and view boxes are only what they should be', () => {
    const evil = '"/><script>alert(1)</script><rect x="'
    const svg = drawn(
      box({
        fill: evil,
        border: [
          [1, evil],
          [1, evil],
          [1, evil],
          [1, evil],
        ],
        x: evil as never,
      }),
      box({
        gradient: {
          angle: evil as never,
          stops: [evil, 'url(https://e.vil)'],
          at: [evil as never],
        },
      }),
      box({
        strokes: evil as never,
        fade: evil as never,
        corners: [evil, 1, 1, 1] as never,
        clip: evil as never,
        fill: '#fff',
      }),
      text({
        color: 'url(https://e.vil)',
        decoration: evil,
        variant: evil,
        gradient: evil as never,
        fade: [[1, evil]] as never,
        size: evil as never,
        weight: evil as never,
        turn: [evil] as never,
      }),
      icon('', { viewBox: evil, attrs: { [evil]: evil, fill: evil } }),
    )

    expect(svg).not.toMatch(/script|e\.vil|NaN|undefined/)
    expect(isWellFormed(svg)).toBe(true)
    expect(
      redraw(page([], { bg: evil, w: evil as never, h: Infinity }), 0).svg,
    ).not.toMatch(/script|NaN|Infinity/)
  })
})

describe('redraw: long screens', () => {
  test('6,000 px are 5 sections, each with what is in it', () => {
    const capture = page([text({ s: 'top' }), text({ y: 5000, s: 'low' })], {
      h: 6000,
    })
    const first = redraw(capture, 0)
    const last = redraw(capture, 4)

    expect(first.sections).toBe(5)
    expect(first.svg).toContain('top')
    expect(first.svg).not.toContain('low')
    expect(last.svg).toContain('viewBox="0 4800 390 1200"')
    expect(last.svg).toContain('low')
    expect(redraw(capture, 9).svg).toBe(last.svg)
    expect(redraw(capture, -1).svg).toBe(first.svg)
    expect(redraw(page([]), 0).sections).toBe(1)
  })

  test('a little more than one is still one, with all of it', () => {
    const { svg, sections } = redraw(page([], { h: 1400 }), 0)

    expect(sections).toBe(1)
    expect(svg).toContain('viewBox="0 0 390 1400"')
    expect(redraw(page([], { h: 1500 }), 1).svg).toContain('viewBox="0 1200 390 300"')
  })

  test('what the window holds at its foot stands there, however far down', () => {
    const capture = page(
      [text({ y: 100, s: 'top' }), text({ y: 700, s: 'middle' }), text({ y: 1960, s: 'Save' })],
      { h: 2000, foot: 96 },
    )
    const first = redrawFrom(capture, 0, 844)

    expect(first).toContain('top')
    expect(first).toContain('middle')
    expect(first).toContain('Save')
    expect(redrawFrom({ ...capture, foot: undefined }, 0, 844)).not.toContain('Save')
    // One that fits its window has its foot where it is.
    expect(redrawFrom(page([text({ s: 'x' })], { h: 800, foot: 96 }), 0, 844)).toBe(
      redrawFrom(page([text({ s: 'x' })], { h: 800 }), 0, 844),
    )
  })

  test('20,000 texts stay under the limit of a drawing', () => {
    const many = Array.from({ length: 20_000 }, (_, i) =>
      text({ s: `Row ${i}`, y: i / 10 }),
    )
    const { svg } = redraw(page(many), 0)

    expect(svg.length <= 120_000).toBe(true)
    expect(svg).toContain('Row 0<')
    expect(isWellFormed(svg)).toBe(true)
  })

  test('what texts share is written once', () => {
    const family = '"Gill Sans Nova", Ubuntu, Calibri, "DejaVu Sans", sans-serif'
    const rows = Array.from({ length: 480 }, (_, i) =>
      text({ s: `Row ${i}`, family, y: i * 2, weight: i % 8 ? 400 : 700 }),
    )
    const { svg, leftOut } = redraw(page(rows, { h: 1200 }), 0)

    expect(svg.match(/Ubuntu/g)).toHaveLength(1)
    expect(svg.length < 50_000).toBe(true)
    expect(leftOut).toBe(undefined)
    expect(svg.match(/font-weight="700"/g)).toHaveLength(60)
  })

  test('the smallest drawings go first, then small print, and it says so', () => {
    const small = Array.from({ length: 1200 }, () => text({ s: 'small', size: 10 }))
    const row = Array.from({ length: 300 }, () => text({ s: 'row' }))
    const path = (length: number) => `<path d="M${'1 '.repeat(length)}"/>`
    const chart = icon(path(20_000), { w: 600, h: 300 })
    const dot = icon(path(36_000))
    const rail = box({ w: 200, h: 2000, fill: '#111' })

    const one = redraw(page([dot, ...row, chart, rail]), 0)
    expect(one.svg).toContain('width="600"')
    expect(one.svg).not.toContain('width="24"')
    expect(one.leftOut).toEqual({ drawings: 1, texts: 0, boxes: 0 })

    const two = redraw(page([...small, ...row, icon(path(59_990), { w: 600, h: 300 }), rail]), 0)
    expect(two.svg).not.toContain('width="600"')
    expect(two.svg.match(/>row</g)).toHaveLength(300)
    expect(two.svg).toContain('height="2000"')

    // One thing alone past the limit is left out, not cut in half.
    const three = redraw(page([text({ s: 'x'.repeat(200_000) }), text()]), 0)
    expect(three.svg).toContain('Hello')
    expect(three.leftOut).toEqual({ drawings: 0, texts: 1, boxes: 0 })
  })

  test('too many texts lose the lowest, never a box', () => {
    const texts = Array.from({ length: 3000 }, (_, i) => text({ s: `Row ${i}`, y: i / 3 }))
    // A side bar painted last, as one stuck to the edge is.
    const { svg, leftOut } = redraw(page([...texts, box({ w: 77 }), box({ w: 78, fill: '#111' }), text({ s: 'Menu', y: 20 })], { h: 1200 }), 0)

    expect(svg).toContain('width="78"')
    expect(svg).toContain('Menu')
    expect(svg).not.toContain('Row 2999')
    expect(leftOut!.texts > 0).toBe(true)
  })
})

describe('words as shapes', () => {
  // A square letter, a thin one, a blank, a pair that stands closer, and a
  // pair that is one letter.
  const letters = {
    'Georgia, serif|400||': {
      em: 1000,
      of: {
        a: [500, 'm0 0l400 0 0-500-400 0z'],
        i: [250, 'm0 0l100 0 0-500-100 0z'],
        f: [300, 'm0 0l200 0 0-700-200 0z'],
        ' ': [250, ''],
        ai: [-100, ''],
        fi: [500, 'm0 0l450 0 0-700-450 0z'],
      } as Record<string, [number, string]>,
    },
  }
  const shaped = (...paint: Paint[]) =>
    redraw(page(paint, { letters }), 0, { isDrawn: true })
  const pathOf = (more: Partial<Text>) =>
    / d="([^"]*)"/.exec(shaped(text({ x: 0, y: 40, ...more })).svg)?.[1]

  test('a text is one path, each letter where the one before ends', () => {
    // 16 px to the em and 8 units to the px: 500 is 64 units.
    expect(pathOf({ s: 'aa', w: 16 })).toBe('m0 320h51v-64h-51zm64 0h51v-64h-51z')
    const { svg } = shaped(text({ s: 'aa', w: 16 }))
    expect(svg).toContain('transform="scale(0.125)"')
    expect(svg).toContain('fill="rgb(0, 0, 0)"')
    expect(svg).not.toMatch(/<text|<use|<symbol|font/)
    expect(isWellFormed(svg)).toBe(true)
  })

  test('letters that stand closer or are one are set so', () => {
    expect(pathOf({ s: 'ai', w: 10.4 })).toMatch(/zm51 0h13v/)
    expect(pathOf({ s: 'fi', w: 8 })).toMatch(/^m0 320h58v-90h-58z$/)
    // Set apart, they are two.
    expect(pathOf({ s: 'fi', w: 12.8, spacing: 2 })).toMatch(/^m0 320h26.*zm54 0h13/)
  })

  test('a line is as wide as it was measured, and words are kept apart', () => {
    // 8 px more over two letters: the second is 4 px, or 32 units, further on.
    expect(pathOf({ s: 'aa', w: 24 })).toMatch(/zm96 0h51/)
    expect(pathOf({ s: 'a a', w: 26, wordSpacing: 6 })).toMatch(/zm144 0h51/)
  })

  test('its lines, its cut, its turn and its gradient are kept', () => {
    expect(pathOf({ s: 'aa', w: 16, decoration: 'underline' })).toMatch(/zm.*h128v8h-128z$/)
    const { svg } = shaped(
      text({
        s: 'a',
        w: 8,
        clip: { x: 0, y: 0, w: 50, h: 50, corners: [0, 0, 0, 0] },
        turn: [0, 1, -1, 0, 0, 0],
        fade: [[1, 0.5]],
        gradient: { angle: 90, stops: ['#f00', '#00f'], over: { x: 10, y: 20, w: 100, h: 30 } },
      }),
    )
    expect(svg).toContain('<clipPath')
    expect(svg).toContain('matrix(0 1 -1 0 0 0)')
    expect(svg).toContain('opacity="0.5"')
    // Laid out in the units of the path.
    expect(svg).toMatch(/<linearGradient[^>]* x1="80" y1="280" x2="880" y2="280"/)
    expect(isWellFormed(svg)).toBe(true)
  })

  test('a text with a letter missing stays text as a whole', () => {
    const all = [
      text({ s: 'aXa' }),
      text({ s: 'aa', family: 'Other' }),
      text({ s: 'aa', isItalic: true }),
      text({ s: 'aa', variant: 'small-caps' }),
      text({ s: 'constructor' }),
    ]

    for (const each of all) {
      expect(shaped(each).svg).toBe(redraw(page([each]), 0).svg)
    }
    // And nothing is a shape that was not asked to be.
    expect(redraw(page([text({ s: 'aa' })], { letters }), 0).svg).toBe(drawn(text({ s: 'aa' })))
  })

  test('a font that differs by size has its letters by size', () => {
    const own = { ...letters, 'Georgia, serif|400|||16': { em: 1000, of: { a: [500, 'm0 0l100 0 0-100z'] as [number, string] } } }
    const { svg } = redraw(page([text({ s: 'a', w: 8 })], { letters: own }), 0, { isDrawn: true })

    expect(svg).toMatch(/d="m80 320h13v-13z"/)
  })

  test('without room for all, the largest are shapes and nothing is lost', () => {
    const wavy = `m0 0${'c10-90 90-10 100-100-10 90-90 10-100 100'.repeat(40)}z`
    const many = { 'Georgia, serif|400||': { em: 1000, of: { a: [500, wavy] as [number, string] } } }
    const paint = [
      text({ s: 'a'.repeat(9), size: 40, w: 180 }),
      ...Array.from({ length: 100 }, (_, i) => text({ s: 'a'.repeat(20), y: 60 + i, w: 160 })),
    ]
    const live = redraw(page(paint, { letters: many }), 0)
    const { svg, leftOut } = redraw(page(paint, { letters: many }), 0, { isDrawn: true })

    expect(svg.length <= 120_000).toBe(true)
    expect(leftOut).toBe(live.leftOut)
    expect(svg.match(/<text|<path/g)).toHaveLength(101)
    expect(svg).toContain('<text')
    expect(svg.indexOf('<path') < svg.indexOf('<text')).toBe(true)
  })
})

describe('thumb', () => {
  test('the top of a page, as the screen it is for shows it', () => {
    const paint = [text({ s: 'Large', size: 40 }), text({ s: 'Below', y: 2000 }), box({ fill: '#123' })]
    const phone = thumb(page(paint, { h: 3000 }), 120)
    const laptop = thumb(page(paint, { w: 1440, h: 3000 }), 240)

    expect(phone).toMatch(/^<svg [^>]*width="120" height="259.69" viewBox="0 0 390 844"/)
    expect(laptop).toMatch(/width="240" height="150" viewBox="0 0 1440 900"/)
    expect(phone).toContain('Large')
    expect(phone).not.toContain('Below')
    expect(isWellFormed(phone)).toBe(true)
  })

  test('words too small to read are bars in their colour', () => {
    const svg = thumb(page([text({ s: 'Small', size: 8, color: '#a00' })]), 120)

    expect(svg).not.toContain('Small')
    expect(svg).toMatch(/<rect x="10" y="36" width="60" height="4" rx="2" fill="#a00" opacity="0.4"/)
  })

  test('it is never long', () => {
    const texts = Array.from({ length: 900 }, (_, i) => text({ s: `Row number ${i}`, size: 20, y: i % 800 }))

    expect(thumb(page(texts), 120).length < 24_000).toBe(true)
  })
})
