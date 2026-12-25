import { describe, expect, test } from 'claude-code/testing'

import {
  alike,
  apply,
  elementsIn,
  movedTo,
  reversed,
  joined,
  setStyle,
  setStyleText,
  setWords,
  styleText,
  wordsIn,
} from '../../hooks/docs/markup'
import type { Element } from '../../hooks/docs/markup'
import type { PieceStyle } from '../../types'

const all = (html: string) => elementsIn(html)
const the = (html: string, tag: string, nth = 0): Element =>
  all(html).filter(each => each.tag === tag)[nth]!

/** Each element with the tags it is in, outermost first. */
const nested = (html: string) =>
  all(html).map(element => {
    const tags: string[] = []

    for (let each: Element | undefined = element; each; each = each.parent) {
      tags.unshift(each.tag)
    }

    return tags.join('>')
  })

const inner = (html: string, tag: string, nth = 0) =>
  html.slice(...the(html, tag, nth).inner)

const styled = (html: string, tag: string, style: PieceStyle) => {
  const splices = setStyle(html, the(html, tag), style)
  const next = apply(html, splices)!

  expect(apply(next, reversed(splices))).toBe(html)

  return next
}

describe('the elements of a mockup', () => {
  test('stand where their tags do, with what they hold', () => {
    const html =
      '<!doctype html><section data-state=empty><p class="a  is-on">Hi <b>you</b></p><br><img src=a.png></section>'
    const p = the(html, 'p')

    expect(nested(html)).toEqual([
      'section',
      'section>p',
      'section>p>b',
      'section>br',
      'section>img',
    ])
    expect(html.startsWith('<p', p.at)).toBe(true)
    expect(html.slice(p.at, p.open)).toBe('<p class="a  is-on">')
    expect(html.slice(...p.inner)).toBe('Hi <b>you</b>')
    expect(p.classes).toEqual(['a', 'is-on'])
    expect(p.state).toBe('empty')
  })

  test('end where a browser ends them', () => {
    const list = '<ul><li>One<li><p>Two<ul><li>In</ul><li>Three</ul><p>A<div>B</div>'
    expect(nested(list)).toEqual([
      'ul', 'ul>li', 'ul>li', 'ul>li>p', 'ul>li>ul', 'ul>li>ul>li', 'ul>li',
      'p', 'div',
    ])
    expect(inner(list, 'li')).toBe('One')
    expect(inner(list, 'p')).toBe('Two')
    expect(nested('<dl><dt>A<dd>B<dt>C</dl>')).toEqual([
      'dl', 'dl>dt', 'dl>dd', 'dl>dt',
    ])
    expect(nested('<table><tr><th>A<td>B<tr><td>C</table><i>x</i>')).toEqual([
      'table', 'table>tr', 'table>tr>th', 'table>tr>td', 'table>tr',
      'table>tr>td', 'i',
    ])
    expect(nested('<select><option>A<option>B</select>')).toEqual([
      'select', 'select>option', 'select>option',
    ])
    expect(nested('<div><span>A</div><b>B</b>')).toEqual([
      'div', 'div>span', 'b',
    ])
  })

  test('are none in a comment, a text or an attribute', () => {
    expect(
      nested('<!-- <p> --><style>a>b{}</style><textarea><p></textarea><a title="<p>">1 < 2</a><p'),
    ).toEqual(['style', 'textarea', 'a'])
  })

  test('a drawing is one, whatever is in it', () => {
    const html = '<svg><g><svg/><svg><a/></svg></g><text>x</text></svg><svg /><p>y</p>'
    expect(nested(html)).toEqual(['svg', 'svg', 'p'])
    expect(inner(html, 'p')).toBe('y')
  })
})

describe('the parts like one', () => {
  const like = (html: string, tag: string, nth = 0, other = html) =>
    alike(all(other), the(html, tag, nth)).length

  test('have its tag and its classes, however it is just now', () => {
    const html =
      '<a class="tab big">1</a><a class="big is-on tab active">2</a><a class="tab">3</a><b class="tab big">4</b>'
    expect(like(html, 'a')).toBe(2)
    expect(like(html, 'a', 2)).toBe(1)
  })

  test('without a class, are in what is alike too', () => {
    const html =
      '<section data-state=default><ul><li><b>1</b></li><li><b>2</b></li></ul><p><b>3</b></p><div class="card"><b>4</b></div><div class="row"><b>5</b></div></section>'
    expect(like(html, 'b')).toBe(2)
    expect(like(html, 'b', 3)).toBe(1)
    // Another screen may leave out what a browser adds.
    expect(
      like(html, 'b', 0, `<html><body>${html}${html}</body></html>`),
    ).toBe(4)
  })

  test('there are none of a state or the page', () => {
    const html = '<body><section data-state="default">x</section></body>'
    expect(like(html, 'section')).toBe(0)
    expect(like(html, 'body')).toBe(0)
  })

  test('a section within a state is a part, and no state', () => {
    const html =
      '<section data-state="default"><section><b>1</b></section><section><b>2</b></section></section>'
    expect(like(html, 'section', 1)).toBe(2)
    expect(like(html, 'b')).toBe(2)
  })

  test('outside of any state are alike with a body written or not', () => {
    expect(like('<p>1</p>', 'p', 0, '<html><body><p>1</p></body></html>')).toBe(1)
  })
})

