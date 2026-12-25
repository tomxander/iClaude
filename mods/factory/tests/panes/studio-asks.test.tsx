import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { atDesign, designReady } from '../fixtures/lines'
import {
  endTurn,
  has,
  mountedAs,
  read,
  startTurn,
  until,
} from '../fixtures/pane'
import type { Mounted } from '../fixtures/pane'
import { factory, station } from '../fixtures/person'
import {
  ask,
  at,
  atItself,
  atStudio,
  DESIGN,
  drawn,
  field,
  mounted,
  SCREENS,
  settled,
  VARIANTS,
  variantAt,
  waits,
  words,
} from '../fixtures/studio'

const CHANGE = 'Change the home screen (default, 390px): bigger buttons'

const turnOf = ($: Engine, text: string, turnId: string) =>
  $.turn.start({ text, turnId })

/** Something asked for in a turn that hands the design over all the same. */
async function askedMidTurn(
  $: Engine,
  on: Parameters<typeof atStudio>[0],
  what: 'change' | 'variants' = 'change',
) {
  const { drops, ...prompt } = waits()
  const table = await atStudio(on, atDesign(), { drops })
  await atItself($)
  const ui = await mounted($)
  // With a turn running there is no such button; this one was drawn before.
  if (what === 'variants') void ui.press({ key: 'variants' })
  await startTurn($)
  if (what === 'change') void ask(ui, 'bigger buttons')
  await table.clock.settle()
  await until(table.clock, async () => (await read(ui)).includes('Claude is'))
  await station($, { action: 'ready' })
  await table.clock.advance(4000)

  return { table, ui, ...prompt }
}

describe('what was asked for while Claude hands the design over', () => {
  test('is not forgotten: no Approve, by button or by command, and why', async ($, on) => {
    const { table, ui } = await askedMidTurn($, on)

    expect(table.line()?.status.design).toBe('ready')
    expect(await read(ui)).toContain('Claude is changing home')
    expect(await has(ui, 'approve')).toBe(false)
    expect(await has(await mountedAs('factory', $), 'approve')).toBe(false)
    expect(await factory($, 'approve')).toBe(
      'Claude has not made your change to home yet. Approve the design once it is done.',
    )
    expect(await factory($, 'status')).toContain(
      'Claude has not made your change to home yet.',
    )
    expect(table.line()?.station).toBe('design')
  })

  test('has the design at work again as its turn begins', async ($, on) => {
    const { table, ui, goes } = await askedMidTurn($, on)
    await endTurn($)
    goes()
    await turnOf($, CHANGE, 't2')
    await settled(table)

    expect(table.line()?.status.design).toBe('working')
    expect(await has(ui, 'approve')).toBe(false)
    expect(await read(ui)).toContain('Claude is changing home')

    await station($, { action: 'ready' })
    await table.clock.advance(4000)
    expect(table.line()?.systemVersion).toBe(2)
    expect(await has(ui, 'approve')).toBe(true)
  })

  test('while the designer goes on after the turn, the command says what the pane says', async ($, on) => {
    let status = 'completed'
    on('agent.list', () => ({
      value: [{ id: 'd', type: 'factory:designer', description: '', status }] as never,
    }))
    const { table, ui, goes } = await askedMidTurn($, on)
    await endTurn($)
    goes()
    await turnOf($, CHANGE, 't2')
    await settled(table)
    status = 'running'
    await endTurn($)
    await settled(table)

    expect(await read(ui)).toContain('Claude is changing home')
    expect(await read(ui)).toContain(
      'If Claude asks you something, answer it. It tells you when to look again.',
    )
    expect(await factory($, 'status')).toBe(
      'The factory line "a-recipe-app" is at Design. Claude has not made your change to home yet. Approve the design once it is done.',
    )
    expect(await factory($, 'approve')).toBe(
      'Claude has not made your change to home yet. Approve the design once it is done.',
    )
    // Once it is done, there is nothing of it left to say.
    status = 'completed'
    expect(await factory($, 'status')).toContain('The design is not finished yet.')
  })

  test('another prompt that goes first is not taken for it', async ($, on) => {
    const { table, ui, goes } = await askedMidTurn($, on)
    await endTurn($)
    await turnOf($, 'What is a token?', 't2')
    await settled(table)

    expect(table.line()?.status.design).toBe('ready')
    expect(await has(ui, 'approve')).toBe(false)
    await endTurn($)
    goes()
    await turnOf($, CHANGE, 't3')
    await settled(table)
    expect(table.line()?.status.design).toBe('working')
  })

  test('one whose words a hook changed is known by its being taken', async ($, on) => {
    const { table, goes } = await askedMidTurn($, on)
    await endTurn($)
    await turnOf($, 'reworded', 't2')
    goes()
    await settled(table)
    expect(table.line()?.status.design).toBe('working')
  })

  for (const [what, wish] of [
    ['change', 'your change to home'],
    ['variants', 'the 3 variants of home'],
  ] as const) {
    test(`dropped, ${what} are told of, and Approve is back`, async ($, on) => {
      const { table, ui, isDropped } = await askedMidTurn($, on, what)
      await endTurn($)
      isDropped()
      await table.clock.advance(4000)
      await until(table.clock, () => has(ui, 'approve'))

      expect(await read(ui)).toContain(
        `Claude did not start on ${wish}. Ask again, or approve the design as it is.`,
      )
      expect(await has(ui, 'approve')).toBe(true)
      if (what === 'change') {
        expect((await field(ui))?.props.value).toBe('bigger buttons')
      }
      await ui.press({ key: 'approve' })
      await settled(table)
      expect(table.line()?.station).toBe('build')
    })
  }

  test('the note says that the design is at work, whatever else does', async ($, on) => {
    const { table, goes } = await askedMidTurn($, on)
    await endTurn($)
    goes()
    await turnOf($, CHANGE, 't2')
    await settled(table)
    expect(table.told().join('\n')).toContain('don\'t call "revise"')
    expect(table.told().join('\n')).toContain('even where it reads as ready')
  })
})

