import { describe, expect, test } from 'claude-code/testing'

import { variantNote, withoutNote } from '../../hooks/docs/variant-notes'

const head = (metas: string) =>
  `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n${metas}  <title>Split</title>\n</head>\n<body></body>\n</html>\n`

const BETS =
  '  <meta name="description" content="Bets on the total; gives up the list.">\n'
const PICK = '  <meta name="factory-pick" content="Quickest at the table">\n'

describe('what a variant says of itself', () => {
  test('its bet, and why it is the one to pick', () => {
    expect(variantNote(head(BETS + PICK))).toEqual({
      bets: 'Bets on the total; gives up the list.',
      pick: 'Quickest at the table',
    })
    expect(variantNote(head(BETS))).toEqual({
      bets: 'Bets on the total; gives up the list.',
    })
  })

  test('nothing where it says nothing', () => {
    expect(variantNote('')).toEqual({})
    expect(variantNote(head(''))).toEqual({})
    expect(variantNote(head('<meta name="description" content="  ">'))).toEqual({})
    expect(variantNote(head('<meta name="description">'))).toEqual({})
  })

  test('however its tag is written', () => {
    for (const meta of [
      "<META content='Bets on speed' NAME=Description />",
      '<meta\n  name="description"\n  content="Bets on speed"\n>',
    ]) {
      expect(variantNote(head(meta)), meta).toEqual({ bets: 'Bets on speed' })
    }
  })

  test('a > in it does not end it, and the first one counts', () => {
    expect(
      variantNote(
        head(
          '<meta name="description" content="Bets on a > b"><meta name="description" content="No">',
        ),
      ),
    ).toEqual({ bets: 'Bets on a > b' })
  })

  test('not from a comment, a style or a title', () => {
    for (const around of [
      `<!-- ${BETS} -->`,
      `<style>${BETS}</style>`,
      `<title>${BETS}</title>`,
    ]) {
      expect(variantNote(around), around).toEqual({})
    }
  })

  test('entities are read, and it is one line with nothing in it unseen', () => {
    expect(
      variantNote(
        head(
          '<meta name="description" content="Bets on\n  &quot;Pay&quot; &amp; &#8364;5 &mdash; it&rsquo;s&#8238; x">',
        ),
      ),
    ).toEqual({ bets: 'Bets on "Pay" & €5 — it’s\ufffd x' })
  })

  test('no more than 140 characters', () => {
    const { bets } = variantNote(
      head(`<meta name="description" content="${'y'.repeat(300)}">`),
    )

    expect(bets).toBe(`${'y'.repeat(139)}…`)
  })
})

describe('a variant that becomes the screen', () => {
  test('leaves its notes behind, and nothing else', () => {
    expect(withoutNote(head(BETS + PICK))).toBe(head(''))
    expect(withoutNote(head(''))).toBe(head(''))
  })

  test('only a tag of the page is one', () => {
    for (const html of [
      `<!-- ${BETS} -->`,
      `<style>${BETS}</style>`,
      `<title>${BETS}</title>`,
      '<scr<meta name="description" content="x">ipt>go()</script>',
    ]) {
      expect(withoutNote(html), html).toBe(html)
    }
  })
})
