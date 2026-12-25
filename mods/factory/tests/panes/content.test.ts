import { describe, expect, test } from 'claude-code/testing'

import { contentOf, rowsOfLine } from '../../hooks/panes/content'
import type { Shown } from '../../hooks/panes/content'
import { markOf } from '../../hooks/panes/press'
import type { Going, Line, Pressed } from '../../types'
import { atBrief, atBuild, atDesign, designReady } from '../fixtures/lines'

const shownOf = (line: Line, more: Partial<Shown> = {}): Shown => ({
  kept: { kind: 'line', line, version: 1 },
  screens: 3,
  strays: { paths: [], isWatchOff: false },
  unchecked: undefined,
  pressed: undefined,
  isRunning: false,
  going: undefined,
  judging: undefined,
  isOwnTry: false,
  isElsewhere: false,
  undecided: [],
  ...more,
})

const answered = (line: Line, answer: Partial<Pressed['answer'] & object>) =>
  ({
    answer: { is: 'done', text: '', mark: markOf(line), turn: 0, ...answer },
  }) as Pressed

const going = (more: Partial<Going>): Going => ({
  id: 'g',
  what: 'station',
  station: 'design',
  typed: 'go on',
  is: 'begun',
  turn: 0,
  ...more,
})

const WISH = {
  what: 'your change to home',
  doing: 'Claude is changing home',
  sent: 'Change the home screen',
}

const ANSWER_IT = 'If Claude asks you something, answer it.'
const WAITS = `${ANSWER_IT} It tells you when to look again.`

const texts = (shown: Shown, isShort = false, studio?: { hasField: boolean }) =>
  contentOf(shown, isShort, studio)
    .body.flat()
    .map(({ text }) => text)

const made = (): Line => ({ ...atDesign(), systemVersion: 1 })

