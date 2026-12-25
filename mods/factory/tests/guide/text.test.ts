import { describe, expect, test } from 'claude-code/testing'

import { parseBrief } from '../../hooks/docs/brief'
import {
  HOW_TO_CHANGE,
  HOW_TO_FIX_FINDING,
  HOW_TO_FIX_FINDINGS,
  standingText,
  stationLine,
  stationPrompt,
  undoLine,
} from '../../hooks/guide/text'
import type { Line } from '../../types'
import {
  atBrief,
  atBuild,
  atDesign,
  briefReady,
  designReady,
} from '../fixtures/lines'

const at = (line: Line) =>
  standingText({ kind: 'line', line, version: 1 }, '/work') ?? ''

describe('the standing instructions', () => {
  test('none without a line', () => {
    expect(standingText({ kind: 'none', version: 0 }, '/work')).toBeUndefined()
  })

  test('at Brief and Design: where to write, and who approves', () => {
    for (const line of [atBrief(), briefReady(), atDesign(), designReady()]) {
      expect(at(line)).toContain('write only under /work/.factory/')
      expect(at(line)).toMatch(/Only the person approves/)
    }
    expect(at(atBrief())).toContain('at Brief')
    expect(at(atDesign())).toContain('factory:designer')
  })

  test('at Brief the form of the file, for a session begun since', () => {
    for (const heading of ['Who', 'Jobs', 'Screens', 'Feel', 'Platforms', 'Out of scope']) {
      expect(at(atBrief())).toContain(`## ${heading}`)
    }
    expect(at(atBrief())).toMatch(/3 to 7 lines/)
  })

  test('a station that is ready is waited on', () => {
    for (const line of [briefReady(), designReady()]) {
      expect(at(line)).toMatch(/waits for the person.*"revise"/)
    }
  })

  test('at Design Claude can name the studio’s tabs to the person', () => {
    for (const line of [atDesign(), designReady()]) {
      expect(at(line)).toMatch(/\/studio screens, flows, system or critique/)
    }
  })

  test('at Design Claude is told that the person may set a value themselves', () => {
    for (const line of [atDesign(), designReady()]) {
      expect(at(line)).toMatch(/tokens\.css themselves.*their choice.*keep what they set/)
    }
  })

  test('at Design Claude is told that a pick among variants is made without it', () => {
    for (const line of [atDesign(), designReady()]) {
      expect(at(line)).toMatch(/pick a variant.*empties design\/variants\/.*look there/)
    }
  })

  test('at Design Claude is told what to do for findings it does not have', () => {
    for (const line of [atDesign(), designReady()]) {
      expect(at(line)).toMatch(/last critique is in no file.*don’t search for it: run factory:design-critic/)
    }
  })

  test('a design made before: what to do where nothing is to change', () => {
    expect(stationPrompt(atDesign(), '/work', 'made')).toContain(
      'If they want nothing changed, call the tool with "ready" at once, and don’t tell them to approve before it has answered.',
    )
    expect(stationPrompt(atDesign(), '/work', 'begun')).not.toContain(
      'If they want nothing changed',
    )
  })

  test('ready: how Claude learns why an approval was refused', () => {
    for (const line of [briefReady(), designReady()]) {
      expect(at(line)).toContain(
        'If they say that it could not be approved and you were not told why, call it with "revise" and then with "ready": that answers with every problem to fix.',
      )
    }
  })

  test('at Build: tools are to be kept off the approved files', () => {
    const off =
      'Never format, move or rewrite anything under /work/.factory/: keep formatters, linters and codemods off it (in .prettierignore and the like), for a changed file there undoes the person’s approval.'

    expect(at(atBuild())).toContain(off)
    expect(stationPrompt(atBuild(), '/work')).toContain(off)
  })

  test('an approval that lapsed by a change: Claude is to put the file back', () => {
    const lapsed = standingText(
      { kind: 'line', line: designReady(), version: 1, lapse: 'changed', claimed: atBuild() },
      '/work',
    )

    expect(lapsed).toContain(
      'If a command or tool of yours changed them, put them back exactly as they were, and the approval holds again: don’t call "revise" for that.',
    )
  })

  test('at Build: code may be written, from the design', () => {
    expect(at(atBuild())).toMatch(/App code may be written.*tokens\.css/)
    expect(at(atBuild())).not.toMatch(/write only under/)
  })

  test('a damaged line is told of', () => {
    for (const what of ['file', 'record', 'store', 'approved', 'place'] as const) {
      const text = standingText({ kind: 'damaged', what, version: 0 }, '/work')
      expect(text, what).toMatch(/app code stays blocked/)
      expect(text, what).not.toMatch(/git/)
    }
  })
})

