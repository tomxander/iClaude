import { describe, expect, test } from 'claude-code/testing'
import type { PromptOrigin } from 'claude-code'

import {
  atBrief,
  atBuild,
  atDesign,
  briefReady,
  designReady,
} from '../fixtures/lines'
import { BRIEF, GOOD } from '../fixtures/design'
import { LINE_FILE, atTable, factory, station } from '../fixtures/person'

const PERSON: PromptOrigin[] = [
  { kind: 'composer' },
  { kind: 'bridge' },
  { kind: 'sdk' },
]

const OTHERS: PromptOrigin[] = [
  { kind: 'task-notification' },
  { kind: 'scheduled-trigger' },
  { kind: 'peer' },
  { kind: 'peer-send-message' },
  { kind: 'projects-relay' },
  { kind: 'channel', server: 'slack' },
  { kind: 'coordinator' },
  { kind: 'observer' },
  { kind: 'observer-activity' },
  { kind: 'auto-continuation' },
  { kind: 'unclassified' },
  { kind: 'slack-ping' },
  { kind: 'plugin', name: 'other' },
  { kind: 'plugin', name: 'other', asUser: true },
]

describe('/factory: who may move the line', () => {
  for (const origin of PERSON) {
    test(`${origin.kind} approves`, async ($, on) => {
      const { line } = await atTable(on, briefReady())

      expect(await factory($, 'approve', origin)).toMatch(/Brief is approved/)
      expect(line()?.station).toBe('design')
    })
  }

  for (const origin of OTHERS) {
    const name = `${origin.kind}${'asUser' in origin ? ' as the person' : ''}`

    test(`${name} moves nothing, and may ask`, async ($, on) => {
      const { line, prompts } = await atTable(on, briefReady())

      for (const args of ['approve', 'back brief', 'accept', 'end', 'an idea']) {
        expect(await factory($, args, origin), args).toMatch(
          /Only the person.*Type \/factory/,
        )
      }
      expect(line()).toEqual(briefReady())
      expect(prompts).toEqual([])
      expect(await factory($, 'status', origin)).toMatch(/at Brief/)
      expect(await factory($, '', origin)).toMatch(/at Brief/)
    })

    test(`${name} starts nothing`, async ($, on) => {
      const { files } = await atTable(on)

      expect(await factory($, 'a recipe app', origin)).toMatch(/Only the person/)
      expect(files).toEqual({})
    })
  }

  test('a session Claude itself runs by a command is not the person', async ($, on) => {
    const { line } = await atTable(on, briefReady(), {
      env: { CLAUDE_CODE_CHILD_SESSION: '1' },
    })

    expect(await factory($, 'approve', { kind: 'sdk' })).toMatch(
      /Only the person/,
    )
    expect(line()).toEqual(briefReady())
    // At a keyboard it is.
    expect(await factory($, 'approve')).toMatch(/Brief is approved/)
  })
})

describe('/factory: which words are commands', () => {
  test('only a subcommand alone, or back and a word; the rest is an idea', async ($, on) => {
    const { line, prompts, clock } = await atTable(on)

    expect(await factory($, 'back pain tracker app')).toMatch(
      /"back-pain-tracker-app" has started/,
    )
    expect(line()).toMatchObject({
      idea: 'back pain tracker app',
      station: 'brief',
    })
    await clock.advance(1)
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain('back pain tracker app')
    expect(prompts[0]).toContain('/work/.factory/brief.md')
  })

  test('a word after a subcommand makes an idea of it', async ($, on) => {
    const { line } = await atTable(on)

    await factory($, 'approve expenses')
    expect(line()?.idea).toBe('approve expenses')
  })

  test('a phone’s capital and stray spaces do not matter', async ($, on) => {
    const { line } = await atTable(on, briefReady())

    await factory($, ' Approve ')
    expect(line()?.station).toBe('design')
    await factory($, 'Back  Brief')
    expect(line()?.station).toBe('brief')
  })

  test('without a line each says how to start, and starts none', async ($, on) => {
    const { files } = await atTable(on)

    for (const args of ['', 'status', 'approve', 'accept', 'end', 'back', 'back brief']) {
      expect(await factory($, args), args).toMatch(
        /There is no factory line.*\/factory a tip calculator/,
      )
    }
    expect(files).toEqual({})
  })
})

