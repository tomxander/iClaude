import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

import type { Line } from '../../types'
import { recordApproval } from '../../hooks/line/keep'
import { CHROME } from '../fixtures/browser'
import { engineOver } from '../fixtures/files'
import { atBuild, atDesign, designReady } from '../fixtures/lines'
import { endTurn, has, mountedAs, read, startTurn } from '../fixtures/pane'
import { factory, station } from '../fixtures/person'
import {
  ask,
  at,
  atStudio,
  DESIGN,
  drawn,
  field,
  mounted,
  settled,
  VARIANTS,
  waits,
} from '../fixtures/studio'
import type { World } from '../fixtures/studio'

const CHANGE = 'Change the home screen (default, 390px): bigger buttons'
const TYPED = 'make the change I asked for'
const NOT_MADE =
  'Claude has not made your change to home yet. Approve the design once it is done.'
const DROPPED =
  'Claude did not start on your change to home. Ask again, or approve the design as it is.'
const STILL =
  'What you asked last has not reached Claude yet. Wait a moment, then try again.'
const DONT = 'don\'t call "revise"'

const turn = ($: Engine, text: string, turnId = 't9') =>
  $.turn.start({ text, turnId })

const submit = ($: Engine, text: string) =>
  $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })

/** A change asked for while a turn of something else runs. */
async function asked($: Engine, on: On, line: Line, world: World = {}) {
  const { drops, ...prompt } = waits()
  const table = await atStudio(on, line, { ...world, drops })
  const ui = await mounted($)
  await startTurn($)
  const asking = ask(ui, 'bigger buttons')
  await settled(table)
  // A press that outlives its test finds the mod gone.
  await asking

  return { table, ui, ...prompt }
}

/** The same, dropped as by Escape. */
async function dropped($: Engine, on: On, line: Line, world?: World) {
  const { isDropped, ...all } = await asked($, on, line, world)
  isDropped()
  await settled(all.table)
  await endTurn($)
  await all.table.clock.advance(4000)

  return all
}

