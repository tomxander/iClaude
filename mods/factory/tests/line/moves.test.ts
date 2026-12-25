import { describe, expect, test } from 'claude-code/testing'

import {
  approveStation,
  backTo,
  readyAgain,
  readyStation,
  reviseStation,
  startLine,
} from '../../hooks/line/moves'
import type { Moved } from '../../hooks/line/moves'
import type { Line } from '../../types'

const lineOf = (moved: Moved): Line => {
  if ('refused' in moved) throw new Error(moved.refused)
  return moved.line
}

const reasonOf = (moved: Moved): string => {
  if ('line' in moved) throw new Error(`moved to ${moved.line.station}`)
  return moved.refused
}

const atBrief = () => lineOf(startLine('A recipe app for weeknight cooks'))
const through = (line: Line) => lineOf(approveStation(lineOf(readyStation(line))))
const atDesign = () => through(atBrief())
const atBuild = () => through(atDesign())

describe('line moves', () => {
  test('an idea starts a line at Brief', () => {
    const line = atBrief()

    expect(line.version).toBe(1)
    expect(line.idea).toBe('A recipe app for weeknight cooks')
    expect(line.station).toBe('brief')
    expect(line.status).toEqual({
      brief: 'working',
      design: 'waiting',
      build: 'waiting',
      review: 'waiting',
      ship: 'waiting',
    })
    expect(line.name).toBe('a-recipe-app-for')
  })

  test('a name is kebab-case without punctuation', () => {
    expect(lineOf(startLine("  Cook's  To-Do, v2!  ")).name).toBe('cooks-to-do-v2')
    expect(lineOf(startLine('Café menu')).name).toBe('café-menu')
  })

  test('a name is at most 40 characters, with no trailing hyphen', () => {
    const long = lineOf(startLine(`${'a'.repeat(50)} app`)).name
    const cut = lineOf(startLine(`${'b'.repeat(39)} cooks`)).name

    expect(long).toBe('a'.repeat(40))
    expect(cut).toBe('b'.repeat(39))
  })

  test('an idea with no letters or digits is named app', () => {
    expect(lineOf(startLine('?! ...')).name).toBe('app')
  })

  test('an empty idea is refused', () => {
    expect(startLine('  ')).toHaveProperty('refused')
  })

  test('a station still working cannot be approved', () => {
    expect(reasonOf(approveStation(atBrief()))).toContain('not ready')
  })

  test('a station already ready cannot be readied again', () => {
    const ready = lineOf(readyStation(atBrief()))

    expect(reasonOf(readyStation(ready))).toContain('not being worked on')
  })

  test('approving Brief moves to Design; approving Design moves to Build', () => {
    const design = atDesign()

    expect(design.station).toBe('design')
    expect(design.status.brief).toBe('approved')
    expect(design.status.design).toBe('working')

    const build = through(design)

    expect(build.station).toBe('build')
    expect(build.status.design).toBe('approved')
    expect(build.status.build).toBe('working')
  })

  test('approving Ship, the last station, stays on it', () => {
    const ship = through(through(atBuild()))
    const shipped = through(ship)

    expect(shipped.station).toBe('ship')
    expect(shipped.status.ship).toBe('approved')
  })

  test('back design from Build reopens Design and resets Build', () => {
    const line = lineOf(backTo(atBuild(), 'design'))

    expect(line.station).toBe('design')
    expect(line.status).toEqual({
      brief: 'approved',
      design: 'working',
      build: 'waiting',
      review: 'waiting',
      ship: 'waiting',
    })
  })

  test('back to a later or unknown station is refused', () => {
    expect(reasonOf(backTo(atBrief(), 'build'))).toContain('Build')
    expect(reasonOf(backTo(atBrief(), 'nope'))).toMatch(/"nope".*back brief/)
  })

  test('back to the current station reopens it only when it is not working', () => {
    const ready = lineOf(readyStation(atBrief()))

    expect(lineOf(backTo(ready, 'brief')).status.brief).toBe('working')
    expect(reasonOf(backTo(atBrief(), 'brief'))).toContain('already')
  })

  test('a redirect returns a ready station to working', () => {
    const ready = lineOf(readyStation(atBrief()))

    expect(lineOf(reviseStation(ready)).status.brief).toBe('working')
    expect(reasonOf(reviseStation(atBrief()))).toContain('not ready')
  })

  test('Design ready, revised, ready again is system v2', () => {
    expect(atDesign().systemVersion).toBe(0)

    const first = lineOf(readyStation(atDesign()))

    expect(first.systemVersion).toBe(1)

    const revised = lineOf(reviseStation(first))

    expect(lineOf(readyStation(revised)).systemVersion).toBe(2)
  })

  test('a move leaves the line it was given unchanged', () => {
    const line = lineOf(readyStation(atDesign()))
    const working = atDesign()
    const before = JSON.stringify([line, working])

    readyStation(working)
    approveStation(line)
    backTo(line, 'brief')
    reviseStation(line)

    expect(JSON.stringify([line, working])).toBe(before)
  })

  test('a station keeps the print it became ready with, until it is ready no more', () => {
    const print = 'ab'.repeat(32)
    const ready = lineOf(readyStation(atDesign(), print))

    expect(ready.readyPrint).toBe(print)
    // At work again it says nothing, and the next ready replaces it.
    expect(lineOf(readyStation(lineOf(reviseStation(ready)))).readyPrint).toBeUndefined()
    expect(lineOf(approveStation(ready)).readyPrint).toBeUndefined()
    expect(lineOf(backTo(ready, 'brief')).readyPrint).toBeUndefined()
  })

  test('handed over again, a design is a version on, with its new print', () => {
    const other = 'cd'.repeat(32)
    const ready = lineOf(readyStation(atDesign(), 'ab'.repeat(32)))

    expect(lineOf(readyAgain(ready, other))).toEqual({
      ...ready,
      systemVersion: 2,
      readyPrint: other,
    })
    expect(lineOf(readyAgain(lineOf(readyStation(atBrief())), other))).toMatchObject({
      systemVersion: 0,
      readyPrint: other,
    })
    expect(reasonOf(readyAgain(atDesign(), other))).toBe('Design is not ready.')
  })
})