describe('content', () => {
  describe('while Claude is at work, its question is not to be missed', () => {
    test('on a change the person asked for', () => {
      const shown = shownOf(made(), {
        isRunning: true,
        going: going({ what: 'wish', wish: WISH }),
      })

      for (const studio of [undefined, { hasField: false }]) {
        for (const isShort of [false, true]) {
          const content = contentOf(shown, isShort, studio)

          expect(content.heading).toBe('Claude is changing home')
          expect(content.body[0]).toEqual([{ text: WAITS }])
        }
      }
    })

    test('on a fix', () => {
      const line = designReady()
      const shown = shownOf(line, {
        isRunning: true,
        pressed: answered(line, { is: 'fixing', text: 'Fix this' }),
      })

      expect(contentOf(shown, false).heading).toBe('Claude is fixing the design')
      expect(texts(shown)).toEqual([WAITS])
      expect(texts(shown, true, { hasField: false })).toEqual([WAITS])
    })

    test('on what a button of the studio asked', () => {
      const line = made()
      const shown = shownOf(line, {
        isRunning: true,
        pressed: answered(line, { is: 'asked', text: 'Claude is making 3 variants of home' }),
      })

      expect(contentOf(shown, false).heading).toBe(
        'Claude is making 3 variants of home',
      )
      expect(texts(shown)).toEqual([WAITS])
    })

    test('while it undoes what it wrote too early', () => {
      const line = designReady()
      const shown = shownOf(line, {
        isRunning: true,
        strays: { paths: ['src/a.ts'], isWatchOff: false },
        pressed: answered(line, { is: 'undoing', text: 'Undo' }),
      })

      expect(contentOf(shown, false).heading).toBe('Claude is undoing its changes')
      expect(texts(shown)).toContain(ANSWER_IT)
    })

    test('at Build, where each file may be asked about', () => {
      expect(texts(shownOf(atBuild(), { isRunning: true }))).toContain(ANSWER_IT)
      expect(
        texts(
          shownOf(atBuild(), {
            going: going({ station: 'build', is: 'asked' }),
          }),
        ),
      ).toContain(ANSWER_IT)
      // With nothing running there is nobody to ask anything.
      expect(texts(shownOf(atBuild()))).not.toContain(ANSWER_IT)
    })

    test('in the studio, at a design at work', () => {
      expect(
        texts(shownOf(made(), { isRunning: true }), false, { hasField: true }),
      ).toContain(ANSWER_IT)
      expect(
        texts(shownOf(made(), { isRunning: true }), true, { hasField: true }),
      ).toContain(ANSWER_IT)
    })
  })

  describe('a design reopened with nothing to change', () => {
    test('the line pane has the way back to ready, by a button and in words', () => {
      const content = contentOf(shownOf(made()), false)

      expect(content.heading).toBe('The design is not finished yet')
      expect(content.buttons).toEqual([
        { press: 'check', label: 'Have Claude finish it' },
        { press: 'studio', label: 'Open studio' },
      ])
      expect(texts(shownOf(made()))).toContain(
        'If nothing should change, tell Claude to keep it as it is.',
      )
    })

    test('not while Claude is at it, nor before there was a design', () => {
      const press = (shown: Shown) =>
        contentOf(shown, false).buttons.map(({ press }) => press)

      expect(press(shownOf(made(), { isRunning: true }))).toEqual(['studio'])
      expect(press(shownOf(atDesign()))).toEqual(['studio'])
      expect(press(shownOf(atBrief()))).toEqual([])
      expect(texts(shownOf(atDesign())).join(' ')).not.toContain(
        'If nothing should change',
      )
    })
  })

  describe('a refused approval', () => {
    const faint = (at: number) =>
      `screens/home.html, state "default", at 390 px: the text "Line ${at}" has contrast 1.38:1 and needs 4.5:1.`
    const problems = Array.from({ length: 41 }, (_, at) => faint(at))

    test('is summed up for the person, though no change of theirs led to it', () => {
      const line = designReady()
      const shown = shownOf(line, {
        pressed: answered(line, { is: 'unfit', text: 'x', problems }),
      })

      expect(texts(shown)).toEqual([
        '1. 41 texts on home are too faint, like “Line 0” on home: 1.38:1, where 4.5:1 is needed.',
      ])
    })

    test('after a change of their own it says that it is so now', () => {
      const line = made()
      const shown = shownOf(line, {
        pressed: answered(line, {
          is: 'unfit',
          text: 'x',
          problems,
          first: '--color-muted is #eee now.',
        }),
      })

      expect(texts(shown)).toEqual([
        '--color-muted is #eee now.',
        '1. 41 texts on home are too faint now, like “Line 0” on home: 1.38:1, where 4.5:1 is needed.',
      ])
    })
  })

  describe('at Build', () => {
    const buildRow = (shown: Shown) =>
      rowsOfLine(shown).find(({ station }) => station === 'build')?.state

    test('the row says what the heading says', () => {
      expect(contentOf(shownOf(atBuild()), false).heading).toBe(
        'The design is approved. Building comes next.',
      )
      expect(buildRow(shownOf(atBuild()))).toBe('next')
      expect(
        buildRow(shownOf(atBuild(), { going: going({ station: 'build', is: 'asked' }) })),
      ).toBe('next')
      expect(buildRow(shownOf(atBuild(), { isRunning: true }))).toBe('in progress')
    })

    test('other stations at work stay in progress', () => {
      const row = (shown: Shown, name: string) =>
        rowsOfLine(shown).find(({ station }) => station === name)?.state

      expect(row(shownOf(atDesign()), 'design')).toBe('in progress')
      expect(row(shownOf(atBrief()), 'brief')).toBe('in progress')
    })

    test('the studio is still a press away, and there is no other button', () => {
      expect(contentOf(shownOf(atBuild()), false).buttons).toEqual([
        { press: 'studio', label: 'Open studio' },
      ])
      expect(contentOf(shownOf(atBuild(), { screens: 0 }), false).buttons).toEqual([])
      // In little room how to go on comes first, and the command is there.
      expect(contentOf(shownOf(atBuild()), true).buttons).toEqual([])
      // The studio itself has no button to itself.
      expect(
        contentOf(shownOf(atBuild()), false, { hasField: false }).buttons,
      ).toEqual([])
    })
  })

  describe('while a change of the person’s own is checked', () => {
    for (const action of ['token', 'use'] as const) {
      test(`${action}: it is called checking, not unfinished`, () => {
        const shown = shownOf(made(), {
          pressed: { working: { action, station: 'design', by: 'x' } },
        })
        const content = contentOf(shown, true, { hasField: true })

        expect(content.state).toBe('checking your change')
        expect(content.heading).toBe('The design is being checked')
        expect(content.buttons).toEqual([])
      })
    }

    test('a press that only asks Claude leaves it as it was', () => {
      const shown = shownOf(made(), {
        pressed: { working: { action: 'check', station: 'design', by: 'x' } },
      })

      expect(contentOf(shown, true, { hasField: true }).state).toBe(
        'not finished yet',
      )
    })
  })
})
