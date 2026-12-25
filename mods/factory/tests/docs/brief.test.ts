import { describe, expect, test } from 'claude-code/testing'

import { parseBrief } from '../../hooks/docs/brief'

const brief = (screens: string[]) =>
  [
    '## Who',
    'Weeknight cooks.',
    '## Jobs',
    'Cook dinner.',
    '## Screens',
    ...screens,
    '## Feel',
    'Calm.',
    '## Platforms',
    'Web.',
    '## Out of scope',
    'Payments.',
  ].join('\n')

const THREE = [
  '- `home`: pick a recipe',
  '- `recipe-detail`: read and cook one recipe',
  '- `pantry`: see what is in',
]

describe('brief.md', () => {
  test('reads the screens, with Windows line endings too', () => {
    const read = parseBrief(brief(THREE).replace(/\n/g, '\r\n'))

    expect(read.problems).toEqual([])
    expect(read.screens).toEqual([
      { name: 'home', purpose: 'pick a recipe' },
      { name: 'recipe-detail', purpose: 'read and cook one recipe' },
      { name: 'pantry', purpose: 'see what is in' },
    ])
  })

  test('a screen name with capitals and spaces is refused first', () => {
    const read = parseBrief('## Screens\n- `Recipe Detail`: x')

    expect(read.problems[0]).toMatch(/lowercase/)
    expect(read.problems[0]).toMatch(/"Recipe Detail"/)
    expect(read.screens).toEqual([])
  })

  test('a screen name that is a path is never a screen', () => {
    expect(parseBrief('## Screens\n- `../secrets`: x').screens).toEqual([])
  })

  test('a name over 40 characters is refused', () => {
    const read = parseBrief(brief([...THREE, `- \`${'a'.repeat(41)}\`: x`]))

    expect(read.screens.length).toBe(3)
    expect(read.problems.length).toBe(1)
  })

  test('a list line in another form is named', () => {
    const read = parseBrief(brief([...THREE, '- settings: change things']))

    expect(read.problems).toEqual([
      'brief.md: the Screens line "- settings: change things" must have the form - `screen-name`: what it is for.',
    ])
  })

  test('a repeated name is refused', () => {
    const read = parseBrief(brief([...THREE, '- `home`: again']))

    expect(read.screens.length).toBe(3)
    expect(read.problems[0]).toMatch(/"home" twice/)
  })

  test('each missing heading is named', () => {
    const read = parseBrief(brief(THREE).replace('## Feel', '## Mood'))

    expect(read.problems).toEqual([
      'brief.md: the heading "## Feel" is missing.',
    ])
  })

  test('fewer than 3 or more than 7 screens is refused', () => {
    const eight = 'abcdefgh'.split('').map(name => `- \`${name}\`: x`)

    expect(parseBrief(brief(THREE.slice(0, 2))).problems[0]).toMatch(
      /2 screens.*3 to 7/,
    )
    expect(parseBrief(brief(eight)).problems[0]).toMatch(/8 screens.*3 to 7/)
    expect(parseBrief(brief(eight.slice(0, 7))).problems).toEqual([])
  })

  test('a sub-bullet or a word in backticks is not a screen name', () => {
    const read = parseBrief(
      brief([...THREE, '  - the `Save` button', '\t- `Cancel`: too']),
    )

    expect(read.problems).toEqual([])
    expect(read.screens.length).toBe(3)
    expect(
      parseBrief(brief([...THREE, '- press `Save` here'])).problems,
    ).toEqual([
      'brief.md: the Screens line "- press `Save` here" must have the form - `screen-name`: what it is for.',
    ])
  })
})
