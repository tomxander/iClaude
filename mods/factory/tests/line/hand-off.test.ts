import { describe, expect, test } from 'claude-code/testing'

import {
  atBrief,
  atBuild,
  atDesign,
  briefReady,
  designReady,
} from '../fixtures/lines'
import { offerTool } from '../../hooks/line/station-tool'
import { BRIEF } from '../fixtures/design'
import { atTable, factory, station } from '../fixtures/person'

const SCORES = {
  hierarchy: 3,
  spacing: 3,
  type: 4,
  colour: 2,
  consistency: 5,
  accessibility: 1,
  flow: 4,
}

const FINDING = { area: 'colour', screen: 'home', text: 'Two reds compete.' }

const typed = ($: Parameters<typeof station>[0], text: string) =>
  $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })

const start = ($: Parameters<typeof station>[0]) =>
  $.session.start({ cwd: '/work', surface: null, isInteractive: false })

describe('the station tool', () => {
  test('is listed from the start where there is a line, with no way to approve', async ($, on) => {
    const { tools } = await atTable(on, atBrief())
    await start($)

    expect(tools).toHaveLength(1)
    expect(tools[0]).toMatchObject({
      name: 'station',
      isDeferred: false,
      inputSchema: {
        properties: { action: { enum: ['ready', 'revise', 'critique'] } },
        required: ['action'],
      },
    })
  })

  test('is not there in a project with no line', async ($, on) => {
    const { tools, commands } = await atTable(on)
    await start($)
    await typed($, 'What is a token?')
    await $.tool.call({ tool: 'Bash', command: 'ls' })

    expect(tools).toEqual([])
    // The two commands are all that the factory has there.
    expect(commands.map(({ name }) => name)).toEqual(['factory', 'studio'])
  })

  test('is there before Claude is set going on a line that starts', async ($, on) => {
    // How many tools there are as each prompt is sent.
    const there: number[] = []
    const table = await atTable(on, undefined, {
      drops: () => (there.push(table.tools.length), false),
    })
    await start($)
    expect(table.tools).toEqual([])

    await factory($, 'a recipe app')
    await table.clock.advance(1)

    expect(table.prompts).toEqual(['Go on with the brief.'])
    expect(there).toEqual([1])
    expect(table.tools).toHaveLength(1)
    // Once: a line that is there has it already.
    await typed($, 'And then?')
    await factory($, 'status')
    expect(table.tools).toHaveLength(1)
  })

  test('is there from the prompt on that finds a line which came as a file', async ($, on) => {
    const { tools, files } = await atTable(on)
    await start($)
    expect(tools).toEqual([])

    files['/work/.factory/line.json'] = JSON.stringify(atBrief())
    await typed($, 'Go on with the brief')
    expect(tools.map(({ name }) => name)).toEqual(['station'])
  })

  test('comes back with a session that starts anew, whatever was noted before', async ($, on) => {
    const { tools } = await atTable(on, atDesign())
    await start($)
    await start($)

    expect(tools).toHaveLength(2)
  })

  test('no action approves', async ($, on) => {
    const { line } = await atTable(on, designReady())

    for (const action of ['approve', 'approved', 'accept', 'end', 'back', '', null, 7, ['ready']]) {
      expect(await station($, { action }), String(action)).toMatch(
        /Only the person approves/,
      )
      expect(line()).toMatchObject(designReady())
    }
    await station($, { action: 'ready', status: 'approved', station: 'build' })
    expect(line()).toMatchObject(designReady())
  })

  test('without a line it says so', async ($, on) => {
    const { files } = await atTable(on)

    expect(await station($, { action: 'ready' })).toMatch(/no factory line/)
    expect(files).toEqual({})
  })

  test('of a damaged line it says what to do', async ($, on) => {
    await atTable(on, undefined, { store: { 'line:/work': 'x' } })

    expect(await station($, { action: 'ready' })).toMatch(/can't be read/)
  })
})

describe('the station tool: ready', () => {
  test('a good brief is ready, and Claude is to stop', async ($, on) => {
    const { line } = await atTable(on, atBrief())

    expect(await station($, { action: 'ready' })).toMatch(
      /Brief is ready.*Stop here.*\/factory approve/s,
    )
    expect(line()).toMatchObject(briefReady())
  })

  test('a brief that is missing or out of form stays at work', async ($, on) => {
    const { line, files } = await atTable(on, atBrief())

    files['/work/.factory/brief.md'] = '## Who\nFriends\n'
    expect(await station($, { action: 'ready' })).toMatch(
      /1\. brief\.md: the heading "## Jobs" is missing\.\n2\. /,
    )
    delete files['/work/.factory/brief.md']
    expect(await station($, { action: 'ready' })).toMatch(
      /brief\.md is empty or missing/,
    )
    expect(line()).toEqual(atBrief())
  })

  test('a good design is ready, a version on', async ($, on) => {
    const { line } = await atTable(on, atDesign())

    expect(await station($, { action: 'ready' })).toMatch(
      /Design is ready.*Stop here/s,
    )
    expect(line()).toMatchObject(designReady())
  })

  test('a missing mockup is told, and Design stays at work', async ($, on) => {
    const { line, files } = await atTable(on, atDesign())
    delete files['/work/.factory/design/screens/history.html']

    expect(await station($, { action: 'ready' })).toContain(
      '1. brief.md lists the screen "history", but screens/history.html does not exist.',
    )
    expect(line()).toEqual(atDesign())
  })

  test('all problems come at once, first what to mend first', async ($, on) => {
    const { files } = await atTable(on, atDesign())
    files['/work/.factory/design/flows.md'] = ''
    files['/work/.factory/design/tokens.css'] = ':root{}'
    delete files['/work/.factory/design/system.md']
    files['/work/.factory/design/screens/home.html'] = '<p style="gap:3px">'

    const text = await station($, { action: 'ready' })
    const at = ['flows.md', 'tokens.css', 'system.md', 'screens/home.html'].map(
      name => text.indexOf(name),
    )
    expect(at.every(found => found >= 0)).toBe(true)
    expect(at).toEqual([...at].sort((a, b) => a - b))
  })

  test('ready twice does not count another version', async ($, on) => {
    const { line } = await atTable(on, designReady())

    expect(await station($, { action: 'ready' })).toMatch(
      /already ready.*revise/s,
    )
    expect(line()).toMatchObject(designReady())
  })

  test('Build is not handed over', async ($, on) => {
    const { line } = await atTable(on, atBuild())

    expect(await station($, { action: 'ready' })).toMatch(/at Build/)
    expect(line()).toEqual(atBuild())
  })

  test('a line that never holds still is given up on', async ($, on) => {
    const { line } = await atTable(on, atBrief(), {
      misses: key => key === 'line:/work',
    })

    expect(await station($, { action: 'ready' })).toMatch(/again/)
    expect(line()).toEqual(atBrief())
  })
})

describe('the station tool: what is left over', () => {
  test('a mockup on no list is told, to be deleted', async ($, on) => {
    const { line, files } = await atTable(on, atDesign())
    files['/work/.factory/design/screens/old-app.html'] =
      files['/work/.factory/design/screens/home.html']!

    expect(await station($, { action: 'ready' })).toContain(
      '1. screens/old-app.html is in neither brief.md nor flows.md; delete it, or give it a step.',
    )
    expect(line()).toEqual(atDesign())
  })

  test('the checks run once, however often the write is tried', async ($, on) => {
    let missed = 0
    const { reads, line } = await atTable(on, atBrief(), {
      misses: key => key === 'line:/work' && missed++ < 3,
    })

    await station($, { action: 'ready' })
    expect(line()).toMatchObject(briefReady())
    expect(reads.filter(path => path.endsWith('/brief.md'))).toHaveLength(1)
  })

  test('a brief out of form at Design is the person’s to reopen', async ($, on) => {
    const { files, kept } = await atTable(on, atDesign())
    files['/work/.factory/brief.md'] = BRIEF.replace('## Feel', 'Feel')
    kept.delete('approvals:/work')

    // Its approval no longer holds, so the line waits at Brief.
    expect(await station($, { action: 'ready' })).toMatch(/already ready/)
  })

  test('ready says how the person can look', async ($, on) => {
    await atTable(on, atDesign())

    expect(await station($, { action: 'ready' })).toMatch(
      /shows the empty, loading and error looks.*phone layout/,
    )
  })
})

describe('the station tool: revise', () => {
  test('takes a ready station back to work', async ($, on) => {
    const { line } = await atTable(on, briefReady())

    expect(await station($, { action: 'revise' })).toMatch(/being worked on/)
    expect(line()).toEqual(atBrief())
  })

  test('at Design it asks for a new critique', async ($, on) => {
    await atTable(on, designReady())

    expect(await station($, { action: 'revise' })).toMatch(
      /factory:design-critic.*"critique".*"ready"/s,
    )
  })

  test('never one that is approved', async ($, on) => {
    const { line } = await atTable(on, atBuild())

    expect(await station($, { action: 'revise' })).toMatch(/not ready/)
    expect(line()).toEqual(atBuild())
  })
})

describe('the station tool: critique', () => {
  test('keeps the scores and findings, and nothing else', async ($, on) => {
    const { line, critique } = await atTable(on, atDesign())
    const text = await station($, {
      action: 'critique',
      critique: {
        scores: SCORES,
        findings: [{ ...FINDING, more: 1 }, { area: 'flow', text: 'Too long.' }],
        keep: ['the total'],
      },
    })

    expect(text).toMatch(/2 findings/)
    expect(critique()).toMatchObject({
      scores: SCORES,
      findings: [FINDING, { area: 'flow', text: 'Too long.' }],
      systemVersion: 1,
    })
    expect(Object.keys(critique()!).sort()).toEqual([
      'at',
      'findings',
      'print',
      'scores',
      'systemVersion',
    ])
    expect(line()).toEqual(atDesign())
  })

  const refused: [string, unknown, RegExp][] = [
    ['nothing', undefined, /critique must be an object/],
    ['a text', '{}', /critique must be an object/],
    ['no scores', { findings: [] }, /scores must be an object/],
    [
      'an area missing',
      { scores: { ...SCORES, flow: undefined }, findings: [] },
      /scores\.flow must be a whole number from 1 to 5/,
    ],
    [
      'a score out of range',
      { scores: { ...SCORES, type: 6, colour: 2.5, spacing: '3' }, findings: [] },
      /scores\.spacing.*scores\.type.*scores\.colour/s,
    ],
    [
      'an area that is none',
      { scores: { ...SCORES, color: 3 }, findings: [] },
      /scores\.color is not an area/,
    ],
    ['no findings', { scores: SCORES }, /findings must be a list/],
    [
      'eleven findings',
      { scores: SCORES, findings: Array(11).fill(FINDING) },
      /findings has 11.*at most 10/,
    ],
    [
      'a screen there is not',
      { scores: SCORES, findings: [{ ...FINDING, screen: 'cart' }] },
      /findings\[0\]\.screen "cart".*home, history, split|findings\[0\]\.screen "cart".*history, home, split/,
    ],
    [
      'a finding of no area or words',
      { scores: SCORES, findings: [{ area: 'vibes', screen: 7, text: ' ' }, null] },
      /findings\[0\]\.area.*findings\[0\]\.screen.*findings\[0\]\.text.*findings\[1\]/s,
    ],
  ]

  for (const [what, critique, why] of refused) {
    test(`with ${what} it is refused, saying why`, async ($, on) => {
      const table = await atTable(on, atDesign())

      expect(await station($, { action: 'critique', critique })).toMatch(why)
      expect(table.critique()).toBeUndefined()
    })
  }

  test('is for Design alone', async ($, on) => {
    const { critique } = await atTable(on, atBrief())

    expect(
      await station($, {
        action: 'critique',
        critique: { scores: SCORES, findings: [] },
      }),
    ).toMatch(/at Brief/)
    expect(critique()).toBeUndefined()
  })
})

describe('the station tool: a critique of a mockup deleted since', () => {
  test('ready drops what it says of that mockup, and no more', async ($, on) => {
    const { files, critique } = await atTable(on, atDesign())
    const gone = '/work/.factory/design/screens/old-app.html'
    const rest = [FINDING, { area: 'flow', text: 'One step too many.' }]
    files[gone] = files['/work/.factory/design/screens/home.html']!

    await station($, {
      action: 'critique',
      critique: {
        scores: SCORES,
        findings: [{ ...FINDING, screen: 'old-app' }, ...rest],
      },
    })
    expect(await station($, { action: 'ready' })).toMatch(/old-app\.html is in/)
    expect(critique()?.findings).toHaveLength(3)

    delete files[gone]
    await station($, { action: 'ready' })
    expect(critique()).toMatchObject({
      scores: SCORES,
      findings: rest,
      systemVersion: 1,
    })
  })
})

describe('the station tool: taken off the list', () => {
  /** An engine that keeps its state and says what became of the tool. */
  const engine = () => {
    const state = new Map<string, unknown>()
    const log: string[] = []
    const $ = {
      state: {
        get: async ({ key }: { key: string }) => ({ value: state.get(key), version: 0 }),
        set: async ({ key }: { key: string }, value: unknown) => {
          state.set(key, value)
          return { isSet: true, version: 1 }
        },
      },
      tool: {
        register: async ({ name }: { name: string }) => {
          log.push(`register ${name}`)
          return { tool: name, dispose: async () => void log.push(`dispose ${name}`) }
        },
      },
    }

    return { $: $ as never, log }
  }

  test('once the line has ended, and not twice', async () => {
    const { $, log } = engine()

    await offerTool($, true)
    await offerTool($, true)
    expect(log).toEqual(['register station'])
    await offerTool($, false)
    await offerTool($, false)
    // Taken off by the answer of a registration, which is all that can.
    expect(log).toEqual(['register station', 'register station', 'dispose station'])
    await offerTool($, true)
    expect(log.at(-1)).toBe('register station')
  })

  test('/factory end does so', async ($, on) => {
    const { state } = await atTable(on, atDesign())
    await start($)
    expect(state('tool')).toBe(true)
    await factory($, 'end')
    expect(state('tool')).toBe(false)
  })
})