describe('an approval with variants undecided', () => {
  const picked = async ($: Engine, on: Parameters<typeof atStudio>[0]) => {
    const table = await atStudio(on, designReady(), { files: VARIANTS })
    const ui = await mounted($, 'desktop')
    await ui.press({ key: 'look-b' })
    await drawn(table)

    return { table, ui }
  }

  test('a variant on show holds it back on every tab, with why', async ($, on) => {
    const { ui } = await picked($, on)
    const why = 'Choose a variant of home, or keep the original. Then you can approve.'

    expect(await has(ui, 'approve')).toBe(false)
    expect(await read(ui)).toContain(why)
    await ui.press({ key: 'tab-flows' })
    expect(await has(ui, 'approve')).toBe(false)
    expect(await read(ui)).toContain(why)
  })

  test('is of the original screens, and says so; then only they are shown', async ($, on) => {
    const { table, ui } = await picked($, on)
    expect(await factory($, 'approve')).toContain(
      'This is of the original screens: the variants you did not choose are no part of it.',
    )
    expect(table.line()?.station).toBe('build')
    await settled(table)
    await drawn(table)
    expect(await words(ui)).toContain('home default')
    expect(await words(ui)).not.toContain('home-b')
    expect(await has(ui, 'look-b')).toBe(false)
  })

  test('from the button it says so too', async ($, on) => {
    const { table, ui } = await picked($, on)
    await ui.press({ key: 'look-original' })
    await drawn(table)
    expect(await read(ui)).toContain(
      'home has variants you did not choose. Approving takes the original screens.',
    )
    await ui.press({ key: 'approve' })
    await settled(table)
    expect(table.line()?.station).toBe('build')
    expect(await read(ui)).toContain('Design approved, with the original screens.')
  })

  test('variants that come and go lapse nothing', async ($, on) => {
    const { table, ui } = await picked($, on)
    await factory($, 'approve')
    delete table.files[variantAt('home-a')]
    table.files[variantAt('home-b')] = 'x'
    await endTurn($)
    expect(await read(ui)).toContain('Build 3/5')
    expect(table.line()?.station).toBe('build')
    expect(await factory($, 'status')).toContain('at Build')
  })
})

describe('at Build', () => {
  test('that Claude did not start is said here, with a way on', async ($, on) => {
    let drops = true
    const table = await atStudio(on, designReady(), { drops: () => drops })
    const ui = await mounted($)
    await drawn(table)
    await ui.press({ key: 'approve' })
    await until(table.clock, () => has(ui, 'again'))

    expect(await read(ui)).toContain('Claude did not start')
    expect(await read(ui)).toContain('Or type: go on with the factory line')
    drops = false
    await ui.press({ key: 'again' })
    await settled(table)
    expect(table.prompts).toEqual(['Go on with the app.'])
  })
})

