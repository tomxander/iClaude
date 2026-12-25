// Findings that do not count as wrong, each with its reason. They are still
// told, under a heading of their own. Keep one as narrow as it can be. With
// `isOpen` it is a flaw that nobody has mended yet: take it out once it is.
//
// `rule` is needed. `apps`, `states`, `columns`, `cells`, `isTyping` and
// `detail` (a pattern) narrow it down; what is left out holds for all. With
// `most`, a finding whose first number is larger is not allowed.

export const KNOWN = [
  {
    rule: 'shortened',
    reason:
      'Lists and the lines of names are narrow, and the person writes the names. A long one ends in three dots where there is no more room. So does the first line of a finding that is not looked at: a press on it tells the rest.',
  },
  {
    rule: 'taller than the start',
    isTyping: true,
    most: 42,
    reason:
      'The tool draws all fields and buttons as large as the one in use, and the app only that one. So the page is a little too high here.',
  },
  {
    rule: 'start taller than the window',
    isTyping: true,
    most: 945,
    reason:
      'The tool draws all fields and buttons as large as the one in use, and the app only that one.',
  },
]

const holds = (known, finding) =>
  known.rule === finding.rule &&
  (known.apps?.includes(finding.app) ?? true) &&
  (known.states?.includes(finding.state) ?? true) &&
  (known.columns?.includes(finding.columns) ?? true) &&
  (known.cells?.includes(finding.cell) ?? true) &&
  (known.isTyping === undefined || known.isTyping === finding.isTyping) &&
  (known.detail?.test(finding.detail) ?? true) &&
  (known.most === undefined || parseFloat(finding.detail) <= known.most)

/** The reason a finding does not count, and whether it is a flaw all the same. */
export function reasonFor(finding) {
  const known = KNOWN.find(each => holds(each, finding))

  return known && { reason: known.reason, isOpen: known.isOpen === true }
}