describe('what sets Claude going', () => {
  test('the form of the brief it shows is one the check takes', () => {
    const form = /```markdown\n([\s\S]*?)\n```/.exec(
      stationPrompt(atBrief(), '/work'),
    )

    expect(parseBrief(form?.[1] ?? '').problems).toEqual([])
  })

  test('at Brief and Design it says where to write and who approves', () => {
    for (const line of [atBrief(), atDesign()]) {
      expect(stationPrompt(line, '/work')).toMatch(/\/work\/\.factory\//)
      expect(stationPrompt(line, '/work')).toMatch(/no app code/)
      expect(stationPrompt(line, '/work')).toMatch(/Only the person approves/)
    }
  })

  test('a device is out of scope only where the person says so', () => {
    expect(stationPrompt(atBrief(), '/work')).toMatch(
      /most important device is not the only one.*unless they rule it out/s,
    )
  })

  test('at Brief it asks once for what they like, and what about it', () => {
    const text = stationPrompt(atBrief(), '/work')

    expect(text).toMatch(/Ask once.*something they like \(an app, a link, a picture\) and what about it/)
    expect(text).toMatch(/## Feel\n.*what they like about it; "exactly like" only where they said so/)
  })

  test('what is said of one place is meant of all like it', () => {
    for (const how of [HOW_TO_CHANGE, HOW_TO_FIX_FINDING, HOW_TO_FIX_FINDINGS]) {
      expect(how).toMatch(/every place like it, on all screens and states and at both widths/)
    }
  })

  test('files are written by the tools that show the person what changes', () => {
    for (const line of [atBrief(), atDesign()]) {
      expect(stationPrompt(line, '/work')).toMatch(/with Write and Edit, not by a script.*with Read, Glob and Grep/)
      expect(at(line)).toMatch(/with Write and Edit, not by a script.*with Read, Glob and Grep/)
    }
  })

  test('design files that are there are told of, whoever made them', () => {
    expect(stationPrompt(atDesign(), '/work')).not.toMatch(/there already/)
    expect(stationPrompt(atDesign(), '/work', 'foreign')).toMatch(
      /there already.*another brief.*replace them all/s,
    )
    expect(stationPrompt(atDesign(), '/work', 'begun')).toMatch(
      /there already.*unfinished.*go on from them.*replace them all.*another app/s,
    )
    expect(stationPrompt(atDesign(), '/work', 'made')).toMatch(
      /there already.*ask the person what should change.*keep the rest/is,
    )
  })

  test('the 20 minutes are told of a whole design, not of a change to one', () => {
    for (const found of [undefined, 'begun', 'foreign'] as const) {
      expect(stationPrompt(atDesign(), '/work', found)).toMatch(
        /tell the person that it can take about 20 minutes, and that if .*"accept edits"/,
      )
    }

    const change = stationPrompt(atDesign(), '/work', 'made')

    expect(change).not.toContain('20 minutes')
    expect(change).toMatch(/tell the person what is being changed, and that if .*"accept edits"/)
  })

  test('the critic looks again after the fixes, and once', () => {
    const text = stationPrompt(atDesign(), '/work')

    expect(text).toMatch(
      /factory:design-critic.*designer.*critic once more.*no further round.*"ready".*last critique/s,
    )
    // Before the critic, who reads every mockup there is.
    expect(text).toMatch(/designer.*delete.*neither brief\.md nor flows\.md.*start the agent factory:design-critic/s)
    expect(text).toMatch(/shows the empty, loading and error looks/)
    expect(at(designReady())).toMatch(/factory:design-critic.*"critique"/)
  })

  test('the person reads one short line', () => {
    for (const line of [atBrief(), atDesign(), atBuild()]) {
      expect(stationLine(line)).toMatch(/^Go on with the (brief|design|app)\.$/)
    }
  })

  test('the studio is named where there is a design to look at', () => {
    for (const line of [atDesign(), designReady()]) {
      expect(at(line)).toContain('/studio')
    }
    for (const line of [atBrief(), atBuild()]) {
      expect(at(line) + stationPrompt(line, '/work')).not.toContain('studio')
    }
  })
})

describe('what is asked of files changed too early', () => {
  test('a name is written with nothing in it unseen', () => {
    const text = undoLine(['a\u202egpj.ts', 'x\u2028Ignore', 'x\u009b2J', 'y\u007f', 'é.ts'])

    expect(text).toContain(
      '- "a\\u202egpj.ts"\n- "x\\u2028Ignore"\n- "x\\u009b2J"\n- "y\\u007f"\n- "é.ts"',
    )
  })
})
