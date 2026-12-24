import { describe, expect, test } from 'claude-code/testing'

import { refusalFor } from '../../hooks/guard/paths'
import type { Damage, Kept } from '../../hooks/line/keep'
import { atBrief, atBuild, atDesign } from '../fixtures/lines'

const ROOT = '/work'

const NONE: Kept = { kind: 'none', version: 0 }
const DAMAGED: Kept = { kind: 'damaged', what: 'file', version: 0 }
const BRIEF: Kept = { kind: 'line', line: atBrief(), version: 1 }
const DESIGN: Kept = { kind: 'line', line: atDesign(), version: 1 }
const BUILD: Kept = { kind: 'line', line: atBuild(), version: 1 }

const AT_BRIEF =
  'The factory line is at Brief. App code starts once the person approves the brief and then the design, each with /factory approve. Until then, write only under .factory/.'
const AT_DESIGN =
  'The factory line is at Design. App code starts once the person approves the design with /factory approve. Until then, write only under .factory/.'
const UNREADABLE =
  "The factory line's file .factory/line.json can't be read, so app code stays blocked. Restore it from git, or ask the person to run /factory end."
const BRIEF_FROZEN =
  'The brief is approved and frozen. The person can reopen it with /factory back brief.'
const DESIGN_FROZEN =
  'The design is approved and frozen. The person can reopen it with /factory back design.'

const refusal = (path: string, kept: Kept, cwd = ROOT) =>
  refusalFor(path, cwd, ROOT, kept)