describe('the choice of a variant', () => {
  const works = (on: Parameters<typeof atStudio>[0]) =>
    atStudio(on, atDesign(), { files: VARIANTS })

  test('waits while Claude is at work on the design, and says so', async ($, on) => {
    const table = await works(on)
    const ui = await mounted($)
    await startTurn($)
    await ui.press({ key: 'look-a' })
    expect(await read(ui)).toContain('You can choose once Claude is done.')
    expect(await has(ui, 'use')).toBe(false)
    await ui.press({ key: 'look-original' })
    expect(await has(ui, 'use')).toBe(false)
    expect(table.files[at('home')]).toBe(SCREENS[at('home')])
  })

  test('a press drawn before that is refused', async ($, on) => {
    let status = 'completed'
    on('agent.list', () => ({
      value: [{ id: 'd', type: 'factory:designer', description: '', status }] as never,
    }))
    const table = await works(on)
    const ui = await mounted($)
    await ui.press({ key: 'look-a' })
    status = 'running'
    await ui.press({ key: 'use' })
    expect(table.files[at('home')]).toBe(SCREENS[at('home')])
    expect(await read(ui)).toContain('You can choose once Claude is done.')
  })

  test('a variant that holds code is not put in the screen’s place', async ($, on) => {
    const table = await atStudio(on, designReady(), { files: VARIANTS })
    const ui = await mounted($)
    await ui.press({ key: 'look-a' })
    await drawn(table)
    table.files[variantAt('home-a')] += '<script>go()</script>'
    await ui.press({ key: 'look-b' })
    await ui.press({ key: 'look-a' })
    await drawn(table)
    await ui.press({ key: 'use' })
    await settled(table)

    expect(table.files[at('home')]).toBe(SCREENS[at('home')])
    expect(table.files[variantAt('home-a')]).toContain('<script>')
    expect(table.line()?.status.design).toBe('ready')
    expect(await read(ui)).toContain(
      'A holds something the factory does not allow in a mockup, so it was not put in the place of home. Ask Claude to take it out.',
    )
  })

  test('at a design that is ready a mere question to Claude does not hold it', async ($, on) => {
    const table = await atStudio(on, designReady(), { files: VARIANTS })
    const ui = await mounted($)
    await startTurn($)
    await ui.press({ key: 'look-a' })
    await ui.press({ key: 'use' })
    await drawn(table)
    expect(table.files[at('home')]).toBe(VARIANTS[variantAt('home-a')])
  })

  for (const key of ['look-b', 'look-original']) {
    test(`after ${key} and a choice the next three open on the original`, async ($, on) => {
      const table = await atStudio(on, designReady(), { files: VARIANTS })
      const ui = await mounted($)
      await ui.press({ key })
      await ui.press({ key: 'use' })
      await drawn(table)
      Object.assign(table.files, VARIANTS)
      await endTurn($)
      expect(await read(ui)).toContain('● Original')
    })
  }

  test('asking for variants goes back to the original', async ($, on) => {
    const table = await atStudio(on, designReady(), {
      files: { [variantAt('home-a')]: VARIANTS[variantAt('home-a')]! },
    })
    const ui = await mounted($)
    await ui.press({ key: 'look-a' })
    for (const path of Object.keys(VARIANTS)) delete table.files[path]
    await endTurn($)
    await ui.press({ key: 'variants' })
    await settled(table)
    Object.assign(table.files, VARIANTS)
    await endTurn($)
    expect(await read(ui)).toContain('● Original')
  })

  test('keeping the original hands over what nobody is at work on', async ($, on) => {
    const table = await works(on)
    await atItself($)
    const ui = await mounted($)
    await ui.press({ key: 'use' })
    await drawn(table)

    expect(table.line()?.status.design).toBe('ready')
    expect(await read(ui)).toContain('home stays as it is.')
    expect(await has(ui, 'approve')).toBe(true)
  })

  test('one used says so first, even where the check could not run', async ($, on) => {
    const files = { ...VARIANTS }
    const table = await atStudio(on, designReady(), {
      files,
      disk: {
        // From the moment the variants go.
        isDown: path =>
          path.startsWith(DESIGN) && !(variantAt('home-a') in table.files),
      },
    })
    const ui = await mounted($)
    await ui.press({ key: 'look-b' })
    await ui.press({ key: 'use' })
    await settled(table)
    const { answer } = table.pressed() ?? {}

    expect(answer?.is).toBe('failed')
    expect(answer?.text).toMatch(/^B is the home screen now\. The design could not be checked/)
    expect(answer?.text).not.toContain('EIO')
  })

  test('no error of the disk reaches the person', async ($, on) => {
    const table = await atStudio(on, designReady(), {
      files: VARIANTS,
      disk: { fails: 'rename' },
    })
    const ui = await mounted($)
    await ui.press({ key: 'look-b' })
    await ui.press({ key: 'use' })
    expect(await read(ui)).toContain(
      'home is as it was: B could not be put in its place. Try again.',
    )
    expect(await read(ui)).not.toMatch(/disk|fs\./)
    expect(table.line()?.status.design).toBe('ready')
  })

  test('files that link out of the design are left alone, and it is said', async ($, on) => {
    const table = await atStudio(on, designReady(), {
      files: VARIANTS,
      disk: { links: { [variantAt('home-a')]: '/elsewhere/a.html' } },
    })
    table.files['/elsewhere/a.html'] = 'x'
    const ui = await mounted($)
    expect(await has(ui, 'look-a')).toBe(true)
    await ui.press({ key: 'look-a' })
    await ui.press({ key: 'use' })

    expect(await read(ui)).toContain('A link leads out of the design folder')
    expect(table.files[at('home')]).toBe(SCREENS[at('home')])
    expect(table.files['/elsewhere/a.html']).toBe('x')
  })
})

