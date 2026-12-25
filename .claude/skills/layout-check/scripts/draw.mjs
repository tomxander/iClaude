// Draws the studio's states: puts a copy of the mod beside a sample app in a
// temporary folder, reads the app's screens with the mod's own capture, and
// has `claude plugin test` press its way to every state.

import { spawn } from 'node:child_process'
import { cp, mkdir, open, readFile, readdir, writeFile } from 'node:fs/promises'
import { basename, join, relative, sep } from 'node:path'

const HERE = import.meta.dirname
export const APPS = join(HERE, '../apps')

/** So many heavy programs run at once. */
const AT_ONCE = 3
/** Where the tests of the mod have their project. */
const DESIGN = '/work/.factory/design'
const WIDTHS = [390, 1440]
/** A test file that is much larger than this takes long to read. */
const MOST_CHARACTERS = 400_000

const running = new Set()
let isStopped = false

/** Ends every program that still runs, and waits a little until they have. */
export async function stopAll() {
  isStopped = true

  const ends = [...running].map(child => {
    const end = new Promise(resolve => child.once('close', resolve))
    child.kill('SIGTERM')

    return end
  })
  if (ends.length === 0) return

  let timer
  const enough = new Promise(resolve => (timer = setTimeout(resolve, 3000)))

  await Promise.race([Promise.all(ends), enough])
  clearTimeout(timer)
  running.forEach(child => child.kill('SIGKILL'))
}

/** Runs a program; what it says goes `into` a file where one is given. */
async function run(command, args, { into, env } = {}) {
  if (isStopped) throw new Error('Stopped.')

  const file = into && (await open(into, 'w'))
  const out = []
  const errors = []

  try {
    const code = await new Promise((resolve, reject) => {
      const child = spawn(command, args, {
        env: { ...process.env, ...env },
        stdio: ['ignore', file?.fd ?? 'pipe', file?.fd ?? 'pipe'],
      })

      running.add(child)
      child.stdout?.on('data', data => out.push(data))
      child.stderr?.on('data', data => errors.push(data))
      child.on('error', error => {
        running.delete(child)
        reject(new Error(`${command} could not be started: ${error.message}`))
      })
      child.on('close', ended => {
        running.delete(child)
        resolve(ended)
      })
    })

    return {
      code,
      out: Buffer.concat(out).toString(),
      errors: Buffer.concat(errors).toString(),
    }
  } finally {
    await file?.close()
  }
}

/** Does the work of a list, a few at a time, and keeps its order. */
async function each(list, work) {
  const results = []
  let next = 0
  const worker = async () => {
    while (next < list.length) {
      const i = next++
      results[i] = await work(list[i], i)
    }
  }

  await Promise.all(Array.from({ length: AT_ONCE }, worker))

  return results
}

const filesIn = async folder =>
  (await readdir(folder, { withFileTypes: true, recursive: true }))
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name))

/** The mod as its tests need it, without the tests it has itself. */
async function copyMod(mod, to) {
  const leftOut = [
    join('.claude-plugin', 'types'),
    'tsconfig.json',
    join('tests', 'fixtures', 'mockups'),
  ]

  await cp(mod, to, {
    recursive: true,
    filter: from => {
      const path = relative(mod, from)
      const [top, second] = path.split(sep)

      if (leftOut.includes(path)) return false

      return top !== 'tests' || !second || second === 'fixtures'
    },
  })
}

/** Every screen of the design in every look and at both widths, as read. */
async function capture(design, mod, browser) {
  const jobs = []

  for (const file of await filesIn(design)) {
    if (!file.endsWith('.html')) continue

    const page = await readFile(file, 'utf8')
    const looks = [...page.matchAll(/data-state="(\w+)"/g)].map(([, look]) => look)

    for (const look of new Set(looks.length > 0 ? looks : ['default'])) {
      for (const width of WIDTHS) jobs.push({ file, look, width })
    }
  }

  const script = join(mod, 'scripts/capture.mjs')
  const shots = await each(jobs, async ({ file, look, width }) => {
    const name = `${basename(file, '.html')} ${look} ${width}`
    const { code, out, errors } = await run(process.execPath, [
      ...[script, browser, file, String(width), look, 'nopng', 'letters'],
    ])

    if (code !== 0) {
      throw new Error(`the screen "${name}" could not be read: ${errors.trim()}`)
    }

    return [name, out.trim()]
  })

  return shots
}

