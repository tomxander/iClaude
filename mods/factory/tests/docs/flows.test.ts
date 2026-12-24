import { describe, expect, test } from 'claude-code/testing'

import { parseFlows } from '../../hooks/docs/flows'

describe('flows.md', () => {
  test('a step without a state is the default one', () => {
    const read = parseFlows(
      '## Cook\r\n1. [home] Open\r\n2. [recipe:empty] None',
    )

    expect(read.problems).toEqual([])
    expect(read.flows).toEqual([
      {
        job: 'Cook',
        steps: [
          { screen: 'home', state: 'default', text: 'Open' },
          { screen: 'recipe', state: 'empty', text: 'None' },
        ],
      },
    ])
  })

  test('a screen name that is a path is refused and left out', () => {
    const read = parseFlows('## Cook\n1. [../x] Open\n2. [home] Go')

    expect(read.problems[0]).toMatch(/"\.\.\/x".*lowercase/)
    expect(read.flows[0]!.steps.length).toBe(1)
  })

  test('an unknown state is named with the allowed ones', () => {
    const read = parseFlows('## Cook\n1. [home:busy] Open\n2. [home] Go')

    expect(read.problems).toEqual([
      'flows.md: the state "busy" must be default, empty, loading or error.',
    ])
  })

  test('a numbered line in another form is named', () => {
    const read = parseFlows('## Cook\n1. Open the app\n2. [home] Go')

    expect(read.problems[0]).toMatch(/"1\. Open the app"/)
  })

  test('a step above every job, an empty job and an empty file', () => {
    expect(
      parseFlows('1. [home] Open\n## Cook\n1. [home] a').problems[0],
    ).toMatch(/under no "## <job>" heading/)
    expect(parseFlows('## Cook\n').problems[0]).toMatch(/"Cook" has no steps/)
    expect(parseFlows('').problems[0]).toMatch(/no flows/)
  })
})
