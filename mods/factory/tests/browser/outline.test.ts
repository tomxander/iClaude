import { describe, expect, test } from 'claude-code/testing'

import { outline as told } from '../../hooks/browser/outline'
import type { StateName } from '../../types'

const SIGNS = { heading: '# ', words: '', control: '> ' }

/** Each line with a sign of what it is. */
const outline = (html: string, state: StateName) =>
  told(html, state).map(({ is, text }) => SIGNS[is] + text)

const PAGE = `<!doctype html><title>No</title><style>h1{}</style>
<section data-state="default">
  <h1>Split the <em>bill</em></h1>
  <!-- <h2>Gone</h2> --><script>"<h2>Gone</h2>"</script>
  <section><h2>Who &amp; what</h2></section>
  <label for="t">Total</label><input id="t" value="84.20">
  <label>Name <input placeholder="Ana"></label>
  <input type="hidden" value="x"><input type="checkbox" aria-label="Paid" checked>
  <select aria-label="Tip"><option>10%</option><option selected>12%</option></select>
  <textarea aria-label="Note">Thanks</textarea>
  <button aria-label="Close"><svg><title>x</title></svg></button>
  <button type="submit">Save
     the split</button><input type="submit" value="Send">
</section>
<section data-state='empty'><h1>Nobody yet</h1></section>`

describe('outline', () => {
  test('headings, buttons and fields of the state, in order', () => {
    expect(outline(PAGE, 'default')).toEqual([
      '# Split the bill',
      '# Who & what',
      '> Total: 84.20',
      '> Name: Ana',
      '> Paid: yes',
      '> Tip: 12%',
      '> Note: Thanks',
      '> Button: Close',
      '> Button: Save the split',
      '> Button: Send',
    ])
    expect(outline(PAGE, 'empty')).toEqual(['# Nobody yet'])
  })

  test('a label around its field is only its own words', () => {
    expect(
      outline(
        '<section data-state="default"><label>Tip <select><option>10%</option><option selected>12%</option></select></label><label>Note <textarea>Thanks</textarea></label><label><button>Go</button> Send</label></section>',
        'default',
      ),
    ).toEqual(['> Tip: 12%', '> Note: Thanks', '> Button: Go'])
  })

  test('words set apart by tags alone are apart, and a mark stays at its word', () => {
    expect(
      outline(
        '<section data-state="default"><label><input type="checkbox"><span>Tiramisù ×2<small>Nobody yet</small></span><strong>€13.00</strong></label><h1>Pay <strong>€5</strong>, <em>n</em>ow</h1></section>',
        'default',
      ),
    ).toEqual(['> Tiramisù ×2 Nobody yet €13.00: no', '# Pay €5, now'])
  })

  test('links side by side with nothing between them are each a thing of their own', () => {
    const told = (inner: string) =>
      outline(`<section data-state="default">${inner}</section>`, 'default')

    expect(
      told('<p class="jump"><a class="btn" href="original.html">See Grandma’s card</a><a class="btn" href="#">My 2 notes</a></p>'),
    ).toEqual(['See Grandma’s card · My 2 notes'])
    expect(
      told('<nav><a href="#">Box</a><a href="#"><b>Cook</b></a><a href="#">Notes</a></nav>'),
    ).toEqual(['Box · Cook · Notes'])
    // A link in a sentence stays in it, and so do two with words between.
    expect(told('<p>Read <a href="#">more</a>, or <a href="#">less</a>.</p>')).toEqual([
      'Read more, or less.',
    ])
    expect(told('<p>n<a href="#">o</a><a href="#">w</a></p>')).toEqual(['no · w'])
    expect(told('<p><a href="#">One</a> <a href="#">Two</a></p>')).toEqual(['One Two'])
  })

  test('a list and a text are told too, a row as one line', () => {
    const list = `<section data-state="default"><header><h1>Lucia</h1><p>Tonight, <strong>4</strong> people</p></header>
      <ul><li><span>Tagliatelle al ragù</span> <span>Marta</span><strong>€14.50</strong></li>
      <li><h2>Tiramisù</h2><p>Nobody <em>yet</em></p><button>Take it</button></li><li>Pay <strong>€5</strong> now</li><li><span>Bread<small>Jonas</small></span><b>€3</b></li></ul>
      <table><tr><th>Name</th><td>Ana</td></tr></table>
      <div class="total"><span>Total</span><span>€68.50</span></div><p>${'long '.repeat(60)}</p>
      <button>Split</button></section>`

    expect(outline(list, 'default')).toEqual([
      '# Lucia',
      'Tonight, 4 people',
      'Tagliatelle al ragù · Marta · €14.50',
      'Tiramisù · Nobody yet',
      '> Button: Take it',
      'Pay €5 now',
      'Bread · Jonas €3',
      'Name · Ana',
      'Total · €68.50',
      `${'long '.repeat(40).trimEnd()}…`,
      '> Button: Split',
    ])
  })

  test('nothing where the state or the page is missing', () => {
    expect(outline(PAGE, 'error')).toEqual([])
    expect(outline('', 'default')).toEqual([])
  })

  test('markup cut off or badly nested is read as far as it goes', () => {
    expect(outline('<section data-state=default><h1>Cut', 'default')).toEqual([
      '# Cut',
    ])
    expect(
      outline('<section data-state=default><h1>A</h2><button>B', 'default'),
    ).toContain('> Button: B')
  })
})