describe('the style of a part', () => {
  test('is written into its tag, by tokens', () => {
    expect(styled('<p class="a">x</p>', 'p', { ink: '--color-ink', weight: 700 }))
      .toBe('<p style="color: var(--color-ink); font-weight: 700" class="a">x</p>')
    expect(
      styled('<p>x</p>', 'p', {
        fill: '--color-a', size: '--text-m', align: 'center',
        padding: '--space-1', gap: '--space-2', radius: '--radius-m',
      }),
    ).toBe(
      '<p style="background: var(--color-a); font-size: var(--text-m); text-align: center; padding: var(--space-1); gap: var(--space-2); border-radius: var(--radius-m)">x</p>',
    )
  })

  test('keeps the others, their quotes and what is in them', () => {
    expect(
      styled(
        `<p style='font-family: "A;b"; background-color: red; margin:0'>x</p>`,
        'p',
        { fill: '--color-a' },
      ),
    ).toBe(
      `<p style='font-family: "A;b"; margin:0; background: var(--color-a)'>x</p>`,
    )
    expect(
      styled(
        '<p style="font-family: &quot;A;b&quot;; color: red">x</p>',
        'p',
        { ink: '--color-a' },
      ),
    ).toBe(
      '<p style="font-family: &quot;A;b&quot;; color: var(--color-a)">x</p>',
    )
    expect(styled('<p style=margin:0>x</p>', 'p', { ink: '--color-a' })).toBe(
      '<p style="margin:0; color: var(--color-a)">x</p>',
    )
  })

  test('is as it was with null, however it was written', () => {
    expect(
      styled('<p id=a style="background-color: red;background:blue">x</p>', 'p', { fill: null }),
    ).toBe('<p id=a>x</p>')
    expect(
      styled('<p style="padding-top: 1px; color: red">x</p>', 'p', { padding: null }),
    ).toBe('<p style="color: red">x</p>')
    expect(setStyle('<p>x</p>', the('<p>x</p>', 'p'), { fill: null })).toEqual([])
  })

  test('taken out leaves its neighbours apart', () => {
    const none = { ink: null }
    expect(styled('<p style="color: red"class="b">x</p>', 'p', none)).toBe('<p class="b">x</p>')
    expect(styled('<p id=a style="color: red"class="b">x</p>', 'p', none)).toBe('<p id=a class="b">x</p>')
    expect(styled('<svg class=a style="color: red"/>', 'svg', none)).toBe('<svg class=a />')
  })

  test('hides a part and shows it as it was', () => {
    const html = '<p style="display: flex">x</p>'
    const hidden = styled(html, 'p', { isHidden: true })
    expect(hidden).toBe('<p style="display: flex; display: none !important">x</p>')
    expect(styled(hidden, 'p', { isHidden: false })).toBe(html)
  })

  test('takes a value of its own, marked, and one side or corner alone', () => {
    expect(styled('<p>x</p>', 'p', { size: '15px', leading: '1.5', weight: 450 })).toBe(
      '<p style="font-size: 15px /* by hand */; font-weight: 450; line-height: 1.5 /* by hand */">x</p>',
    )

    const one = styled('<p style="padding: 4px">x</p>', 'p', {
      padding: { left: '--space-1', right: '9px' },
      margin: { top: '-3px' },
      radius: { topLeft: '50%', bottomRight: '0' },
    })
    expect(one).toBe(
      '<p style="padding: 4px; padding-right: 9px /* by hand */; padding-left: var(--space-1); margin-top: -3px /* by hand */; border-top-left-radius: 50% /* by hand */; border-bottom-right-radius: 0 /* by hand */">x</p>',
    )
    // One side goes back, and all of them do for a value of them all.
    expect(styled(one, 'p', { padding: { right: null }, margin: null, radius: null })).toBe(
      '<p style="padding: 4px; padding-left: var(--space-1)">x</p>',
    )
    expect(styled(one, 'p', { padding: '1px', margin: null, radius: null })).toBe(
      '<p style="padding: 1px /* by hand */">x</p>',
    )
    expect(setStyle(one, the(one, 'p'), { margin: { top: '-3px' } })).toHaveLength(1)
  })

  test('takes nothing that could run out of its place', () => {
    for (const size of ['1px; color: red', '1px"', 'calc(1px)', 'url(x)', '1px/**/', '--a b']) {
      expect(() => styled('<p>x</p>', 'p', { size }), size).toThrow()
    }
  })

  test('goes back to what it was, whatever was set since', () => {
    for (const was of [
      '<p>x</p>', '<p style="">x</p>', "<p class=a style='color: red' id=b>x</p>",
      '<p style="font-size:14px;margin:0">x</p>',
    ]) {
      const text = styleText(was, the(was, 'p'))
      const now = styled(was, 'p', { size: '20px', ink: '--color-a' })

      expect(now, was).not.toBe(was)
      expect(apply(now, setStyleText(now, the(now, 'p'), text)), was).toBe(was)
      expect(setStyleText(was, the(was, 'p'), text), was).toEqual([])
    }
  })

  test('of a picture is its colour and nothing else', () => {
    expect(styled('<svg viewBox="0 0 1 1"><path/></svg>', 'svg', { ink: '--color-a' }))
      .toBe('<svg style="color: var(--color-a)" viewBox="0 0 1 1"><path/></svg>')
  })
})

