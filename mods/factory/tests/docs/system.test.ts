import { describe, expect, test } from 'claude-code/testing'

import { componentsIn } from '../../hooks/docs/system'

describe('the components of system.md', () => {
  test('each with what it is for and its states', () => {
    expect(
      componentsIn(
        '# System\n\n## Components\n\n- Button: the way on; default, hover, focus\n- **Tip choice**: 15, 18 and 20; default oval, focus ring\n  around it.\n* `Hint`: under the figure\n- Divider\n\n## Colour\n- ink: not one\n',
      ),
    ).toEqual([
      { name: 'Button', what: 'the way on', states: 'default, hover, focus' },
      { name: 'Tip choice', what: '15, 18 and 20', states: 'default oval, focus ring around it.' },
      { name: 'Hint', what: 'under the figure', states: '' },
      { name: 'Divider', what: '', states: '' },
    ])
  })

  test('states begin where one is named, however it is written', () => {
    const [row, toggle, button] = componentsIn(
      `## Components
- **Dish row**: opens the names under it; a button with aria-expanded does the same. Closed, open (arrow turned); hover on paper
- **Name toggle**: a checkbox for each person; there is nothing to save. Everyone turns all four on. Off (muted outline), on (a tick)
- **Main button**: stays live; it then leads to split.
`,
    )
    expect(row).toEqual({
      name: 'Dish row',
      what: 'opens the names under it; a button with aria-expanded does the same',
      states: 'Closed, open (arrow turned); hover on paper',
    })
    expect(toggle?.states).toBe('Off (muted outline), on (a tick)')
    expect(button).toEqual({
      name: 'Main button',
      what: 'stays live; it then leads to split.',
      states: '',
    })
  })

  test('none without the heading, or with nothing under it', () => {
    expect(componentsIn('')).toEqual([])
    expect(componentsIn('# System\n- Button: x\n')).toEqual([])
    expect(componentsIn('## Components\n\n## Type\n- a: b\n')).toEqual([])
  })

  test('with Windows line ends and any level of case in the heading', () => {
    expect(componentsIn('## components\r\n- Button: go; default\r\n')).toEqual([
      { name: 'Button', what: 'go', states: 'default' },
    ])
  })
})