describe('a dropped request, and the words the factory gave for it', () => {
  test('at a design handed over since: it is at work again, and Approve waits', async ($, on) => {
    const { table, ui, isDropped } = await asked($, on, atDesign())
    await station($, { action: 'ready' })
    await endTurn($)
    isDropped()
    await settled(table)
    await table.clock.advance(4000)
    expect(await read(ui)).toContain(DROPPED)

    await turn($, TYPED)
    await settled(table)
    expect(table.line()?.status.design).toBe('working')
    expect(await read(ui)).toContain('Claude is changing home')
    expect(await read(ui)).not.toContain('did not start')
    expect(await has(ui, 'approve')).toBe(false)
    expect(await factory($, 'approve')).toBe(NOT_MADE)
    // Claude has the words, and that the design is at work for them.
    expect(table.told().at(-1)).toContain(CHANGE)
    expect(table.told().at(-1)).toContain(DONT)
    expect((await field(ui))?.props.value).toBeUndefined()
  })

  test('at a design given back as ready', async ($, on) => {
    const { table, ui } = await dropped($, on, designReady())
    await turn($, `${TYPED[0]!.toUpperCase()}${TYPED.slice(1)}, please`)
    await settled(table)
    expect(table.line()?.status.design).toBe('working')
    expect(await has(ui, 'approve')).toBe(false)
    expect(table.told().at(-1)).toContain(CHANGE)
  })

  test('at a design at work: the notice goes, and stays gone', async ($, on) => {
    const { table, ui } = await dropped($, on, atDesign())
    expect(await read(ui)).toContain('Claude did not start')
    await turn($, TYPED)
    await settled(table)
    expect(await read(ui)).toContain('Claude is changing home')
    await endTurn($)
    await table.clock.advance(70_000)
    expect(await read(ui)).not.toContain('did not start')
  })

  test('its whole words, sent again, count too', async ($, on) => {
    const { table } = await dropped($, on, designReady())
    await turn($, CHANGE)
    await settled(table)
    expect(table.line()?.status.design).toBe('working')
  })

  test('any other turn ends the notice and leaves the design; Claude hears of it', async ($, on) => {
    const { table, ui } = await dropped($, on, designReady())
    await turn($, 'What is a token?')
    await settled(table)

    expect(table.line()?.status.design).toBe('ready')
    expect(table.line()?.systemVersion).toBe(1)
    expect(await read(ui)).not.toContain('did not start')
    expect(await has(ui, 'approve')).toBe(true)
    expect(table.told().at(-1)).toContain('never reached you')
    expect(table.told().at(-1)).toContain(CHANGE)
    expect(table.told().at(-1)).toContain('"revise"')
    expect(table.told().join('\n')).not.toContain(DONT)
  })

  test('one dropped with no turn on: the last word is that it was not begun', async ($, on) => {
    const table = await atStudio(on, designReady(), { drops: true })
    await ask(await mounted($), 'bigger buttons')
    await settled(table)
    await turn($, 'What is a token?')
    await settled(table)
    expect(table.told().at(-1)).toContain('never reached you')
    expect(table.told().at(-1)).toContain('no longer holds')
  })

  test('Claude has it beside the prompt that is typed, and once', async ($, on) => {
    const typed: (readonly string[] | undefined)[] = []
    on('prompt.submit', { origin: { kind: 'composer' } }, (_$, e) => {
      typed.push(e.context)

      return { text: e.text, context: e.context }
    })
    const { table } = await dropped($, on, designReady())
    const before = table.told().length
    await submit($, TYPED)
    await turn($, TYPED)
    await settled(table)
    expect(typed[0]?.join('\n')).toContain(CHANGE)
    expect(typed[0]?.join('\n')).toContain(DONT)
    expect(table.told()).toHaveLength(before)
    expect(table.line()?.status.design).toBe('working')
  })

  test('so it has that another prompt is not the request', async ($, on) => {
    const typed: (readonly string[] | undefined)[] = []
    on('prompt.submit', { origin: { kind: 'composer' } }, (_$, e) => {
      typed.push(e.context)

      return { text: e.text, context: e.context }
    })
    const { table } = await dropped($, on, designReady())
    const before = table.told().length
    await submit($, 'What is a token?')
    await turn($, 'What is a token?')
    await settled(table)
    expect(typed[0]?.join('\n')).toContain('never reached you')
    expect(typed[0]?.join('\n')).not.toContain(DONT)
    expect(table.told()).toHaveLength(before)
    // It is over: the next prompt says no more of it.
    await submit($, 'And a type scale?')
    expect(typed[1]?.join('\n')).not.toContain('never reached you')
  })

  test('the notice outlives a handover by the turn that runs', async ($, on) => {
    const { table, ui, isDropped } = await asked($, on, atDesign())
    isDropped()
    await settled(table)
    await station($, { action: 'ready' })
    await endTurn($)
    await table.clock.advance(4000)
    expect(await read(ui)).toContain(DROPPED)
    await turn($, TYPED)
    await settled(table)
    expect(table.line()?.status.design).toBe('working')
  })
})

describe('a dropped request that is asked for again', () => {
  test('takes the place of the first, of which Claude hears nothing', async ($, on) => {
    let drops = true
    const table = await atStudio(on, designReady(), { drops: () => drops })
    const ui = await mounted($)
    await ask(ui, 'bigger buttons')
    await settled(table)
    drops = false
    await ask(ui, 'smaller buttons')
    await settled(table)
    expect(await read(ui)).toContain('Claude is changing home')
    await turn($, table.prompts[0]!)
    await settled(table)
    expect(table.line()?.status.design).toBe('working')
    expect(table.told().at(-1)).toContain(DONT)
    expect(table.told().join('\n')).not.toContain('never reached')
  })
})