describe('another session at work on the design', () => {
  /** The line as another session would write it. */
  const elsewhere = async ($: Engine, on: Parameters<typeof atStudio>[0]) => {
    const table = await atStudio(on, designReady(), { files: VARIANTS })
    const ui = await mounted($)
    // This one's own work first, for it to know the line.
    await station($, { action: 'revise' })
    await station($, { action: 'ready' })
    table.kept.set(
      'line:/work',
      JSON.stringify({ ...table.line()!, status: atDesign().status }),
    )
    await endTurn($)

    return { table, ui }
  }

  test('is told of', async ($, on) => {
    const { ui } = await elsewhere($, on)
    expect(await read(ui)).toContain('If no other session is on it, have Claude finish it here.')
    expect(await read(ui)).not.toContain('at work in another session')
    expect(await has(ui, 'check')).toBe(true)
    expect(await has(ui, 'variants')).toBe(false)
  })

  test('a variant used here does not hand its work over', async ($, on) => {
    const { table, ui } = await elsewhere($, on)
    await ui.press({ key: 'look-a' })
    await ui.press({ key: 'use' })
    await drawn(table)
    expect(table.files[at('home')]).toBe(VARIANTS[variantAt('home-a')])
    expect(table.line()?.status.design).toBe('working')
    expect(await read(ui)).toContain('A is the home screen now.')
  })
})

describe('the words of a change that is not made yet', () => {
  const refusedOnce = async ($: Engine, on: Parameters<typeof atStudio>[0]) => {
    const table = await atStudio(on, designReady(), {
      files: VARIANTS,
      drops: true,
    })
    const ui = await mounted($)
    await ask(ui, 'darker')
    await until(table.clock, async () =>
      (await read(ui)).includes('Claude did not start'),
    )

    return { table, ui }
  }
  const held = async (ui: Mounted) => (await field(ui))?.props.value

  test('are of the screen and the variant they were typed for', async ($, on) => {
    const { ui } = await refusedOnce($, on)

    expect(await held(ui)).toBe('darker')
    await ui.press({ key: 'next' })
    expect(await held(ui)).toBeUndefined()
    await ui.press({ key: 'prev' })
    expect(await held(ui)).toBe('darker')
    await ui.press({ key: 'look-b' })
    expect(await held(ui)).toBeUndefined()
  })

  test('go with the line', async ($, on) => {
    const { table, ui } = await refusedOnce($, on)
    const before = [...table.kept]
    await factory($, 'end')
    // Another just like it, as a new one may be.
    for (const [key, value] of before) table.kept.set(key, value)
    await endTurn($)
    expect(await field(ui)).toBeDefined()
    expect(await held(ui)).toBeUndefined()
  })

  test('asked twice while the first is on its way, it is asked once', async ($, on) => {
    const { drops, goes } = waits()
    const table = await atStudio(on, designReady(), { drops })
    const ui = await mounted($)
    void ask(ui, 'darker')
    await settled(table)
    // Another surface drew its field before.
    const other = await mounted($, 'mobile')
    expect(await field(other)).toBeUndefined()
    goes()
    await settled(table)
    expect(table.prompts).toHaveLength(1)
  })
})

describe('what the flows need and no screen has', () => {
  test('Claude is asked to add it, by a button', async ($, on) => {
    const table = await atStudio(on, designReady(), {
      files: {
        [`${DESIGN}/flows.md`]:
          '## Split\n1. [home] Type\n2. [split:error] Fails\n3. [gone] None\n',
      },
    })
    const ui = await mounted($)
    await ui.press({ key: 'tab-flows' })
    expect(await read(ui)).toContain('split has no error state yet')
    expect(await read(ui)).toContain('there is no gone screen yet')
    await ui.press({ key: 'missing' })
    await settled(table)
    expect(table.prompts).toEqual([
      'Add what the flows need and the screens do not have yet: split (error), gone.',
    ])
    expect(table.line()?.status.design).toBe('working')
    expect(await read(ui)).toContain('Claude is adding what is missing')
  })
})