describe('/factory: start', () => {
  test('with a line it is refused, naming that one', async ($, on) => {
    const { line, prompts } = await atTable(on, atDesign())

    expect(await factory($, 'a game')).toMatch(
      /already has a factory line, "a-recipe-app", at Design.*\/factory end/,
    )
    expect(line()).toEqual(atDesign())
    expect(prompts).toEqual([])
  })

  test('the files there already are no strays, later ones are', async ($, on) => {
    const { files } = await atTable(on, undefined, {
      files: { '/work/old.ts': '', '/work/.factory/brief.md': BRIEF },
    })

    await factory($, 'a recipe app')
    await station($, { action: 'ready' })
    files['/work/new.ts'] = ''
    expect(await factory($, 'approve')).toMatch(/: new\.ts\./)
  })

  test('a critique of an earlier line is forgotten', async ($, on) => {
    const { critique } = await atTable(on, designReady())
    await station($, { action: 'critique', critique: CRITIQUE })
    expect(critique()).toEqual(CRITIQUE)
    await factory($, 'end')
    expect(critique()).toBeNull()
  })

  test('where the app holds the turn, Claude is set going after it', async ($, on) => {
    let isHeld = true
    const { clock, prompts } = await atTable(on, undefined, {
      isHeld: () => isHeld,
    })

    await factory($, 'a recipe app', { kind: 'bridge' })
    isHeld = false
    await clock.advance(1)
    expect(prompts).toHaveLength(1)
  })
})