describe('a request dropped at a design that was ready', () => {
  test('gives it back as it was, with Approve', async ($, on) => {
    const { table, ui } = await dropped($, on, designReady())

    expect(table.line()?.status.design).toBe('ready')
    expect(table.line()?.systemVersion).toBe(1)
    expect(await read(ui)).toContain(DROPPED)
    expect(await has(ui, 'approve')).toBe(true)
    expect(await has(ui, 'variants')).toBe(true)
    expect((await field(ui))?.props.value).toBe('bigger buttons')
    expect(await factory($, 'approve')).toContain('Design is approved')
  })

  test('with nobody at work too, of variants', async ($, on) => {
    const table = await atStudio(on, designReady(), { drops: true })
    const ui = await mounted($)
    await ui.press({ key: 'variants' })
    await settled(table)
    expect(table.line()?.status.design).toBe('ready')
    expect(await read(ui)).toContain(
      'Claude did not start on the 3 variants of home.',
    )
    expect(await has(ui, 'approve')).toBe(true)
  })

  test('not where the files changed meanwhile', async ($, on) => {
    const { table, ui, isDropped } = await asked($, on, designReady())
    table.files[at('home')] += '<p>more</p>'
    isDropped()
    await settled(table)
    await endTurn($)
    expect(table.line()?.status.design).toBe('working')
    expect(await has(ui, 'approve')).toBe(false)
    expect(await has(ui, 'check')).toBe(true)
  })

  test('not over a line that another session wrote since', async ($, on) => {
    const { table, isDropped } = await asked($, on, designReady())
    const theirs = JSON.stringify({ ...table.line()!, idea: 'theirs' })
    table.writeKept('line:/work', theirs)
    isDropped()
    await settled(table)
    expect(table.kept.get('line:/work')).toBe(theirs)
  })
})

describe('one dropped at a design that needed approval again', () => {
  const AGAIN =
    'It changed after you approved it, so it needs your approval again'

  /** Approved, and a screen changed by hand since. */
  const lapsed = async ($: Engine, on: On) => {
    const { drops, isDropped } = waits()
    const table = await atStudio(on, designReady(), { drops })
    const ui = await mounted($)
    await recordApproval(engineOver(table.files, table.kept), '/work', 'design')
    table.writeKept('line:/work', JSON.stringify(atBuild()))
    table.files[at('home')] += '<p>by hand</p>'
    await startTurn($)
    await endTurn($)
    expect(await read(ui)).toContain(AGAIN)
    const before = table.kept.get('line:/work')
    await startTurn($)
    const asking = ask(ui, 'bigger buttons')
    await settled(table)
    await asking
    expect(table.line()?.status.design).toBe('working')

    return { table, ui, isDropped, before }
  }

  test('gives that back, with its reason', async ($, on) => {
    const { table, ui, isDropped, before } = await lapsed($, on)
    isDropped()
    await settled(table)
    await endTurn($)
    await table.clock.advance(4000)

    expect(JSON.parse(String(table.kept.get('line:/work')))).toEqual(
      JSON.parse(String(before)),
    )
    expect(await read(ui)).toContain('needs your approval again')
    expect(await read(ui)).toContain(AGAIN)
    expect(await read(ui)).toContain(DROPPED)
    expect(await factory($, 'status')).toContain(AGAIN)
    expect(await has(ui, 'approve')).toBe(true)
    // The words for it count still.
    await turn($, TYPED)
    await settled(table)
    expect(table.line()?.status.design).toBe('working')
    expect(await read(ui)).toContain('Claude is changing home')
  })

  test('and app files are held back as before', async ($, on) => {
    const { table, isDropped } = await lapsed($, on)
    isDropped()
    await settled(table)
    await endTurn($)
    const { deny } = (await $.tool.call({
      tool: 'Write',
      file_path: '/work/app.ts',
      content: 'x',
    })) as { deny?: string }
    expect(deny).toBeDefined()
    expect([...table.kept.keys()].some(key => key.startsWith('baseline'))).toBe(
      true,
    )
  })
})

