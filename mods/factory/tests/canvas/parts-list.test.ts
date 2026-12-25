import { describe, expect, test } from 'claude-code/testing'

import { partName } from '../../hooks/canvas/studio'
import type { Piece } from '../../types'

const part = (kind: string, name: string, within = -1) =>
  ({ kind, name, in: within }) as unknown as Piece

describe('what a part is called in the list', () => {
  test('a row by its own words, and never as what is in it', () => {
    const pieces = [
      part('Text', 'Casey ragù, wine'),
      part('Text', 'ragù, wine', 0),
      part('Text', 'tiramisù, burrata'),
      part('Text', 'tiramisù, burrata', 2),
    ]

    expect(pieces.map(piece => partName(pieces, piece))).toEqual([
      'Casey',
      'ragù, wine',
      'Row: tiramisù, burrata',
      'tiramisù, burrata',
    ])
  })

  test('a button and what stands alone keep their names', () => {
    const pieces = [
      part('Button', 'Start 10 minutes'),
      part('Text', '10 minutes', 0),
      part('Group', 'Group'),
      part('Text', 'Two eggs', 2),
    ]

    expect(pieces.map(piece => partName(pieces, piece))).toEqual([
      'Start 10 minutes',
      '10 minutes',
      'Group: Two eggs',
      'Two eggs',
    ])
  })
})