describe('/factory approve', () => {
  test('the brief, then the design', async ($, on) => {
    const { line, prompts, files, clock } = await atTable(on, briefReady())

    await factory($, 'approve')
    expect(line()).toMatchObject({
      station: 'design',
      status: { brief: 'approved', design: 'working' },
    })
    await clock.advance(1)
    expect(prompts.at(-1)).toContain('factory:designer')

    Object.assign(files, GOOD)
    await station($, { action: 'ready' })
    expect(await factory($, 'approve')).toMatch(/Design is approved/)
    expect(line()?.station).toBe('build')
    await clock.advance(1)
    expect(prompts.at(-1)).toContain('at Build')

    const wrote = await $.tool.call({
      tool: 'Write',
      file_path: '/work/src/a.ts',
      content: '',
    })
    expect(wrote.result).toBe('ran')
  })

  test('one still being worked on is not approved', async ($, on) => {
    const { line } = await atTable(on, atBrief())

    expect(await factory($, 'approve')).toMatch(/Brief is not ready/)
    expect(line()).toEqual(atBrief())
  })

  test('nor is Build, which has no approval', async ($, on) => {
    const { line } = await atTable(on, atBuild())

    expect(await factory($, 'approve')).toMatch(/at Build.*nothing to approve/)
    expect(line()).toEqual(atBuild())
  })

  test('nor a brief that is empty or gone', async ($, on) => {
    const { line, files } = await atTable(on, briefReady())

    files['/work/.factory/brief.md'] = ' \n'
    expect(await factory($, 'approve')).toMatch(/brief\.md is empty or missing/)
    delete files['/work/.factory/brief.md']
    expect(await factory($, 'approve')).toMatch(/brief\.md is empty or missing/)
    expect(line()).toEqual(briefReady())
  })

  test('nor a design with a part empty or gone', async ($, on) => {
    const { line, files } = await atTable(on, designReady())

    files['/work/.factory/design/system.md'] = ''
    delete files['/work/.factory/design/flows.md']
    for (const path of Object.keys(files)) {
      if (path.includes('/screens/')) delete files[path]
    }
    expect(await factory($, 'approve')).toMatch(
      /design\/flows\.md, design\/system\.md and design\/screens\/ are empty or missing/,
    )
    expect(line()).toEqual(designReady())
  })

  test('app files hold it back, by a look at the disk, until accepted', async ($, on) => {
    const { line, files } = await atTable(on, designReady())
    await $.session.start({ cwd: '/work', surface: null, isInteractive: false })
    files['/work/src/a.ts'] = 'x'

    expect(await factory($, 'approve')).toMatch(
      /changed before the design was approved: src\/a\.ts\..*\/factory accept/,
    )
    expect(line()).toEqual(designReady())
    expect(await factory($, 'accept')).toMatch(/src\/a\.ts/)
    expect(line()).toEqual(designReady())
    expect(await factory($, 'accept')).toMatch(/nothing to accept/)
    expect(await factory($, 'approve')).toMatch(/Design is approved/)
  })

  test('files gone again hold nothing back', async ($, on) => {
    const { files } = await atTable(on, briefReady())
    await $.session.start({ cwd: '/work', surface: null, isInteractive: false })

    files['/work/a.ts'] = 'x'
    expect(await factory($, 'approve')).toMatch(/a\.ts/)
    delete files['/work/a.ts']
    expect(await factory($, 'approve')).toMatch(/Brief is approved/)
  })

  test('with too many files to check it goes on, and says so', async ($, on) => {
    const { files, line } = await atTable(on, briefReady())
    await $.session.start({ cwd: '/work', surface: null, isInteractive: false })
    files['/work/a.ts'] = 'x'
    await factory($, 'approve')
    for (let at = 0; at <= 5000; at++) files[`/work/many/${at}`] = ''

    const text = await factory($, 'approve')
    expect(text).toContain(
      'The project has too many files to check for code written early.',
    )
    expect(text).toMatch(/changed before that: a\.ts\./)
    expect(line()?.station).toBe('design')
  })

  test('the brief approved anew, the old design’s approval is gone', async ($, on) => {
    const { files, kept, line } = await atTable(on, atBuild())

    // Edited by hand after its approval, so the line waits at Brief.
    files['/work/.factory/brief.md'] = `${BRIEF}\nMore.`
    expect(await factory($, 'approve')).toMatch(/Brief is approved/)
    expect(Object.keys(kept.get('approvals:/work') as object)).toEqual(['brief'])
    expect(line()).toMatchObject({
      station: 'design',
      status: { design: 'working' },
    })
  })

  test('a line moved meanwhile is read again', async ($, on) => {
    let missed = 0
    const { kept, line } = await atTable(on, briefReady(), {
      misses: key => key === 'line:/work' && missed++ === 0,
    })

    expect(await factory($, 'approve')).toMatch(/Brief is approved/)
    expect(line()?.station).toBe('design')
    expect(kept.has('approvals:/work')).toBe(true)
  })

  test('a store that takes nothing is told of, and moves nothing', async ($, on) => {
    const { line, prompts } = await atTable(on, briefReady(), {
      refuses: /^(approvals|line):/,
    })

    expect(await factory($, 'approve')).toMatch(/could not/)
    expect(line()).toEqual(briefReady())
    expect(prompts).toEqual([])
  })
})

