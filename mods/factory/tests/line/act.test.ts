import { describe, expect, test } from 'claude-code/testing'
import type { PromptOrigin } from 'claude-code'

import {
  atBrief,
  atBuild,
  atDesign,
  briefReady,
  designReady,
  projectAt,
} from '../fixtures/lines'
import type { Line } from '../../types'
import { act, actOnPress, isUnseen } from '../../hooks/line/act'
import { handOff } from '../../hooks/line/hand-off'
import { BRIEF, GOOD } from '../fixtures/design'
import { fingerprint } from '../../hooks/line/keep'
import { engineOver } from '../fixtures/files'
import { endTurn } from '../fixtures/pane'
import {
  LINE_FILE,
  atTable,
  factory,
  station,
  withPrint,
} from '../fixtures/person'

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
    const { line, prompts, told, clock } = await atTable(on)

    expect(await factory($, 'back pain tracker app')).toMatch(
      /"back-pain-tracker-app" has started/,
    )
    expect(line()).toMatchObject({
      idea: 'back pain tracker app',
      station: 'brief',
    })
    await clock.advance(1)
    expect(prompts).toEqual(['Go on with the brief.'])
    expect(told()).toHaveLength(1)
    expect(told()[0]).toContain('back pain tracker app')
    expect(told()[0]).toContain('/work/.factory/brief.md')
  })

  test('a word after a subcommand makes an idea of it', async ($, on) => {
    const { line } = await atTable(on)

    await factory($, 'approve expenses')
    expect(line()?.idea).toBe('approve expenses')
  })

  test('without a line, a command with only filler after it starts none', async ($, on) => {
    const { files, prompts } = await atTable(on)

    for (const args of [
      'approve the design',
      'approve it',
      'Approve This Please',
      'end it',
      'end the line now',
      'status please',
      'accept them all',
      'back to design',
      'back to the brief',
    ]) {
      expect(await factory($, args), args).toMatch(
        /^There is no factory line in this project\. Start one with your app idea, like this: \/factory a tip calculator/,
      )
    }
    expect(files).toEqual({})
    expect(prompts).toEqual([])
  })

  for (const idea of [
    'back pain tracker app',
    'approve expenses',
    'end of day report for a shop',
    'status page for my shop',
    'accept it or not, a voting app',
    'approve the design of posters',
  ]) {
    test(`without a line, "${idea}" is an idea`, async ($, on) => {
      const { line } = await atTable(on)

      expect(await factory($, idea)).toMatch(/has started, at Brief/)
      expect(line()?.idea).toBe(idea)
    })
  }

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
    expect(critique()).toMatchObject({ ...CRITIQUE, systemVersion: 1 })
    await factory($, 'end')
    expect(critique()).toBeUndefined()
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
    const { line, prompts, told, files, clock } = await atTable(
      on,
      briefReady(),
    )

    await factory($, 'approve')
    expect(line()).toMatchObject({
      station: 'design',
      status: { brief: 'approved', design: 'working' },
    })
    expect(told().at(-1)).toContain('factory:designer')
    expect(told().at(-1)).not.toMatch(/there already/)

    Object.assign(files, GOOD)
    await station($, { action: 'ready' })
    expect(await factory($, 'approve')).toMatch(
      /Design is approved.*Claude starts building now/,
    )
    expect(line()?.station).toBe('build')
    expect(told().at(-1)).toContain('at Build')
    await clock.advance(1)
    expect(prompts).toEqual(['Go on with the design.', 'Go on with the app.'])

    const wrote = await $.tool.call({
      tool: 'Write',
      file_path: '/work/src/a.ts',
      content: '',
    })
    expect(wrote.result).toBe('ran')
  })

  test('one still being worked on is not approved', async ($, on) => {
    const { line } = await atTable(on, atBrief())

    expect(await factory($, 'approve')).toMatch(/brief is not finished yet.*answer/)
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
    expect(await factory($, 'approve')).toMatch(/1\. The brief is empty or missing\./)
    delete files['/work/.factory/brief.md']
    expect(await factory($, 'approve')).toMatch(/1\. The brief is empty or missing\./)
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
      /1\. The flows are not in the form the factory reads, in 1 place\.\n2\. The description of the design system is empty\.\n3\. 3 screens are not drawn yet: home, split and history\./,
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
    const { kept, line, files, told } = await atTable(on, atBuild())
    files['/work/src/a.ts'] = 'x'

    expect(await factory($, 'back design')).toMatch(/back at Design/)
    expect(line()).toMatchObject({
      station: 'design',
      status: { brief: 'approved', design: 'working', build: 'waiting' },
    })
    expect(Object.keys(kept.get('approvals:/work') as object)).toEqual(['brief'])
    expect(told().at(-1)).toMatch(/there already/)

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

  test('status names the studio while there is a design to look at', async ($, on) => {
    await atTable(on, designReady())

    expect(await factory($, 'status')).toContain('/studio')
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

describe('/factory: words that are nearly a command', () => {
  test('one unknown word starts nothing and says how to', async ($, on) => {
    const { files } = await atTable(on)

    for (const args of ['help', 'aprove', 'timer']) {
      expect(await factory($, args), args).toMatch(
        /in a few words.*\/factory a tip calculator/,
      )
    }
    expect(files).toEqual({})
  })

  test('with a line it names the commands', async ($, on) => {
    const { line } = await atTable(on, atDesign())

    expect(await factory($, 'help')).toMatch(/\/factory approve.*status.*end/)
    expect(line()).toEqual(atDesign())
  })

  test('with a line a longer command is told its form', async ($, on) => {
    const { line } = await atTable(on, designReady())

    for (const args of ['approve design', 'approve it', 'Accept them all']) {
      const word = args.split(' ')[0]!.toLowerCase()
      const text = await factory($, args)
      expect(text, args).toContain(`type /factory ${word} on its own`)
      expect(text, args).not.toMatch(/\/factory end/)
    }
    for (const args of ['back to brief', 'back brief please']) {
      const text = await factory($, args)
      expect(text, args).toMatch(/\/factory back brief or \/factory back design/)
    }
    expect(line()).toEqual(designReady())
  })
})

describe('/factory: setting Claude going', () => {
  test('where the note is refused, the prompt carries it all', async ($, on) => {
    const { prompts, told, clock } = await atTable(on, undefined, {
      refusesNotes: true,
    })

    await factory($, 'a recipe app')
    await clock.advance(1)
    expect(told()).toEqual([])
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toMatch(/a recipe app.*brief\.md/s)
  })

  test('where it can’t start, the person is told what to type', async ($, on) => {
    const dropped = await atTable(on, undefined, { drops: true })

    await factory($, 'a recipe app')
    await dropped.clock.advance(1)
    expect(dropped.notices()).toHaveLength(1)
    expect(dropped.notices()[0]).toMatch(/did not start.*go on with the factory/i)
  })

  /** As in the terminal, where a typed command's prompt is heard at once. */
  const typedOver = async (
    line: Line,
    submit: () => Promise<{ drop?: string }>,
    after: (ms: number, run: () => void) => void = () => {},
    design: typeof GOOD = GOOD,
  ) => {
    const { files, store } = await projectAt(line, design)
    const over = engineOver(files, new Map(Object.entries(store)))

    return {
      ...over,
      session: { ...over.session, append: async () => ({}) },
      prompt: { submit },
      clock: { now: async () => 0, after },
    } as unknown as typeof over
  }

  for (const [name, line, said] of [
    ['the brief', briefReady(), /^Brief is approved\. The line is at Design\. /],
    ['the design', designReady(), /^Design is approved\. The line is at Build\. /],
  ] as const) {
    test(`the answer to approving ${name} says so too`, async () => {
      const engine = await typedOver(line, async () => ({ drop: 'not now' }))
      const text = await act(engine, { do: 'approve' })

      expect(text).toMatch(said)
      expect(text).toContain(
        'Claude did not start by itself. Type: go on with the factory line',
      )
      expect(text).not.toMatch(/Claude (?:starts|makes|finishes|replaces|asks)/)
    })
  }

  test('approving the brief says how long the design takes and how to leave it to work', async () => {
    const engine = await typedOver(briefReady(), async () => ({}), () => {}, {
      '/work/.factory/brief.md': BRIEF,
    })
    const text = await act(engine, { do: 'approve' })

    expect(text).toMatch(/That can take [\w ]+\./)
    expect(text).toContain(
      'If it asks to write its files, choose “accept edits”, and you can leave it to work.',
    )
  })

  test('an answer is not kept waiting for a prompt that waits', async () => {
    const waits: number[] = []
    const engine = await typedOver(
      designReady(),
      () => new Promise(() => {}),
      (ms, run) => {
        waits.push(ms)
        run()
      },
    )

    expect(await act(engine, { do: 'approve' })).toMatch(/Claude starts building now/)
    expect(waits).toEqual([500])
  })

  test('refused twice is told of too', async ($, on) => {
    const { clock, notices } = await atTable(on, undefined, {
      isHeld: () => true,
    })

    await factory($, 'a recipe app')
    expect(notices()).toEqual([])
    await clock.advance(1)
    expect(notices()).toHaveLength(1)
  })

  test('back to where the line is starts Claude again and loses nothing', async ($, on) => {
    const { line, files, kept, prompts, clock } = await atTable(on, atDesign())
    await $.session.start({ cwd: '/work', surface: null, isInteractive: false })
    files['/work/a.ts'] = 'x'
    const before = { ...files }
    const records = new Map(kept)

    expect(await factory($, 'back design')).toMatch(/goes on/)
    await clock.advance(1)
    expect(prompts).toEqual(['Go on with the design.'])
    expect(line()).toEqual(atDesign())
    expect(files).toEqual(before)
    expect(new Map(kept)).toEqual(records)
    expect(await factory($, 'status')).toMatch(/a\.ts/)
  })
})

describe('/factory approve: the same checks as ready', () => {
  test('a design changed since it was ready is checked again', async ($, on) => {
    const { line, files } = await atTable(on, designReady())
    files['/work/.factory/design/screens/home.html'] =
      '<link href="../tokens.css"><section data-state="default" style="gap:3px">'

    expect(await factory($, 'approve')).toMatch(
      /can’t be approved yet.*1\. home has a value written out by hand, 3px, and not taken from the design system\./s,
    )
    expect(line()).toEqual(designReady())
  })

  test('so is a brief', async ($, on) => {
    const { line, files } = await atTable(on, briefReady())
    files['/work/.factory/brief.md'] = BRIEF.replace('## Feel', 'Feel')

    expect(await factory($, 'approve')).toMatch(/1\. The brief is not in the form the factory reads, in 1 place\./)
    expect(line()).toEqual(briefReady())
  })

  test('files changed after the check are not what is approved', async ($, on) => {
    let isChecked = false
    const table = await atTable(on, designReady(), {
      misses: key => {
        if (key === 'approvals:/work' && !isChecked) {
          isChecked = true
          table.files['/work/.factory/design/system.md'] = 'Other.'
        }
        return false
      },
    })

    // Nothing says that it is approved and that Claude builds: it is not so.
    const { prompts } = table
    const answer = await factory($, 'approve')

    expect(answer).toBe(
      'The design’s files changed just as you approved it, so the approval does not hold. Look at it as it is now, then approve it again.',
    )
    expect(prompts).toEqual([])
    expect(await factory($)).toMatch(/at Design.*changed after you approved/)
  })
})

describe('/factory approve: a station changed after it was handed over', () => {
  const SYSTEM = '/work/.factory/design/system.md'
  const BRIEF_FILE = '/work/.factory/brief.md'
  const again = (version: number) =>
    `The design’s files changed after it was handed over, so it is not what was checked then. It is checked again and is version ${version} now: look at it as it is now, then approve it.`

  test('the station keeps the print it became ready with', async ($, on) => {
    const { line, files } = await atTable(on, atDesign())

    await station($, { action: 'ready' })
    expect(line()?.readyPrint).toBe(
      await fingerprint(engineOver(files), '/work', 'design'),
    )
  })

  test('a design: refused once, handed over at the next version, then approved', async ($, on) => {
    const { line, files, prompts, clock } = await atTable(on, atDesign())

    await station($, { action: 'ready' })
    await clock.advance(60_000)
    files[SYSTEM] = '# System\nCooler.\n'

    expect(await factory($, 'approve')).toBe(again(2))
    expect(line()).toMatchObject({
      station: 'design',
      systemVersion: 2,
      status: { design: 'ready' },
      readyPrint: await fingerprint(engineOver(files), '/work', 'design'),
    })
    expect(prompts).toEqual([])
    // Handed over anew, it is held as long as any that has just become ready:
    // a second approve sent with the first is not one of what was looked at.
    for (const origin of [{ kind: 'composer' }, { kind: 'bridge' }] as const) {
      expect(await factory($, 'approve', origin)).toMatch(/ready just now/)
    }
    expect(line()?.station).toBe('design')
    await clock.advance(3001)
    expect(await factory($, 'approve')).toMatch(/Design is approved/)
    expect(line()?.station).toBe('build')
    expect(line()?.readyPrint).toBeUndefined()
  })

  test('a brief the same', async ($, on) => {
    const { line, files, clock } = await atTable(on, atBrief())

    await station($, { action: 'ready' })
    files[BRIEF_FILE] = BRIEF.replace('Calm.', 'Loud.')

    expect(await factory($, 'approve')).toBe(
      'The brief’s file changed after it was handed over, so it is not what was checked then. It is checked again: look at it as it is now, then approve it.',
    )
    expect(line()?.status.brief).toBe('ready')
    expect(await factory($, 'approve')).toMatch(/ready just now/)
    await clock.advance(3001)
    expect(await factory($, 'approve')).toMatch(/Brief is approved/)
  })

  test('changed into something unfit, it says both', async ($, on) => {
    const { line, files } = await atTable(on, atDesign())

    await station($, { action: 'ready' })
    files[SYSTEM] = ''

    expect(await factory($, 'approve')).toMatch(
      /^The design’s files changed after it was handed over\. Design can’t be approved yet\. Ask Claude to fix this:\n1\. The description of the design system is empty\./,
    )
    expect(line()).toMatchObject({ systemVersion: 1, status: { design: 'ready' } })
  })

  test('from the studio one change costs one refusal, though the picture was of the files before', async ($, on) => {
    const { kept, files } = await atTable(on, atDesign())
    const over = engineOver(files, kept)
    let now = 0
    const engine = {
      ...over,
      session: { ...over.session, append: async () => ({}) },
      prompt: { submit: async () => ({}) },
      clock: { now: async () => now },
    } as unknown as typeof over
    const drawn = await fingerprint(engine, '/work', 'design')

    await handOff(engine, 'ready', undefined)
    now += 60_000
    files[SYSTEM] = '# System\nCooler.\n'

    // Drawn before the change: handed over again at once, and told so.
    expect(
      await actOnPress(engine, {
        do: 'approve',
        seen: { station: 'design', systemVersion: 1, print: drawn },
      }),
    ).toEqual({ is: 'refused', text: again(2) })
    now += 60_000
    expect(
      await actOnPress(engine, {
        do: 'approve',
        seen: {
          station: 'design',
          systemVersion: 2,
          print: await fingerprint(engine, '/work', 'design'),
        },
      }),
    ).toMatchObject({ is: 'done' })
  })

  test('files changed while Approve checks: refused, and handed over again', async ($, on) => {
    let isChanged = false
    const table = await atTable(on, atDesign(), {
      misses: key => {
        // The files are listed for strays once the checks are through.
        if (key.startsWith('baseline:') && isReady && !isChanged) {
          isChanged = true
          table.files[SYSTEM] = '# System\nCooler.\n'
        }
        return false
      },
    })
    let isReady = false

    await station($, { action: 'ready' })
    await factory($, 'accept')
    isReady = true
    for (const key of [...table.kept.keys()]) {
      if (key.startsWith('baseline:')) table.kept.delete(key)
    }

    expect(await factory($, 'approve')).toBe(again(2))
    expect(isChanged).toBe(true)
    expect(table.prompts).toEqual([])
    expect(table.line()).toMatchObject({ station: 'design', systemVersion: 2 })
  })

  test('a change the factory made for the person is handed over by itself', async ($, on) => {
    const { line, files } = await atTable(on, designReady())

    files[SYSTEM] = '# System\nCooler.\n'
    // A line from before the print was kept has none to compare with.
    expect(line()?.readyPrint).toBeUndefined()
    expect(await factory($, 'approve')).toMatch(/Design is approved/)
  })
})

describe('/factory approve: one sent before there was anything to see', () => {
  for (const kind of ['sdk', 'bridge'] as const) {
    test(`${kind}: refused within 3 seconds of the turn’s end`, async ($, on) => {
      const { line, clock } = await atTable(on, atDesign())

      await station($, { action: 'ready' })
      await clock.advance(5000)
      await endTurn($)
      await clock.advance(2900)
      expect(await factory($, 'approve', { kind })).toBe(
        'It became ready just now. Have a look first, then type /factory approve again.',
      )
      expect(line()).toMatchObject(designReady())
      await clock.advance(200)
      expect(await factory($, 'approve', { kind })).toMatch(/Design is approved/)
    })
  }

  test('a later turn holds nothing back', async ($, on) => {
    const { clock } = await atTable(on, atDesign())

    await station($, { action: 'ready' })
    await endTurn($)
    await clock.advance(4000)
    await endTurn($)
    expect(await factory($, 'approve', { kind: 'sdk' })).toMatch(
      /Design is approved/,
    )
  })

  test('at a keyboard it runs at once, so it is meant', async ($, on) => {
    const { commands } = await atTable(on, atBrief())
    await $.session.start({ cwd: '/work', surface: null, isInteractive: false })

    expect(commands[0]).toMatchObject({ name: 'factory', immediate: true })
    await station($, { action: 'ready' })
    await endTurn($)
    expect(await factory($, 'approve')).toMatch(/Brief is approved/)
  })
})

describe('an approval that lapsed', () => {
  test('files changed: status and Claude are told why', async ($, on) => {
    const { files } = await atTable(on, atBuild())
    files['/work/.factory/design/system.md'] = 'Other.'

    expect(await factory($)).toMatch(/at Design.*changed after you approved/)
    expect((await submitted($, 'hi')).context?.[0]).toMatch(
      /approved it before.*files changed since/,
    )
  })

  test('a machine with no record needs two approvals and no work', async ($, on) => {
    const { line, prompts, told, kept, clock } = await atTable(
      on,
      await withPrint(atBuild()),
    )
    kept.clear()

    expect(await factory($)).toMatch(/at Brief.*no record of your approval/)
    expect((await submitted($, 'hi')).context?.[0]).toMatch(/no record/)
    prompts.length = 0

    expect(await factory($, 'approve')).toMatch(
      /Brief is approved.*design is already here.*\/factory approve/,
    )
    expect(line()).toMatchObject({
      station: 'design',
      status: { design: 'ready' },
      systemVersion: 1,
    })
    await clock.advance(1)
    expect([prompts, told()]).toEqual([[], []])
    await clock.advance(3000)
    expect(await factory($, 'approve')).toMatch(/Design is approved/)
    expect(line()?.station).toBe('build')
  })

  test('with a design that fails its checks there is work', async ($, on) => {
    const { line, files, told, kept } = await atTable(
      on,
      await withPrint(atBuild()),
    )
    kept.clear()
    delete files['/work/.factory/design/screens/home.html']

    await factory($, 'approve')
    expect(line()).toMatchObject({
      station: 'design',
      status: { design: 'working' },
    })
    expect(told()).toHaveLength(1)
  })

  test('a changed brief sends the design back to work, and says so', async ($, on) => {
    const { files } = await atTable(on, atBuild())
    files['/work/.factory/brief.md'] = `${BRIEF}\nMore.`

    expect(await factory($, 'approve')).toMatch(
      /Brief is approved.*asks what should change in the design you have/,
    )
  })
})

describe('a design that is there, on a machine with no record', () => {
  for (const kind of ['composer', 'bridge', 'sdk'] as const) {
    test(`${kind}: a second approve at once is refused`, async ($, on) => {
      const { line, kept, clock } = await atTable(
        on,
        await withPrint(atBuild()),
      )
      kept.clear()

      await factory($, 'approve', { kind })
      expect(await factory($, 'approve', { kind })).toBe(
        'It became ready just now. Have a look first, then type /factory approve again.',
      )
      expect(line()?.station).toBe('design')
      await clock.advance(3100)
      expect(await factory($, 'approve', { kind })).toMatch(/Design is approved/)
    })
  }

  test('two sent together approve the brief alone', async ($, on) => {
    const { line, kept } = await atTable(on, await withPrint(atBuild()))
    kept.clear()

    await Promise.all([factory($, 'approve'), factory($, 'approve')])
    expect(line()?.station).toBe('design')
  })

  test('what a pane showed is enough by itself', async ($, on) => {
    const { kept, files } = await atTable(on, await withPrint(atBuild()))
    kept.clear()
    const over = engineOver(files, kept)
    const engine = {
      ...over,
      session: { ...over.session, append: async () => ({}) },
      prompt: { submit: async () => ({}) },
      clock: { now: async () => 0 },
    } as unknown as typeof over

    await act(engine, { do: 'approve' })
    expect(await act(engine, { do: 'approve' })).toMatch(/ready just now/)

    const { text } = await actOnPress(engine, {
      do: 'approve',
      seen: { station: 'design', systemVersion: 1 },
    })

    expect(text).toMatch(/Design is approved/)
  })

  test('one that was ready there is ready here', async ($, on) => {
    const { line, kept } = await atTable(on, await withPrint(designReady()))
    kept.clear()

    expect(await factory($, 'approve')).toMatch(/already here/)
    expect(line()?.status.design).toBe('ready')
  })

  test('one still at work there goes on being worked on', async ($, on) => {
    const { line, kept, told } = await atTable(on, await withPrint(atDesign()))
    kept.clear()

    expect(await factory($, 'approve')).toMatch(/Claude finishes them/)
    expect(line()).toMatchObject({
      status: { design: 'working' },
      systemVersion: 0,
    })
    expect(told()).toHaveLength(1)
  })

  test('nor is one of a brief changed since', async ($, on) => {
    const { line, kept, files } = await atTable(on, await withPrint(atBuild()))
    kept.clear()
    files['/work/.factory/brief.md'] = `${BRIEF}\nBy voice only.`

    expect(await factory($, 'approve')).toMatch(/asks what should change/)
    expect(line()?.status.design).toBe('working')
  })

  test('nor one of a line from before the brief left its print', async ($, on) => {
    const { line, kept } = await atTable(on, atBuild())
    kept.clear()

    await factory($, 'approve')
    expect(line()?.status.design).toBe('working')
  })

  test('approving the brief leaves its print in line.json', async ($, on) => {
    const { files } = await atTable(on, briefReady())

    await factory($, 'approve')
    expect(JSON.parse(files[LINE_FILE] as string).briefPrint).toBe(
      (await withPrint(atDesign())).briefPrint,
    )
  })
})

describe('what the person is told of design files already there', () => {
  test('those of another app are replaced', async ($, on) => {
    const { files, told } = await atTable(on, briefReady(), { files: GOOD })
    files['/work/.factory/brief.md'] = BRIEF.replace('`home`', '`clock`')
      .replace('`split`', '`players`')
      .replace('`history`', '`settings`')

    expect(await factory($, 'approve')).toMatch(
      /are for another brief, so Claude replaces them/,
    )
    expect(told()[0]).toMatch(/from another brief.*replace them all/)
  })

  test('those of a design begun are finished', async ($, on) => {
    const { files, told } = await atTable(on, briefReady())
    files['/work/.factory/design/flows.md'] = '## Split\n1. [home] Type it\n'

    expect(await factory($, 'approve')).toMatch(
      /Claude finishes them, or replaces them if they are for another app/,
    )
    expect(told()[0]).toMatch(/unfinished.*go on from them/)
  })

  test('a design that was ready before is asked about', async ($, on) => {
    const { told } = await atTable(on, designReady())

    await factory($, 'back brief')
    await station($, { action: 'ready' })
    expect(await factory($, 'approve')).toMatch(
      /asks what should change in the design you have/,
    )
    expect(told().at(-1)).toMatch(/[Aa]sk the person what should change/)
  })
})

describe('what a pane needs', () => {
  test('approve is of what the person saw', () => {
    const seen = { station: 'design', systemVersion: 1 } as const

    expect(isUnseen(designReady(), seen)).toBe(false)
    expect(isUnseen(designReady(), undefined)).toBe(false)
    expect(isUnseen(designReady(), { ...seen, systemVersion: 0 })).toBe(true)
    expect(isUnseen(briefReady(), seen)).toBe(true)
  })

  test('the line is shown after each move and gone at the end', async ($, on) => {
    const { shownLine, line } = await atTable(on, atBrief())

    await station($, { action: 'ready' })
    expect(shownLine()).toMatchObject(briefReady())
    await factory($, 'approve')
    expect(shownLine()).toEqual(line())
    await factory($, 'end')
    expect(shownLine()).toBeNull()
  })
})

describe('small answers', () => {
  test('back names only where the line has been', async ($, on) => {
    await atTable(on, briefReady())

    for (const args of ['back', 'back nowhere']) {
      const text = await factory($, args)
      expect(text, args).toContain('/factory back brief')
      expect(text, args).not.toMatch(/design|ship/)
    }
    expect(await factory($, 'back brief')).not.toMatch(/again/)
  })

  test('accept with too many files says approving still works', async ($, on) => {
    const { files } = await atTable(on, atBrief())
    for (let at = 0; at <= 5000; at++) files[`/work/many/${at}`] = ''

    expect(await factory($, 'accept')).toBe(
      'There is nothing to accept: the project has too many files to check. You can approve without it.',
    )
  })

  test('status says how to look at what is ready', async ($, on) => {
    await atTable(on, designReady())
    expect(await factory($)).toMatch(/shows the empty, loading and error looks.*phone layout/)
  })

  test('and that Claude can show the brief', async ($, on) => {
    await atTable(on, briefReady())
    expect(await factory($)).toMatch(/ask Claude to show it here/)
  })

  test('a design reopened with nothing to change: how to keep it is said', async ($, on) => {
    await atTable(on, { ...atDesign(), systemVersion: 1 })

    expect(await factory($, 'approve')).toBe(
      'The design is not finished yet. If Claude has asked you something, answer it. If it has stopped, /factory back design sets it going again. If nothing should change, tell Claude to keep it as it is.',
    )
    expect(await factory($, 'status')).toContain(
      'If nothing should change, tell Claude to keep it as it is.',
    )
  })

  test('of a station never ready there is nothing to keep', async ($, on) => {
    await atTable(on, atDesign())

    expect(await factory($, 'approve')).toBe(
      'The design is not finished yet. If Claude has asked you something, answer it. If it has stopped, /factory back design sets it going again.',
    )
  })

  test('work not finished is not called going on', async ($, on) => {
    await atTable(on, atBrief())
    expect(await factory($)).toMatch(
      /not finished yet.*answer it.*\/factory back brief/,
    )
  })

  test('going back to Brief forgets the critique, to Design keeps it', async ($, on) => {
    const { critique } = await atTable(on, designReady())
    await station($, { action: 'critique', critique: CRITIQUE })

    await factory($, 'back design')
    expect(critique()).toMatchObject({ systemVersion: 1 })
    await factory($, 'back brief')
    expect(critique()).toBeUndefined()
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