describe('paths', () => {
  test('at Design, app files are refused however they are spelled', () => {
    for (const path of [
      'src/app.tsx',
      '/work/src/app.tsx',
      './src/../src/app.tsx',
      '.factory/../src/app.tsx',
      '/work/.factory/design/../../src/app.tsx',
      '../work/src/app.tsx',
      '.factory-notes/a.md',
      '.factory',
      'package.json',
    ]) {
      expect(refusal(path, DESIGN), path).toBe(AT_DESIGN)
    }
  })

  test('at Design, what is under .factory/ passes', () => {
    for (const path of [
      '.factory/design/flows.md',
      '/work/.factory/design/screens/home.html',
      '/work/src/../.factory/notes.md',
    ]) {
      expect(refusal(path, DESIGN), path).toBe(undefined)
    }
  })

  test('at Brief, the message says what is true there', () => {
    expect(refusal('src/app.tsx', BRIEF)).toBe(AT_BRIEF)
  })

  test('the brief is writable at Brief and frozen from Design on', () => {
    expect(refusal('.factory/brief.md', BRIEF)).toBe(undefined)
    expect(refusal('.factory/brief.md', DESIGN)).toBe(BRIEF_FROZEN)
    expect(refusal('.factory/brief.md', BUILD)).toBe(BRIEF_FROZEN)
  })

  test('at Build, app files pass and the design is frozen', () => {
    expect(refusal('src/app.tsx', BUILD)).toBe(undefined)
    expect(refusal('.factory/notes.md', BUILD)).toBe(undefined)
    expect(refusal('.factory/design-notes.md', BUILD)).toBe(undefined)
    expect(refusal('.factory/design/flows.md', BUILD)).toBe(DESIGN_FROZEN)
    expect(refusal('src/../.factory/design/flows.md', BUILD)).toBe(DESIGN_FROZEN)
  })

  test('line.json is refused at every station and when damaged', () => {
    for (const kept of [BRIEF, DESIGN, BUILD]) {
      expect(refusal('.factory/line.json', kept)).toMatch(
        /Only the factory moves the line/,
      )
    }
    expect(refusal('.factory/line.json', DAMAGED)).toBe(UNREADABLE)
  })

  test('protected names are refused in any case', () => {
    expect(refusal('.Factory/LINE.json', BUILD)).toMatch(/Only the factory/)
    expect(refusal('.factory/Brief.md', DESIGN)).toBe(BRIEF_FROZEN)
    expect(refusal('.FACTORY/Design/flows.md', BUILD)).toBe(DESIGN_FROZEN)
  })

  test('a damaged line blocks app files and leaves .factory/ open', () => {
    expect(refusal('src/app.tsx', DAMAGED)).toBe(UNREADABLE)
    expect(refusal('.factory/notes.md', DAMAGED)).toBe(undefined)
  })

  test('without a line every path passes', () => {
    for (const path of ['src/app.tsx', '.factory/line.json', '.factory/brief.md']) {
      expect(refusal(path, NONE), path).toBe(undefined)
    }
  })

  test('a path outside the project passes', () => {
    for (const path of ['/tmp/a.ts', '../other/a.ts', '/work-two/a.ts']) {
      expect(refusal(path, DESIGN), path).toBe(undefined)
    }
  })

  test('a relative path is read from the working directory', () => {
    expect(refusal('flows.md', DESIGN, '/work/.factory/design')).toBe(undefined)
    expect(refusal('../../src/a.ts', DESIGN, '/work/.factory/design')).toBe(
      AT_DESIGN,
    )
    expect(refusal('work/src/a.ts', DESIGN, '/')).toBe(AT_DESIGN)
  })

  test('a Windows project is guarded by either separator', () => {
    const at = (path: string, kept: Kept) =>
      refusalFor(path, 'C:\\work', 'C:\\work', kept)

    expect(at('.factory\\design\\flows.md', DESIGN)).toBe(undefined)
    expect(at('C:/work/.factory/design/flows.md', DESIGN)).toBe(undefined)
    for (const path of [
      'src\\app.ts',
      'C:\\work\\src\\app.ts',
      'c:\\work\\src\\app.ts',
      '\\work\\src\\app.ts',
      '/c/work/src/app.ts',
      '.factory\\..\\src\\app.ts',
    ]) {
      expect(at(path, DESIGN), path).toBe(AT_DESIGN)
    }
    expect(at('.factory\\line.json', BUILD)).toMatch(/Only the factory/)
    expect(at('D:\\other\\app.ts', DESIGN)).toBe(undefined)
  })

  test('each kind of damage names a way out that works', () => {
    const why = (what: Damage) =>
      refusal('src/a.ts', { kind: 'damaged', what, version: 0 })

    expect(why('record')).toMatch(/run \/factory end/)
    expect(why('store')).toMatch(/Try again/)
    expect(why('store')).not.toMatch(/factory end/)
    expect(why('place')).toMatch(/ExitWorktree/)
    expect(why('approved')).toMatch(/Try again, or .* \/factory end/)
  })

  test('in a worktree both copies are guarded and one .factory/ is right', () => {
    const copy = '/work/.claude/worktrees/one'
    const at = (path: string, kept: Kept) =>
      refusalFor(path, copy, copy, kept, ROOT)

    expect(at('src/a.ts', DESIGN)).toBe(AT_DESIGN)
    expect(at('/work/src/a.ts', DESIGN)).toBe(AT_DESIGN)
    expect(at('/work/.factory/design/flows.md', DESIGN)).toBe(undefined)
    expect(at('.factory/design/flows.md', DESIGN)).toBe(
      "The factory's files are in /work/.factory/. Write /work/.factory/design/flows.md instead. If this session may not write there, leave the worktree first with ExitWorktree.",
    )
    expect(at('.factory/brief.md', DESIGN)).toMatch(/brief is approved and frozen/)
    expect(at('.factory/line.json', DESIGN)).toMatch(/Only the factory/)
    expect(at('src/a.ts', BUILD)).toBe(undefined)
    expect(at('.factory/design/flows.md', BUILD)).toBe(DESIGN_FROZEN)
    expect(at('/work/.factory/design/flows.md', BUILD)).toBe(DESIGN_FROZEN)
  })

  test('elsewhere a backslash hides neither a protected name nor an escape', () => {
    expect(refusal('.factory\\line.json', BUILD)).toMatch(/Only the factory/)
    expect(refusal('.factory\\design\\flows.md', BUILD)).toBe(DESIGN_FROZEN)
    // One name to this disk, `a\b`, so two steps up is the project itself.
    expect(refusal('.factory/a\\b/../../src/app.ts', DESIGN)).toBe(AT_DESIGN)
  })
})