describe('the words of a part', () => {
  const say = (html: string, tag: string, words: string) => {
    const splices = setWords(html, the(html, tag), words)

    return splices && apply(html, splices)
  }

  test('are others, escaped, with the blanks around them kept', () => {
    expect(say('<p>\n  Tom &amp; Jerry <!-- a -->\n</p>', 'p', 'A < B & <b>')).toBe(
      '<p>\n  A &lt; B &amp; &lt;b&gt;\n</p>',
    )
    expect(say('<p></p>', 'p', 'Hi')).toBe('<p>Hi</p>')
    expect(wordsIn('<p>a &euro;1<b>b</b></p>', the('<p>a &euro;1<b>b</b></p>', 'p'))).toBe('a €1 b')
  })

  test('are changed beside an icon, which stays as it is', () => {
    expect(
      say('<button><svg><path d="M0"/></svg> <!-- a --> Go &amp; see </button>', 'button', 'Stop'),
    ).toBe('<button><svg><path d="M0"/></svg> <!-- a --> Stop </button>')
    expect(say('<a><i title="b>c"></i><span>Go</span></a>', 'a', 'Stop')).toBe(
      '<a><i title="b>c"></i><span>Stop</span></a>',
    )
  })

  test('are not to be had of what holds more', () => {
    expect(say('<p>a<b>b</b></p>', 'p', 'x')).toBeUndefined()
    expect(say('<p>a<svg><text>b</text></svg></p>', 'p', 'x')).toBeUndefined()
    expect(say('<p>a<script>b</script></p>', 'p', 'x')).toBeUndefined()
    expect(say('<p><svg></svg></p>', 'p', 'x')).toBeUndefined()
    expect(say('<img>', 'img', 'x')).toBeUndefined()
  })
})

describe('changes of a text', () => {
  const text = 'one two three'
  const splices = [
    { at: 8, was: 'three', is: '3' },
    { at: 0, was: 'one', is: 'first' },
    { at: 4, was: '', is: 'and ' },
  ]

  test('are made and taken back exactly', () => {
    const next = apply(text, splices)!
    expect(next).toBe('first and two 3')
    expect(apply(next, reversed(splices))).toBe(text)
    expect(reversed(reversed(splices))).toEqual(splices.toSorted((a, b) => a.at - b.at))
  })

  test('not where something else stands there', () => {
    expect(apply('one two four!', splices)).toBeUndefined()
  })

  test('move what stands after them', () => {
    expect(movedTo(splices, 0)).toBe(0)
    expect(movedTo(splices, 4)).toBe(10)
    expect(movedTo(splices, 8)).toBe(14)
  })

  test('two after each other are one, wherever they meet', () => {
    const texts = ['abcdef', 'abXXef', 'aYXef', 'abcdef', 'abXXefg', '', 'ZabcdZef']
    const between = (from: string, to: string) => {
      let start = 0
      while (start < Math.min(from.length, to.length) && from[start] === to[start]) start++

      return [{ at: start, was: from.slice(start), is: to.slice(start) }]
    }

    for (const one of texts) {
      for (const two of texts) {
        const first = between('abcdef', one)
        const all = joined(first, between(one, two))!
        expect(apply('abcdef', all), `${one} ${two}`).toBe(two)
        if (two === 'abcdef') expect(all).toEqual([])
      }
    }

    const next = apply(text, splices)!
    const then = [
      { at: 0, was: 'first', is: '1st' },
      { at: 5, was: ' and', is: '' },
      { at: 14, was: '3', is: '3!' },
    ]
    const both = joined(splices, then)!
    expect(apply(text, both)).toBe(apply(next, then)!)
    expect(apply(apply(text, both)!, reversed(both))).toBe(text)
    expect(joined(splices, [{ at: 0, was: 'one', is: 'x' }])).toBeUndefined()
  })
})
