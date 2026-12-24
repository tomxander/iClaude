import { describe, expect, test } from 'claude-code/testing'

import { outline } from '../../hooks/browser/outline'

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
      '## Who & what',
      'Total: 84.20',
      'Name: Ana',
      'Paid: yes',
      'Tip: 12%',
      'Note: Thanks',
      '[Close]',
      '[Save the split]',
      '[Send]',
    ])
    expect(outline(PAGE, 'empty')).toEqual(['# Nobody yet'])
  })

  test('a label around its field is only its own words', () => {
    expect(
      outline(
        '<section data-state="default"><label>Tip <select><option>10%</option><option selected>12%</option></select></label><label>Note <textarea>Thanks</textarea></label><label><button>Go</button> Send</label></section>',
        'default',
      ),
    ).toEqual(['Tip: 12%', 'Note: Thanks', '[Go]'])
  })

  test('words set apart by tags alone are apart, and a mark stays at its word', () => {
    expect(
      outline(
        '<section data-state="default"><label><input type="checkbox"><span>Tiramisù ×2<small>Nobody yet</small></span><strong>€13.00</strong></label><h1>Pay <strong>€5</strong>, <em>n</em>ow</h1></section>',
        'default',
      ),
    ).toEqual(['Tiramisù ×2 Nobody yet €13.00: no', '# Pay €5, now'])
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
    ).toContain('[B]')
  })
})