describe('/factory back', () => {
  test('to Design: its approval is dropped and app code blocked', async ($, on) => {
    const { kept, line, files, prompts, clock } = await atTable(on, atBuild())
    files['/work/src/a.ts'] = 'x'

    expect(await factory($, 'back design')).toMatch(/back at Design/)
    expect(line()).toMatchObject({
      station: 'design',
      status: { brief: 'approved', design: 'working', build: 'waiting' },
    })
    expect(Object.keys(kept.get('approvals:/work') as object)).toEqual(['brief'])
    await clock.advance(1)
    expect(prompts.at(-1)).toMatch(/already a design, version 1/)

    const wrote = await $.tool.call({
      tool: 'Write',
      file_path: '/work/src/a.ts',
      content: '',
    })
    expect(wrote.result).not.toBe('ran')
    // What was built before is the app's, not a stray.
    await station($, { action: 'ready' })
    expect(await factory($, 'approve')).toMatch(/Design is approved/)
  })

  test('to Brief: both approvals are dropped', async ($, on) => {
    const { kept, line } = await atTable(on, atBuild())

    await factory($, 'back brief')
    expect(kept.has('approvals:/work')).toBe(false)
    expect(line()).toMatchObject({ station: 'brief' })
  })

  test('where it can’t go it says so and changes nothing', async ($, on) => {
    const { kept, line } = await atTable(on, atDesign())

    expect(await factory($, 'back pain')).toMatch(/no station "pain"/)
    expect(await factory($, 'back build')).toMatch(/not reached Build/)
    expect(await factory($, 'back')).toMatch(/\/factory back brief/)
    expect(line()).toEqual(atDesign())
    expect(kept.has('approvals:/work')).toBe(true)
  })
})

describe('/factory accept, status and end', () => {
  test('past Design there is nothing to accept', async ($, on) => {
    await atTable(on, atBuild())

    expect(await factory($, 'accept')).toMatch(/at Build.*nothing to accept/)
  })

  test('status says what is waited for', async ($, on) => {
    const { files } = await atTable(on, designReady())
    await $.session.start({ cwd: '/work', surface: null, isInteractive: false })

    expect(await factory($, 'status')).toMatch(
      /"a-recipe-app" is at Design.*3 screens.*version 1.*\/factory approve/,
    )
    files['/work/a.ts'] = ''
    expect(await factory($, 'status')).toMatch(/a\.ts.*\/factory accept/)
  })

  test('status names no command that is not there yet', async ($, on) => {
    await atTable(on, designReady())

    expect(await factory($, 'status')).not.toContain('/studio')
    expect(await factory($, 'approve')).not.toContain('/studio')
  })

  test('end lifts the rules and keeps the files', async ($, on) => {
    const { files, kept } = await atTable(on, atDesign())

    expect(await factory($, 'end')).toMatch(/has ended/)
    expect(kept.has('line:/work')).toBe(false)
    expect(files[LINE_FILE]).toBe(undefined)
    expect(files['/work/.factory/brief.md']).toBe(BRIEF)
    expect((await submitted($, 'hi')).context ?? []).toEqual([])
  })
})

describe('/factory on a line that can’t be read', () => {
  test('a broken record says so, starts nothing, and can be ended', async ($, on) => {
    const { kept } = await atTable(on, undefined, {
      store: { 'line:/work': '{"version":1,' },
    })

    for (const args of ['', 'status', 'approve', 'back brief', 'accept', 'a game']) {
      const text = await factory($, args)
      expect(text, args).toMatch(/record.*can't be read.*\/factory end/)
      expect(text, args).not.toMatch(/git/)
    }
    expect(await factory($, 'end')).toMatch(/has ended/)
    expect(kept.has('line:/work')).toBe(false)
    expect(await factory($)).toMatch(/There is no factory line/)
  })

  test('a store that can’t be read says to try again, not to end', async ($, on) => {
    await atTable(on, briefReady(), { isLocked: () => true })

    for (const args of ['', 'approve', 'end', 'a game']) {
      const text = await factory($, args)
      expect(text, args).toMatch(/own records.*again/)
      expect(text, args).not.toMatch(/\/factory end/)
    }
  })
})

const CRITIQUE = {
  scores: {
    hierarchy: 3,
    spacing: 3,
    type: 4,
    colour: 2,
    consistency: 3,
    accessibility: 3,
    flow: 4,
  },
  findings: [],
}

const submitted = ($: Parameters<typeof factory>[0], text: string) =>
  $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })
