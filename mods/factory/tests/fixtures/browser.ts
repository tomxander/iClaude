import type { EngineInterface, On } from 'claude-code'

import type { Capture, Question } from '../../types'
import { engineOver } from './files'
import type { Files } from './files'

export const CHROME = '/usr/bin/google-chrome'

/** What a run of the script came to; a string is a line of stdout. */
export type Ran =
  | string
  | {
      exitCode?: number
      stdout?: string
      stderr?: string
      isStdoutTruncated?: boolean
    }
  | Error

/** One run of the script, as its arguments say. */
export type Shot = {
  argv: readonly string[]
  screen: string
  width: number
  state: string
  png: boolean
  /** Whether the letters are asked for as shapes, as for the canvas. */
  areLettered?: true
  /** What the browser is asked of values beside the picture: the first. */
  ask?: Question
  /** And all of it, in order: the value changed last, and the one before it. */
  asks?: Question[]
}

export const shotOf = (argv: readonly string[]): Shot => {
  const areLettered: true | false = argv.at(-1) === 'letters'
  const [, , , file = '', width, state = '', png, ask] = areLettered
    ? argv.slice(0, -1)
    : argv

  return {
    argv,
    screen: /([^/]*)\.html$/.exec(file)?.[1] ?? '',
    width: Number(width),
    state,
    png: png === 'png',
    ...(areLettered && { areLettered }),
    ...(ask !== undefined && asked(JSON.parse(ask) as Question | Question[])),
  }
}

const asked = (ask: Question | Question[]) =>
  Array.isArray(ask) ? { ask: ask[0], asks: ask } : { ask, asks: [ask] }

/** A picture of a page with these texts on white, black unless said. */
export const pictureOf = (
  texts: { s: string; color?: string }[] = [],
  width = 390,
): Capture => ({
  w: width,
  h: 844,
  bg: 'rgb(255, 255, 255)',
  paint: texts.map(({ s, color = 'rgb(0, 0, 0)' }, at) => ({
    k: 'text',
    x: 10,
    y: 40 + at * 24,
    w: 100,
    s,
    color,
    size: 16,
    weight: 400,
    family: 'serif',
  })),
})

const resultOf = (ran: Exclude<Ran, Error>) => ({
  exitCode: 0,
  stdout: typeof ran === 'string' ? ran : '',
  stderr: '',
  isStdoutTruncated: false,
  isStderrTruncated: false,
  ...(typeof ran === 'string' ? {} : ran),
})

/** Answers the plugin's runs of the script, and keeps what was asked. */
export function browserOn(on: On, run: (shot: Shot) => Ran | Promise<Ran>) {
  const shots: Shot[] = []
  const at = { now: 0, most: 0 }

  on('process.run', async (_$, e) => {
    const shot = shotOf(e.argv)
    shots.push(shot)
    at.now++
    at.most = Math.max(at.most, at.now)
    await Promise.resolve()
    const ran = await run(shot)
    at.now--

    return ran instanceof Error
      ? { deny: ran.message }
      : { value: resultOf(ran) }
  })

  return { shots, at }
}

/** A `$` with files, variables and a script that answers `run`. */
export function engineWithBrowser(
  files: Files,
  {
    env = {},
    run = () => new Error('nothing to run'),
  }: {
    env?: Record<string, string>
    run?: (shot: Shot, timeoutMs?: number) => Ran
  } = {},
): EngineInterface {
  return {
    ...engineOver(files),
    plugin: { name: 'factory', root: '/plugin' },
    env: { get: async (name: string) => env[name] },
    process: {
      run: async (argv: readonly string[], init?: { timeoutMs?: number }) => {
        const ran = run(shotOf(argv), init?.timeoutMs)

        if (ran instanceof Error) throw ran

        return resultOf(ran)
      },
    },
  } as unknown as EngineInterface
}
