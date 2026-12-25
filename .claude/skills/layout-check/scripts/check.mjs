#!/usr/bin/env node
// Draws the studio in every state, measures the layout and saves pictures.
// `node check.mjs --help` tells how to use it.

import { access, mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { parseArgs } from 'node:util'

import { chromium } from './browser.mjs'
import { compared } from './compare.mjs'
import { draw, prepare, stopAll } from './draw.mjs'
import { reasonFor } from './known.mjs'
import { measured } from './measure/index.mjs'
import { THEME_NAMES, pageOf } from './page.mjs'
import { toldAs } from './rules.mjs'
import { ROWS, SIZES, sizesFor } from './sizes.mjs'

const HELP = `Draws the studio of mods/factory in every state and measures its layout.

  node .claude/skills/layout-check/scripts/check.mjs [options]

  --app cook|seven     one sample app; both where it is left out
  --columns 72,159     widths of the pane in columns
                       (50,72,88,110,130,159,180 where it is left out)
  --cell 9,7           widths of a column in px: ${Object.keys(SIZES).join(', ')},
                       or "unknown" for the first moment, before the studio
                       has measured it (9,7 where it is left out)
  --state picked,all   only these states; the first view always comes along
  --shots <folder>     saves a picture of every state there, at twice the size
                       and at the first --cell
  --theme light|dark   one theme for the pictures; both where it is left out
  --mod <path>         another copy of the mod to look at
  --json <file>        writes every finding there

It exits 0 where nothing is wrong, 1 with findings, and 2 where it could not
run or could not draw and measure every state.`

const HERE = import.meta.dirname
const REPOSITORY = resolve(HERE, '../../../..')
const MOD = join(REPOSITORY, 'mods/factory')
/** What the tool needs of a mod: its code, its capture and its fixtures. */
const NEEDED = ['hooks', 'scripts/capture.mjs', 'tests/fixtures']
const APPS = ['cook', 'seven']
/** So many places of one finding are told in full. */
const MOST_PLACES = 6

class Refused extends Error {}

function asked() {
  let values
  try {
    ;({ values } = parseArgs({
      options: {
        app: { type: 'string' },
        columns: { type: 'string', default: '50,72,88,110,130,159,180' },
        cell: { type: 'string', default: '9,7' },
        state: { type: 'string', default: '' },
        shots: { type: 'string' },
        theme: { type: 'string' },
        mod: { type: 'string', default: MOD },
        json: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    }))
  } catch (error) {
    throw new Refused(error.message)
  }

  const listOf = text => text.split(',').map(each => each.trim()).filter(Boolean)
  const oneOf = (what, its, all) => {
    const other = its.find(each => !all.includes(each))

    if (other !== undefined || its.length === 0) {
      throw new Refused(
        `--${what} takes ${all.join(', ')}, and not "${other ?? ''}".`,
      )
    }

    return [...new Set(its)]
  }
  const isNoWidth = each => !Number.isInteger(each) || each < 20 || each > 400
  const widths = listOf(values.columns).map(Number)

  if (widths.length === 0 || widths.some(isNoWidth)) {
    throw new Refused('--columns takes whole numbers from 20 to 400.')
  }

  const cells = oneOf('cell', listOf(values.cell), [
    ...Object.keys(SIZES),
    'unknown',
  ])

  return {
    isHelp: values.help,
    apps: oneOf('app', values.app === undefined ? APPS : listOf(values.app), APPS),
    widths: [...new Set(widths)],
    cells: cells.map(each => (each === 'unknown' ? each : Number(each))),
    states: listOf(values.state),
    shots: values.shots && resolve(values.shots),
    themes: oneOf(
      'theme',
      values.theme === undefined ? THEME_NAMES : listOf(values.theme),
      THEME_NAMES,
    ),
    mod: resolve(values.mod),
    json: values.json && resolve(values.json),
  }
}

/**
 * Makes sure that what is asked for can be saved, before the long work. The
 * repository is public, so nothing is saved in it.
 */
async function readyToSave({ shots, json }) {
  for (const path of [shots, json].filter(Boolean)) {
    const [first] = relative(REPOSITORY, path).split(sep)

    if (first !== '..') {
      throw new Refused(`${path} is in the repository. Name a place outside it.`)
    }
  }

  if (shots) {
    await mkdir(shots, { recursive: true }).catch(() => {
      throw new Refused(`--shots takes a folder, and ${shots} can't be one.`)
    })
  }
  if (json) {
    const isThere = await access(dirname(json)).then(
      () => true,
      () => false,
    )
    const isFolder = (await stat(json).catch(() => undefined))?.isDirectory()

    if (!isThere || isFolder) {
      throw new Refused(`--json takes a file in a folder that is there, not ${json}.`)
    }
  }
}

/** Measures every drawing at its sizes, at rest and while someone types. */
async function measureAll(drawings, browser) {
  const findings = []
  const unmeasured = []
  const groups = new Map()
  const jobs = drawings.flatMap(drawing =>
    sizesFor(drawing.cell, drawing.name).flatMap(size =>
      [false, true].map(isTyping => ({ drawing, size, isTyping })),
    ),
  )
  const count = jobs.length

  async function work() {
    const page = await browser.newPage({ viewport: { width: 1900, height: 900 } })

    for (let job = jobs.pop(); job; job = jobs.pop()) {
      const { drawing, size, isTyping } = job
      const { app, columns, name, cell } = drawing
      const where = {
        ...{ app: app.name, columns, cell: size.cell, state: name },
        ...{ isTyping, isFirst: cell === 'unknown' },
      }

      try {
        const its = await measured(page, drawing, {
          ...{ app: app.app, files: app.files, size, isTyping },
        })
        const group = [app.name, columns, cell, size.cell, isTyping].join()

        findings.push(...its.found.map(each => ({ ...where, ...each })))
        if (!groups.has(group)) groups.set(group, { where, size, states: {} })
        groups.get(group).states[name] = its
      } catch (error) {
        const [detail] = String(error.message).split('\n')

        unmeasured.push({ ...where, detail })
      }
    }
    await page.close()
  }

  await Promise.all([work(), work(), work()])

  for (const { where, size, states } of groups.values()) {
    const { columns, isTyping } = where

    findings.push(
      ...compared(states, { columns, size, isTyping }).map(each => ({
        ...where,
        ...each,
      })),
    )
  }

  return { findings: withoutTwins(findings), unmeasured, count }
}

/** One finding said twice of one place, or at rest and typing, is one. */
function withoutTwins(findings) {
  const seen = new Set()
  const keyOf = each =>
    [each.app, each.columns, each.cell, each.isFirst, each.state, each.rule]
      .concat(each.detail)
      .join('\n')

  return findings
    .sort((one, other) => one.isTyping - other.isTyping)
    .filter(each => !seen.has(keyOf(each)) && seen.add(keyOf(each)))
}

/** A picture of every state, at the first of the column sizes asked for. */
async function savePictures(drawings, browser, { shots, themes, cells }) {
  const jobs = drawings
    .filter(({ cell }) => cell === cells[0])
    .flatMap(drawing => themes.map(theme => ({ drawing, theme })))
  const count = jobs.length

  async function work() {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { app, columns, cell, name, tree } = job.drawing
      const [size] = sizesFor(cell)
      const page = await browser.newPage({
        viewport: {
          width: Math.round(columns * size.cell),
          height: ROWS * size.row,
        },
        deviceScaleFactor: 2,
      })

      await page.setContent(pageOf(tree, { columns, size, theme: job.theme }))
      await page.evaluate(() =>
        Promise.all(
          [...document.images].map(each => each.decode().catch(() => {})),
        ),
      )
      await page.screenshot({
        path: join(shots, `${app.name}-${columns}-${name}-${job.theme}.png`),
        fullPage: true,
      })
      await page.close()
    }
  }

  await Promise.all([work(), work(), work()])

  return `${count} pictures, at a column of ${sizesFor(cells[0])[0].cell} px, are in ${shots}`
}

/** Whether Inter, the letters of the app, is on this machine. */
async function hasInter(browser) {
  const page = await browser.newPage()
  const widths = await page.evaluate(() => {
    const pen = document.createElement('canvas').getContext('2d')

    return ['Inter, monospace', 'monospace'].map(face => {
      pen.font = `40px ${face}`

      return pen.measureText('Will it fit').width
    })
  })
  await page.close()

  return widths[0] !== widths[1]
}

const placeOf = ({ app, columns, cell, isFirst, state, isTyping }) =>
  [
    app,
    `${columns} columns of ${cell} px`,
    ...(isFirst ? ['before it is measured'] : []),
    `state ${state}`,
    ...(isTyping ? ['while typing'] : []),
  ].join(', ')

/** Which states are not in this report. Without them it says less. */
function lacking(failed, unmeasured, drawings) {
  const lines = []

  if (failed.length + unmeasured.length === 0) return lines

  lines.push(
    'NOT COMPLETE. This says nothing about the design, only that a part of it was not looked at:',
  )
  for (const { app, cell, columns, states, why } of failed) {
    const size = cell === 'unknown' ? 'unknown' : cell
    const which = states.length > 0 ? states.join(', ') : 'it is not known which'
    const [first] = why.split('\n').filter(line => /error|timed out/i.test(line))
    const isWithout = !drawings.some(
      each =>
        each.name === 'start' &&
        each.app === app &&
        each.columns === columns &&
        each.cell === cell,
    )

    lines.push(`  ${app.name}, ${columns} columns, not drawn: ${which}`)
    if (first) lines.push(`    ${first.trim().slice(0, 200)}`)
    if (isWithout) {
      lines.push('    The first view is missing, so jumps were not looked for here.')
    }
    lines.push(
      `    Again: --app ${app.name} --columns ${columns} --cell ${size}${states.length > 0 ? ` --state ${states.join(',')}` : ''}`,
    )
  }
  for (const each of unmeasured) {
    lines.push(`  ${placeOf(each)}, not measured: ${each.detail}`)
  }

  return [...lines, '']
}

/** The biggest groups first, each with its places. */
function printed(findings) {
  const groups = Map.groupBy(findings, each => `${each.rule}\n${each.reason}`)
  const rules = [...groups.values()]
  const lines = []

  rules.sort((one, other) => other.length - one.length)
  for (const its of rules) {
    const [{ rule }] = its
    const [sentence, unit] = toldAs(rule)
    const places = its.length === 1 ? '1 place' : `${its.length} places`

    lines.push('', `${sentence} [${rule}], ${places}`)
    if (its[0].reason) lines.push(`  Why: ${its[0].reason}`)
    for (const each of its.slice(0, MOST_PLACES)) {
      const detail = each.detail && `: ${each.detail}${unit ? ` (${unit})` : ''}`

      lines.push(`  ${placeOf(each)}${detail}`)
    }
    if (its.length > MOST_PLACES) {
      const states = new Set(its.slice(MOST_PLACES).map(({ state }) => state))

      lines.push(
        `  and ${its.length - MOST_PLACES} more, in: ${[...states].join(', ')}`,
      )
    }
  }

  return lines.join('\n')
}

async function check(options, work) {
  const browserType = chromium()
  const { mod, apps, widths, cells, states } = options

  for (const part of NEEDED) {
    if (!(await stat(join(mod, part)).catch(() => undefined))) {
      throw new Refused(`${mod} is not the factory mod: it has no ${part}.`)
    }
  }
  await readyToSave(options)

  const started = Date.now()
  const progress = text => process.stderr.write(`${text}\n`)
  const prepared = []

  for (const name of apps) {
    progress(`Reading the screens of the ${name} app`)
    prepared.push(
      await prepare(name, { mod, work, browser: browserType.executablePath() }),
    )
  }
  progress(`Drawing ${apps.length * widths.length * cells.length} sets of states`)

  const only = states.length > 0 ? ['start', ...states] : []
  const { drawings, failed } = await draw(prepared, { widths, cells, only, work })
  const isUnclear = failed.some(({ states: its }) => its.length === 0)
  const missing = states.filter(
    state =>
      !drawings.some(({ name }) => name === state) &&
      !failed.some(({ states: its }) => its.includes(state)),
  )

  if (missing.length > 0 && !isUnclear) {
    throw new Refused(
      `No such state at these widths: ${missing.join(', ')}. The states are in scripts/states.test.tsx.`,
    )
  }
  if (drawings.length === 0) {
    throw new Error(`Nothing was drawn.\n${failed[0]?.why.slice(0, 2000) ?? ''}`)
  }

  const browser = await browserType.launch()

  try {
    progress(`Measuring ${drawings.length} drawings`)

    const { findings, unmeasured, count } = await measureAll(drawings, browser)
    const told = findings.map(each => ({ ...each, ...reasonFor(each) }))
    const wrong = told.filter(({ reason }) => !reason)
    const open = told.filter(({ isOpen }) => isOpen)
    const allowed = told.filter(({ reason, isOpen }) => reason && !isOpen)
    const isWhole = failed.length + unmeasured.length === 0
    const lines = [
      `${drawings.length} drawings of ${apps.join(' and ')} at ${widths.join(', ')} columns, laid out ${count} times.`,
      '',
      ...lacking(failed, unmeasured, drawings),
    ]

    if (!(await hasInter(browser))) {
      lines.push(
        'The letters of the app, Inter, are not on this machine. Words are as wide as in another face here.',
        '',
      )
    }
    if (allowed.length > 0) {
      lines.push(`ALLOWED: ${allowed.length}`, printed(allowed).slice(1), '')
    }
    if (open.length > 0) {
      lines.push(
        `KNOWN FLAWS, not mended yet: ${open.length}`,
        ...[printed(open).slice(1), ''],
      )
    }
    if (wrong.length > 0) {
      lines.push(`WRONG: ${wrong.length}`, printed(wrong).slice(1))
    } else {
      lines.push(
        `NOTHING NEW IS WRONG${isWhole ? '' : ' in what was looked at'}${told.length > 0 ? ', beside what is told above' : ''}`,
      )
    }
    lines.push(
      '',
      'This lays the drawing out as the app does, and is not the app: look at the pictures too.',
    )
    console.log(lines.join('\n'))

    if (options.json) await writeFile(options.json, JSON.stringify(told, null, 1))
    if (options.shots) {
      progress('Taking pictures')
      console.log(await savePictures(drawings, browser, options))
      if (failed.length > 0) {
        console.log('There are none of the states that were not drawn.')
      }
    }
    progress(`Took ${Math.round((Date.now() - started) / 1000)} s`)

    if (wrong.length > 0) return 1

    return isWhole ? 0 : 2
  } finally {
    await browser.close()
  }
}

/** A program that ends may still write, so removing its folder is tried again. */
const GONE = { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }

let work
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.once(signal, async () => {
    await stopAll()
    if (work) await rm(work, GONE)
    process.exit(2)
  })
}

try {
  const options = asked()

  if (options.isHelp) console.log(HELP)
  else {
    work = await mkdtemp(join(tmpdir(), 'layout-check-'))
    process.exitCode = await check(options, work)
  }
} catch (error) {
  // Its own errors say all in their words; any other is a fault in the tool.
  const isOwn = error.constructor === Error || error instanceof Refused

  console.error(isOwn ? error.message : error.stack)
  process.exitCode = 2
} finally {
  await stopAll()
  if (work) await rm(work, GONE)
}
