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
      'Lists and the lines of names are narrow, and the person writes the names. A long one ends in three dots where there is no more room.',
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
  {
    rule: 'cut while typing',
    states: ['picked', 'hidden', 'heading', 'alike'],
    // A number of three digits or more.
    detail: /^(?=(\D*\d){3})\d+(\.\d+)?$/,
    isOpen: true,
    reason:
      'A number field is 62 px wide, and the sign for sending takes a part of it while someone types. A number of three digits or more is not whole then. It was not seen in the real app.',
  },
  {
    rule: 'taller than the start',
    states: ['alike'],
    columns: [72, 110],
    isTyping: false,
    most: 22,
    isOpen: true,
    reason:
      'Beside the chat, a part with others like it has one more line in the panel (all alike, or only this one). The page then scrolls by about one line.',
  },
  {
    rule: 'moved screen',
    states: ['check', 'mark'],
    columns: [72],
    cells: [7],
    detail: /^171,370 to 171,377$/,
    isOpen: true,
    reason:
      'In the narrowest letters the screen shows 7 px more of its foot in Check than in Design. Its width stays.',
  },
  {
    rule: 'screens too close',
    states: ['all'],
    columns: [50],
    cells: [7],
    detail: /^14( 14)*$/,
    isOpen: true,
    reason: 'In See all in the narrowest window the space is 14 px and not 15.',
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
