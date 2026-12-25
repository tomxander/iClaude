import { describe, expect, test } from 'claude-code/testing'

import { activeIn } from '../../hooks/checks/active'

const one = (html: string) => {
  const found = activeIn(html)

  expect(found).toHaveLength(1)

  return found[0]!
}

describe('active', () => {
  test('a script, however it is spelled', () => {
    for (const html of [
      '<script>alert(1)</script>',
      '<SCRIPT SRC="https://x.example/x.js"></SCRIPT>',
      '<script\n  type="module">import "./x.js"</script>',
      '<script/src=x.js>',
      '<p>text</p><script',
      '<svg><script href="x.js"/></svg>',
      '<sCrIpT\t>x</sCrIpT >',
    ]) {
      expect(one(html)).toBe(
        'has a <script> element. A mockup runs no code: take it out, and show each look as its own <section data-state>. It counts in a comment, a field or an attribute too: write &lt;script&gt; there.',
      )
    }
  })

  test('a script that a comment, a style or a field seems to hide', () => {
    for (const html of [
      '<style>/* <!-- */</style><script>evil()</script><!-- -->',
      '<!--><script>evil()</script>-->',
      '<!---><script>evil()</script>-->',
      '<!-- a --!><script>evil()</script>',
      '<textarea></textarea><script>evil()</script>',
      '<title><script>evil()</script></title>',
      '<svg><title><script>evil()</script></title></svg>',
    ]) {
      expect(activeIn(html).join('\n')).toMatch(/has a <script> element/)
    }
  })

  test('an attribute that runs code, on any element', () => {
    expect(one('<body onload="go()">')).toBe(
      'has the attribute onload on <body>. A browser runs what an attribute beginning with "on" holds, and a mockup runs no code: take it out, or name it otherwise.',
    )
    expect(one('<img src=x ONERROR=alert(1)>')).toMatch(/^has the attribute onerror on <img>/)
    expect(one('<a href="#"\n\tonclick = \'go()\'>x</a>')).toMatch(
      /^has the attribute onclick on <a>/,
    )
    expect(one('<svg onload="go()"><circle r="4"/></svg>')).toMatch(
      /^has the attribute onload on <svg>/,
    )
    expect(
      one('<svg><animate onbegin="go()" attributeName="x"/></svg>'),
    ).toMatch(/^has the attribute onbegin on <animate>/)
    expect(one('<input autofocus onfocus=go()>')).toMatch(
      /^has the attribute onfocus on <input>/,
    )
    expect(one('<details ontoggle="go()" open>')).toMatch(
      /^has the attribute ontoggle on <details>/,
    )
    expect(one('<p title="a > b" onclick="go()">')).toMatch(
      /^has the attribute onclick on <p>/,
    )
    expect(one('<p/onclick="go()">')).toMatch(/^has the attribute onclick on <p>/)
  })

  test('an attribute past a value that holds a tag, in a drawing and out', () => {
    expect(
      activeIn('<svg><style><a title="</style>" onclick="go()"></svg>').join(),
    ).toMatch(/has the attribute onclick on <a>/)
    expect(
      activeIn(
        `<svg><div><style>x{content:"<a b='"}</style><img src=x onerror=go()><p title="'">`,
      ).join(),
    ).toMatch(/has the attribute onerror on <img>/)
  })

  test('an address that is code, entities and odd spacing included', () => {
    const told =
      'has a "javascript:" address in href on <a>. Link to "#" or to another screen\'s file instead.'

    for (const href of [
      'javascript:alert(1)',
      'JavaScript:alert(1)',
      ' \n javascript:alert(1)',
      'java\tscript:alert(1)',
      'java&#x0A;script:alert(1)',
      '&#106;avascript:alert(1)',
      '&#x6A;avascript&colon;alert(1)',
      '&#106avascript:alert(1)',
      'javascript&#58;alert(1)',
      '&Tab;javascript:alert(1)',
      '\u0001javascript:alert(1)',
    ]) {
      expect(one(`<a href="${href}">x</a>`)).toBe(told)
    }

    expect(one('<a href=javascript:alert(1)>x</a>')).toBe(told)
    expect(one("<form action='javascript:go()'>")).toMatch(
      /in action on <form>/,
    )
    expect(one('<button formaction="javascript:go()">')).toMatch(
      /in formaction on <button>/,
    )
    expect(
      one('<svg><a xlink:href="javascript:go()"><text>x</text></a></svg>'),
    ).toMatch(/in xlink:href on <a>/)
    expect(
      one('<svg><set attributeName="href" to="javascript:go()"/></svg>'),
    ).toMatch(/in to on <set>/)
    expect(
      one('<svg><animate attributeName="href" values="#;javascript:go()"/></svg>'),
    ).toMatch(/in values on <animate>/)
  })

  test('another page inside it, or one it moves on to', () => {
    expect(one('<iframe src="other.html"></iframe>')).toBe(
      'has an <iframe> element. A mockup is one page with nothing embedded: draw what it shows in the page itself. It counts in a comment, a field or an attribute too: write &lt;iframe&gt; there.',
    )
    expect(activeIn('<iframe srcdoc="<p>hi</p>"></iframe>')).toEqual([
      'has an <iframe> element. A mockup is one page with nothing embedded: draw what it shows in the page itself. It counts in a comment, a field or an attribute too: write &lt;iframe&gt; there.',
      'sets srcdoc on <iframe>, which holds another page: take the attribute out.',
    ])
    expect(one('<object data="x.svg"></object>')).toMatch(
      /^has an <object> element/,
    )
    expect(one('<EMBED src="x.svg">')).toMatch(/^has an <embed> element/)
    expect(one('<base href="https://x.example/">')).toBe(
      'has a <base> element, which changes where every link and file of the page leads: take it out. It counts in a comment, a field or an attribute too: write &lt;base&gt; there.',
    )
    expect(one('<meta http-equiv="refresh" content="0;url=x.html">')).toBe(
      'has <meta http-equiv="refresh">, which moves the page on by itself: take it out.',
    )
    expect(one('<meta content="0;url=x" HTTP-EQUIV = Refresh>')).toMatch(
      /^has <meta http-equiv="refresh">/,
    )
    expect(one('<noscript><p>x</p></noscript>')).toBe(
      'has a <noscript> element, which a browser reads otherwise than the factory does: take it out. It counts in a comment, a field or an attribute too: write &lt;noscript&gt; there.',
    )
    expect(one('<svg><![CDATA[ <a onclick="x"> ]]></svg>')).toBe(
      'has "<![CDATA[", which a browser reads otherwise than the factory does: write the drawing without it.',
    )
  })

  test('each thing once', () => {
    expect(
      activeIn(
        '<script>a</script><script>b</script><p onclick="a"></p><p onclick="b"></p><b onclick="c">',
      ),
    ).toEqual([
      'has a <script> element. A mockup runs no code: take it out, and show each look as its own <section data-state>. It counts in a comment, a field or an attribute too: write &lt;script&gt; there.',
      'has the attribute onclick on <p>. A browser runs what an attribute beginning with "on" holds, and a mockup runs no code: take it out, or name it otherwise.',
      'has the attribute onclick on <b>. A browser runs what an attribute beginning with "on" holds, and a mockup runs no code: take it out, or name it otherwise.',
    ])
  })

  test('plain text that only mentions such a word', () => {
    for (const html of [
      '<p>Write a script for the play, then set onclick = "x" and onload="y".</p>',
      '<p>Type javascript:void(0) in the bar. A &lt;script&gt; tag &lt;iframe&gt;.</p>',
      '<p>if a < script and b > c, on error = retry</p>',
      '<h1>Scripts</h1><p class="script onclick">The base of the object embeds meta.</p>',
      '<label>Description<textarea placeholder="e.g. onclick=go()">onion = 3</textarea></label>',
      '<title>Manuscript | on=off</title>',
      '<a href="javascript-guide.html" title="javascript: the good parts">About javascript: urls</a>',
      '<img src="scripts.svg" alt="onerror=1 javascript:x">',
      '<input value="javascript:alert(1)" placeholder="onclick=x">',
      '<!-- the timer is drawn stopped: onclick="start()" comes with the app -->',
      '<p title="set onclick=go() here">x</p>',
      '<style>.on{color:var(--color-ink)} [data-on="1"]{gap:0} @media only screen and (min-width: 60em){.a>.b{margin:0}}</style>',
      '<svg viewBox="0 0 4 4"><title>On/off</title><style>.s{fill:none}</style><path class="s" d="M0 0h4"/></svg>',
      '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="content-type" content="text/html">',
      '<a href="#">top</a><a href="recipe.html">next</a><a href="https://example.com/?q=javascript:">out</a>',
      '<button type="button" once>Go</button><my-script></my-script><scripted></scripted>',
    ]) {
      expect(activeIn(html)).toEqual([])
    }
  })

  test('one that is only named is refused too, in words that lead to where it is', () => {
    const told = (name: string) =>
      new RegExp(`It counts in a comment, a field or an attribute too: write &lt;${name}&gt; there\\.$`)

    expect(one('<style>/* no <iframe> here */</style>')).toMatch(told('iframe'))
    expect(one('<textarea readonly><embed src="x"></textarea>')).toMatch(told('embed'))
    expect(one('<abbr title="uses <object> tags">x</abbr>')).toMatch(told('object'))
    expect(one('<!-- <script> -->')).toMatch(told('script'))
    // An attribute of the page's own that begins so is not said to be code.
    expect(one('<p only="x">')).toBe(
      'has the attribute only on <p>. A browser runs what an attribute beginning with "on" holds, and a mockup runs no code: take it out, or name it otherwise.',
    )
  })

  test('data attributes', () => {
    expect(
      activeIn(
        '<section data-state="default" data-onclick="go()" data-on="1" data-script="x" data-href="javascript:x" data-srcdoc="y">',
      ),
    ).toEqual([])
  })

  test('a page as the designer writes one', () => {
    expect(
      activeIn(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Recipe box</title>
<link rel="stylesheet" href="../tokens.css">
<style>
  /* One column on a phone; the list beside the card from 60em on. */
  body { margin: 0; font: var(--text-body)/1.5 var(--font-body); color: var(--color-ink); }
  .card::before { content: "<"; }
  @media (min-width: 60em) { main { display: grid; grid-template-columns: 1fr 2fr; } }
</style>
</head>
<body>
<section data-state="default">
  <header><h1>Recipe box</h1><a class="btn" href="edit-recipe.html">Add a card</a></header>
  <form><label for="q">Find</label><input id="q" type="search" placeholder="Soup, on toast…"></form>
  <ul><li><a href="recipe.html"><svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v16H4z" fill="none" stroke="currentColor"/></svg> Grandma's soup</a></li></ul>
  <details><summary>Only on Sundays</summary><p>3 cards</p></details>
</section>
<section data-state="empty"><p>No cards yet.</p><button type="button" disabled>Cook</button></section>
<section data-state="loading"><p aria-busy="true">Opening the box…</p></section>
<section data-state="error"><p role="alert">The box could not be opened.</p><a href="#">Try again</a></section>
</body>
</html>`),
    ).toEqual([])
  })
})
