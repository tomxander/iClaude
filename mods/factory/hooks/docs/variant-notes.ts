import { unescaped } from '../browser/clean'
import { oneLine } from '../guide/unseen'

/** The most of a note there is room for beside a picture. */
const LONGEST = 140

/** The names of the metas a variant tells of itself with. */
const BETS = 'description'
const PICK = 'factory-pick'

/**
 * A `<meta>` right after another tag, with the blanks up to the next one; or
 * what holds text that only looks like one, which is passed over.
 */
const METAS =
  /<!--[\s\S]*?(?:-->|$)|<(style|svg|title|textarea|script)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)|<meta(?<=>\s*<meta)(?=[\s/])((?:[^>"']|"[^"]*"|'[^']*')*)>(?:\s+(?=<))?/gi

/** What an attribute of a tag holds, as it reads. */
function valueOf(attributes: string, asked: string): string {
  for (const [, name, double, single, bare] of attributes.matchAll(
    /([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g,
  )) {
    if (name!.toLowerCase() === asked) {
      return unescaped(double ?? single ?? bare ?? '')
    }
  }

  return ''
}

const nameOf = (attributes: string) =>
  valueOf(attributes, 'name').trim().toLowerCase()

/** What a variant bets on, and why it is the one to pick, where it says so. */
export function variantNote(html: string): { bets?: string; pick?: string } {
  const said = (name: string) => {
    for (const [, , attributes] of html.matchAll(METAS)) {
      if (attributes !== undefined && nameOf(attributes) === name) {
        return oneLine(valueOf(attributes, 'content'), LONGEST)
      }
    }

    return ''
  }
  const bets = said(BETS)
  const pick = said(PICK)

  return { ...(bets && { bets }), ...(pick && { pick }) }
}

/** The variant without these notes, which are nothing of a screen's. */
export const withoutNote = (html: string): string =>
  html.replace(METAS, (whole, _tag, attributes?: string) =>
    attributes !== undefined && [BETS, PICK].includes(nameOf(attributes))
      ? ''
      : whole,
  )