/** Writes the shots as modules, several to a file, for the tests to import. */
async function writeShots(shots, folder) {
  const parts = [[]]
  let size = 0

  for (const shot of shots) {
    if (size > MOST_CHARACTERS) {
      parts.push([])
      size = 0
    }
    parts.at(-1).push(shot)
    size += shot[1].length
  }

  await Promise.all(
    parts.map((part, i) =>
      writeFile(
        join(folder, `shots-${i}.ts`),
        `export default ${JSON.stringify(Object.fromEntries(part))} as Record<string, string>\n`,
      ),
    ),
  )

  return parts.map((_, i) => `shots-${i}`)
}

/** A copy of the mod with one sample app in it, ready to be drawn. */
export async function prepare(name, { mod, work, browser }) {
  const home = join(work, name)
  const design = join(APPS, name, 'design')
  const fixtures = join(home, 'tests/fixtures')

  await copyMod(mod, home)

  const files = Object.fromEntries(
    await Promise.all(
      (await filesIn(design)).map(async file => [
        `${DESIGN}/${relative(design, file).split(sep).join('/')}`,
        await readFile(file, 'utf8'),
      ]),
    ),
  )
  const app = JSON.parse(await readFile(join(APPS, name, 'app.json'), 'utf8'))
  const shots = await capture(design, home, browser)
  const parts = await writeShots(shots, fixtures)

  await writeFile(
    join(fixtures, 'app.ts'),
    [
      ...parts.map((part, i) => `import shots${i} from './${part}'`),
      `export const APP = ${JSON.stringify(app)}`,
      `export const FILES: Record<string, string> = ${JSON.stringify(files)}`,
      `export const SHOTS: Record<string, string> = { ${parts.map((_, i) => `...shots${i}`).join(', ')} }`,
      '',
    ].join('\n'),
  )

  const names = Object.keys(files)
    .filter(path => path.endsWith('.html'))
    .map(path => basename(path, '.html'))

  return { name, app, home, files: names }
}

/** The states that a run drew, those it did not, and what it said to that. */
function readLog(log) {
  const drawings = []
  const missed = new Set()
  const others = []

  for (const line of log.split('\n')) {
    const drawn = /STATE (\d+) (\w+) (.*)$/.exec(line)
    const [, state] = /^\(fail\) \d+ (\w+)/.exec(line) ?? []

    if (state) missed.add(state)
    if (drawn) {
      drawings.push({
        columns: Number(drawn[1]),
        name: drawn[2],
        tree: JSON.parse(drawn[3]),
      })
    } else if (line.trim() && !/^\(pass\)/.test(line)) others.push(line)
  }

  return {
    drawings: drawings.filter(({ name }) => !missed.has(name)),
    missed: [...missed],
    others: others.join('\n'),
  }
}

/**
 * Draws the states of prepared apps at every width and column size. Answers
 * one drawing for every state, and for every set that is not whole after a
 * second try the states it lacks (none where not even that is known) and why.
 */
export async function draw(prepared, { widths, cells, only, work }) {
  const jobs = prepared.flatMap(app =>
    cells.flatMap(cell => widths.map(columns => ({ app, cell, columns }))),
  )

  async function drawSet({ app, cell, columns }, i) {
    const home = join(work, `draw-${i}`)
    const canvas = join(home, 'tests/canvas')
    const log = join(work, `draw-${i}.log`)
    const draws = async states => {
      await writeFile(
        join(home, 'tests/fixtures/asked.ts'),
        `export const COLUMNS = ${columns}\nexport const CELL: number | undefined = ${cell === 'unknown' ? undefined : cell}\nexport const ONLY: string[] = ${JSON.stringify(states)}\n`,
      )

      const { code } = await run('claude', ['plugin', 'test', home], {
        into: log,
        // What it puts down is removed with the folder of this run. The path
        // is too long for the sockets of a browser, so only this one has it.
        env: { TMPDIR: work },
      })

      return { code, ...readLog(await readFile(log, 'utf8')) }
    }

    await cp(app.home, home, { recursive: true })
    await mkdir(canvas, { recursive: true })
    await cp(join(HERE, 'states.test.tsx'), join(canvas, 'states.test.tsx'))

    let its = await draws(only)
    const { drawings } = its

    // One may fail because the machine is busy, so it gets a second try.
    if (its.missed.length > 0) {
      its = await draws(its.missed)
      drawings.push(...its.drawings)
    }

    const isWhole = its.code === 0 && drawings.length > 0

    return {
      drawings: drawings.map(each => ({ ...each, app, cell })),
      failed: isWhole
        ? []
        : [{ app, cell, columns, states: its.missed, why: its.others }],
    }
  }

  const drawn = await each(jobs, drawSet)

  return {
    drawings: drawn.flatMap(each => each.drawings),
    failed: drawn.flatMap(each => each.failed),
  }
}
