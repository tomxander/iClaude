import { describe, expect, test } from 'claude-code/testing'

import { redraw } from '../../hooks/browser/redraw'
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
    expect(drawn(box({ border: all, dash: 'dashed' }))).toMatch(
      /stroke-dasharray="/,
    )
    expect(drawn(box({ border: left }))).toContain(
      '<rect x="10" y="20" width="4" height="50" fill="rgb(7, 7, 7)"/>',
    )
    expect(drawn(box({ border: left, r: 8 }))).toMatch(
      /clip-path="url\(#[\w-]+\)"/,
    )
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

    expect(drawn(icon(inner))).toContain(inner)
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
        dash: evil as never,
        corners: [evil, 1, 1, 1] as never,
        clip: evil as never,
        fill: '#fff',
      }),
      text({
        color: 'url(https://e.vil)',
        decoration: evil,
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
  test('6,000 px are 3 sections, each with what is in it', () => {
    const capture = page([text({ s: 'top' }), text({ y: 5000, s: 'low' })], {
      h: 6000,
    })
    const first = redraw(capture, 0)
    const last = redraw(capture, 2)

    expect(first.sections).toBe(3)
    expect(first.svg).toContain('top')
    expect(first.svg).not.toContain('low')
    expect(last.svg).toContain('viewBox="0 4800 390 1200"')
    expect(last.svg).toContain('low')
    expect(redraw(capture, 9).svg).toBe(last.svg)
    expect(redraw(capture, -1).svg).toBe(first.svg)
    expect(redraw(page([]), 0).sections).toBe(1)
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

  test('small print goes first, then icons, then the end', () => {
    const small = Array.from({ length: 900 }, () =>
      text({ s: 'small', size: 10 }),
    )
    const row = Array.from({ length: 300 }, () => text({ s: 'row' }))
    const big = icon(`<path d="M${'1 '.repeat(30_000)}"/>`)
    const bigger = icon(`<path d="M${'1 '.repeat(59_000)}"/>`)

    const one = drawn(...small, ...row, big)
    expect(one).not.toContain('small')
    expect(one).toContain('<path d="M1 ')

    const two = drawn(...small, ...row, bigger)
    expect(two).not.toContain('<path d="M1 ')
    expect(two.match(/>row</g)).toHaveLength(300)

    // One thing alone past the limit is left out, not cut in half.
    expect(drawn(text({ s: 'x'.repeat(200_000) }), text())).toContain('Hello')
  })
})
