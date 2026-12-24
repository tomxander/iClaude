import { describe, expect, test } from 'claude-code/testing'

import { foldOf, inFirstRow, rowsOf } from '../../hooks/panes/fold'

describe('the pane in few rows', () => {
  test('a text takes the rows its words break into', () => {
    expect(rowsOf('', 10)).toBe(1)
    expect(rowsOf('one two', 7)).toBe(1)
    expect(rowsOf('one two', 6)).toBe(2)
    expect(rowsOf('a-word-longer-than-ten', 10)).toBe(3)
    expect(rowsOf('ten-of-it. and', 10)).toBe(2)
  })

  test('a wide character takes two columns, a mark on another none', () => {
    expect(rowsOf('日本語'.repeat(20), 40)).toBe(3)
    // One column is left over in each row.
    expect(rowsOf('日本語'.repeat(20), 41)).toBe(3)
    expect(rowsOf('日本語'.repeat(20), 39)).toBe(4)
    expect(rowsOf('ＡＢＣ 한국어', 13)).toBe(1)
    expect(rowsOf('ＡＢＣ 한국어', 12)).toBe(2)
    expect(rowsOf('e\u0301e\u0301e\u0301', 3)).toBe(1)
    expect(rowsOf('🍲🍲', 3)).toBe(2)
  })

  test('buttons go in the first row while they fit, and one always', () => {
    expect(inFirstRow([22, 26], 50, 2)).toBe(2)
    expect(inFirstRow([22, 26], 49, 2)).toBe(1)
    expect(inFirstRow([22], 10, 2)).toBe(1)
    expect(inFirstRow([], 10, 2)).toBe(0)
  })

  test('what is above the fold never takes more rows than there are', () => {
    const room = { head: 3, body: [1, 2, 2], action: 1, rest: 2 }

    expect(foldOf({ rows: 11, ...room })).toEqual({
      isWhole: true,
      body: 3,
      isCut: false,
      left: 0,
    })
    // 3 of head, 1 and 2 of body, the button and the sign.
    expect(foldOf({ rows: 8, ...room })).toMatchObject({ isWhole: false, body: 2, left: 0 })
    expect(foldOf({ rows: 6, ...room })).toMatchObject({ body: 1, isCut: false })
  })

  test('a first part too long for the room is begun', () => {
    expect(
      foldOf({ rows: 6, head: 3, body: [3], action: 1, rest: 0 }),
    ).toMatchObject({ isWhole: false, body: 0, isCut: true })
  })
})