describe('commands while a request waits', () => {
  test('/factory approve names it, at a design at work too', async ($, on) => {
    await asked($, on, atDesign())
    expect(await factory($, 'approve')).toBe(NOT_MADE)
    expect(await factory($, 'status')).toContain(
      'Claude has not made your change to home yet.',
    )
  })

  for (const to of ['design', 'brief']) {
    test(`/factory back ${to} does not take its place`, async ($, on) => {
      const { table, ui } = await asked($, on, atDesign())
      expect(await factory($, `back ${to}`)).toBe(STILL)
      await station($, { action: 'ready' })
      await table.clock.advance(4000)
      expect(await has(ui, 'approve')).toBe(false)
      expect(await factory($, 'approve')).toBe(NOT_MADE)
      // Handed over, and still it waits.
      expect(await factory($, `back ${to}`)).toBe(STILL)
      await endTurn($)
      await turn($, CHANGE)
      await settled(table)
      expect(table.line()?.status.design).toBe('working')
    })
  }

  test('/factory accept leaves it waiting', async ($, on) => {
    const { table } = await asked($, on, atDesign())
    table.files['/work/app.ts'] = 'x'
    await factory($, 'accept')
    expect(await factory($, 'approve')).toBe(NOT_MADE)
  })

  test('/factory end ends it with the line', async ($, on) => {
    const { table, ui, goes } = await asked($, on, atDesign())
    await factory($, 'end')
    await endTurn($)
    goes()
    await turn($, CHANGE)
    await settled(table)
    expect(await read(ui)).not.toContain('Claude is changing')
    expect(table.told().join('\n')).not.toContain(DONT)
  })
})

describe('a request and the line of another session', () => {
  test('past Design Claude is not told that the design is at work', async ($, on) => {
    const { table, goes } = await asked($, on, designReady())
    const line = table.line()!
    table.writeKept(
      'line:/work',
      JSON.stringify({
        ...line,
        station: 'build',
        status: { ...line.status, design: 'approved', build: 'working' },
      }),
    )
    await recordApproval(engineOver(table.files, table.kept), '/work', 'design')
    await endTurn($)
    goes()
    await turn($, CHANGE)
    await settled(table)
    expect(table.line()?.station).toBe('build')
    expect(table.told().join('\n')).not.toContain(DONT)
    expect(table.told().at(-1)).toContain('The design is not at work for it')
  })
})

describe('what Claude is told of a request', () => {
  test('comes with its own turn, not into the one that runs', async ($, on) => {
    const { table, goes } = await asked($, on, designReady())
    expect(table.told()).toEqual([])
    await endTurn($)
    await turn($, 'What is a token?', 't2')
    await settled(table)
    expect(table.told()).toEqual([])
    await endTurn($)
    goes()
    await turn($, CHANGE, 't3')
    await settled(table)
    expect(table.told()).toHaveLength(1)
    expect(table.told()[0]).toContain('factory:designer')
    expect(table.told()[0]).toContain(DONT)
  })

  test('of an approval too', async ($, on) => {
    const { drops, goes } = waits()
    const table = await atStudio(on, designReady(), { drops })
    const ui = await mounted($)
    await startTurn($)
    await ui.press({ key: 'approve' })
    await settled(table)
    expect(table.line()?.station).toBe('build')
    expect(table.told()).toEqual([])
    await endTurn($)
    goes()
    await turn($, 'Go on with the app.')
    await settled(table)
    expect(table.told()).toHaveLength(1)
    expect(table.told()[0]).toContain('The person approved the design.')
  })

  test('one whose words a hook changed gets it as well', async ($, on) => {
    const { table, goes } = await asked($, on, designReady())
    await endTurn($)
    await turn($, 'reworded')
    goes()
    await settled(table)
    expect(table.told()).toHaveLength(1)
    expect(table.told()[0]).toContain(DONT)
  })

  test('and is not lost where the line moves before', async ($, on) => {
    const { drops, goes } = waits()
    const table = await atStudio(on, atDesign(), { drops })
    delete table.files[CHROME]
    const ui = await mounted($)
    await drawn(table)
    await startTurn($)
    await ui.press({ key: 'browser' })
    await station($, { action: 'ready' })
    expect(table.told()).toEqual([])
    await endTurn($)
    goes()
    await turn(
      $,
      'Get a browser for the pictures in the design studio: Chromium by Playwright, a download of about 170 MB. Ask me before you download it.',
    )
    await settled(table)
    expect(table.told()).toHaveLength(1)
    expect(table.told()[0]).toContain('playwright install')
  })
})

