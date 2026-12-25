import { describe, expect, test } from 'claude-code/testing'

// @ts-expect-error A script beside the mod, without types of its own.
import { marked } from '../../scripts/marking.mjs'

const MARK = / data-factory-at="(\d+)"/g

/** The tags that got a mark, as the page they were in has them. */
function tagsOf(html: string): string[] {
  const page: string = marked(html)

  // The marks aside it is the page it was.
  expect(page.replace(MARK, '')).toBe(html)

  return [...page.matchAll(/<([^ />]+) data-factory-at="(\d+)"/g)].map(
    ([, name, at]) => {
      expect(html.startsWith(`<${name}`, Number(at)), `${name} at ${at}`).toBe(true)

      return name!
    },
  )
}

describe('marked: each start tag says where it is in the file', () => {
  test('right after its name, whatever follows', () => {
    expect(marked('<p>a<br/><img src="b"></p>')).toBe(
      '<p data-factory-at="0">a<br data-factory-at="4"/><img data-factory-at="9" src="b"></p>',
    )
    expect(tagsOf('<!DOCTYPE html>\n<HTML\nlang=en><Body><Recipe-Card\t></BODY>')).toEqual([
      'HTML',
      'Body',
      'Recipe-Card',
    ])
  })

  test('counted as a JS string is, a byte order mark included', () => {
    expect(marked('\ufeff<p>\u{1f35c} é</p><b>')).toBe(
      '\ufeff<p data-factory-at="1">\u{1f35c} é</p><b data-factory-at="12">',
    )
  })

  test('a ">" or a tag within a value ends no tag', () => {
    expect(tagsOf(`<a title="1 > 0 <i>" href='x>y'><b>`)).toEqual(['a', 'b'])
    expect(tagsOf(`<a title = "<i>"><b>`)).toEqual(['a', 'b'])
    // A quote is one only where a value begins.
    expect(tagsOf(`<a title=it's><b>"</b><i>`)).toEqual(['a', 'b', 'i'])
    expect(tagsOf(`<a "><b><a ="><i>`)).toEqual(['a', 'b', 'a', 'i'])
    expect(tagsOf('<a x=><b>')).toEqual(['a', 'b'])
    expect(tagsOf(`</a title="<i>"><b>`)).toEqual(['b'])
  })

  test('a no-break space is no space in a tag', () => {
    expect(tagsOf('<b\u00a0title="a>b"><i>')).toEqual(['b\u00a0title="a', 'i'])
  })

  test('what is no tag gets none', () => {
    expect(tagsOf('1 < 2 <3 <> </ p> <?x <i?> <!-- <i> --><b>')).toEqual(['b'])
    expect(tagsOf('<!--><b><!---><i><!-- a --!><u><!-- <s>')).toEqual(['b', 'i', 'u'])
    // One the file ends in is no element.
    expect(tagsOf('<b><i class="x')).toEqual(['b'])
    expect(tagsOf('<b><i ')).toEqual(['b'])
  })

  test('nor what is in a style, a title, a field or a script', () => {
    expect(
      tagsOf(
        '<title><i></title><STYLE>a::after{content:"<i>"}</style ><textarea><i></textareas></TEXTAREA><script>"<i>"</script><b>',
      ),
    ).toEqual(['title', 'STYLE', 'textarea', 'script', 'b'])
    expect(tagsOf('<b><style>x <i>')).toEqual(['b', 'style'])
  })

  test('a drawing is marked, and nothing in it', () => {
    expect(
      tagsOf(
        '<svg><title><i></title><g><svg/><svg><path d="1>2"/></svg></g><!-- </svg> --><rect/></SVG><b>',
      ),
    ).toEqual(['svg', 'b'])
    expect(tagsOf('<svg /><b><svg width=5/><i></svg><u>')).toEqual(['svg', 'b', 'svg', 'u'])
    expect(tagsOf('<svg><![CDATA[</svg><i>]]><path/></svg><b>')).toEqual(['svg', 'b'])
  })

  test('a long page without an end takes no time', () => {
    const began = Date.now()

    marked(`<p ${'a '.repeat(100_000)}`)
    marked('<'.repeat(100_000))
    marked('<style>'.repeat(50_000))
    marked('<a "'.repeat(50_000))
    expect(Date.now() - began < 4000).toBe(true)
  })
})
