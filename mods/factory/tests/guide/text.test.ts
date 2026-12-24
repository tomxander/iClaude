import { describe, expect, test } from 'claude-code/testing'

import { parseBrief } from '../../hooks/docs/brief'
import { standingText, stationPrompt } from '../../hooks/guide/text'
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

  test('a design made before is changed, not begun again', () => {
    expect(stationPrompt(atDesign(), '/work')).not.toMatch(/already a design/)
    expect(
      stationPrompt({ ...atDesign(), systemVersion: 2 }, '/work'),
    ).toMatch(/already a design, version 2/)
  })

  test('no text names the studio, which is not there yet', () => {
    for (const line of [atBrief(), designReady(), atBuild()]) {
      expect(at(line) + stationPrompt(line, '/work')).not.toContain('studio')
    }
  })
})