describe('a session that has not touched the design', () => {
  const ALONE = 'If no other session is on it, have Claude finish it here.'
  const ELSEWHERE = /nother session/

  test('says what is known, and how to go on here', async ($, on) => {
    const table = await atStudio(on, atDesign())
    const ui = await mounted($)
    await $.session.start({ cwd: '/work', surface: null, isInteractive: false })

    expect(await read(ui)).toContain('Design 2/5 · not finished yet')
    expect(await read(ui)).toContain('The design is not finished yet')
    expect(await read(ui)).toContain(ALONE)
    expect(await read(ui)).not.toMatch(ELSEWHERE)
    expect(await has(ui, 'variants')).toBe(false)
    await ui.press({ key: 'check' })
    await settled(table)
    expect(table.prompts).toHaveLength(1)
    await turn($, table.prompts[0]!)
    await endTurn($)
    // It is this one's now.
    expect(await read(ui)).toContain('The design is not finished yet')
    expect(await read(ui)).not.toContain(ALONE)
  })

  test('the pane of the line says so too, and states no other as a fact', async ($, on) => {
    await atStudio(on, atDesign())
    const ui = await mountedAs('factory', $)
    expect(await read(ui)).toContain('The design is not finished yet')
    expect(await read(ui)).toContain('Another session may be on it.')
    await startTurn($)
    await endTurn($)
    expect(await read(ui)).not.toMatch(ELSEWHERE)
  })

  test('a turn of its own makes the design its own work', async ($, on) => {
    const table = await atStudio(on, atDesign(), { files: VARIANTS })
    const ui = await mounted($)
    await turn($, 'go on with the factory line')
    await endTurn($)

    expect(await read(ui)).toContain('The design is not finished yet')
    expect(await read(ui)).not.toContain(ALONE)
    // So a choice hands it over.
    await ui.press({ key: 'look-a' })
    await ui.press({ key: 'use' })
    await drawn(table)
    expect(table.line()?.status.design).toBe('ready')
  })

  test('the turn of an agent does not', async ($, on) => {
    await atStudio(on, atDesign())
    const ui = await mounted($)
    await $.turn.start({ text: 'x', turnId: 't1', agentId: 'a1' })
    expect(await read(ui)).toContain(ALONE)
  })

  test('nor one that began while the design was ready', async ($, on) => {
    const table = await atStudio(on, designReady())
    const ui = await mounted($)
    await startTurn($)
    await endTurn($)
    table.writeKept(
      'line:/work',
      JSON.stringify({ ...table.line()!, status: atDesign().status }),
    )
    await $.session.start({ cwd: '/work', surface: null, isInteractive: false })
    await ui.press({ key: 'next' })
    expect(await read(ui)).toContain(ALONE)
  })

  test('hands nothing over by a choice, and says what to do', async ($, on) => {
    const table = await atStudio(on, atDesign(), { files: VARIANTS })
    const ui = await mounted($)
    await ui.press({ key: 'look-a' })
    await ui.press({ key: 'use' })
    await settled(table)
    expect(table.line()?.status.design).toBe('working')
    expect(await read(ui)).toContain('A is the home screen now.')
    expect(await read(ui)).toContain(ALONE)
    expect(await has(ui, 'check')).toBe(true)
  })

  test('one whose Claude wrote its files is at work on it itself', async ($, on) => {
    await atStudio(on, atDesign())
    const ui = await mounted($)
    await $.tool.call({
      tool: 'Write',
      file_path: `${DESIGN}/system.md`,
      content: '# x',
    })
    expect(await read(ui)).toContain('The design is not finished yet')
    expect(await read(ui)).not.toContain(ALONE)
  })

  test('in 6 rows there is the button, and two rows of the screen', async ($, on) => {
    const table = await atStudio(on, atDesign(), { env: { TMUX: 'x' } })
    const ui = await mounted($, 'terminal', {
      placement: 'inline',
      bodyColumns: 56,
      bodyRows: 6,
    })
    await drawn(table)
    expect(await has(ui, 'check')).toBe(true)
    expect(await read(ui)).toContain('Split it')
    expect(await read(ui)).toContain('not finished yet')
  })
})
