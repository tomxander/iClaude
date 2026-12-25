import type { Line, Station, Status } from '../../types'

export type Moved = { line: Line } | { refused: string }

export const STATIONS: readonly Station[] = [
  'brief',
  'design',
  'build',
  'review',
  'ship',
]

/** The stations the person approves, in the order the line reaches them. */
export const APPROVABLE = ['brief', 'design'] as const

export type Approvable = (typeof APPROVABLE)[number]

/** Whether the line is where the person approves and app code waits. */
export const isApprovable = (station: Station): station is Approvable =>
  APPROVABLE.some(each => each === station)

/** Each station as the person reads it. */
export const TITLES: Record<Station, string> = {
  brief: 'Brief',
  design: 'Design',
  build: 'Build',
  review: 'Review',
  ship: 'Ship',
}

const isStation = (name: string): name is Station =>
  (STATIONS as readonly string[]).includes(name)

const NAME_LENGTH = 40

const nameOf = (idea: string) => {
  const words = idea
    .normalize('NFC')
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(word => /[\p{L}\p{N}]/u.test(word))
    .slice(0, 4)
    .join('-')
  const capped = Array.from(words).slice(0, NAME_LENGTH).join('')

  return capped.replace(/-$/, '') || 'app'
}

const withStatus = (line: Line, station: Station, status: Status): Line => ({
  ...line,
  status: { ...line.status, [station]: status },
})

export function startLine(idea: string): Moved {
  const trimmed = idea.trim()

  if (trimmed === '') return { refused: 'A line needs an idea to start from.' }

  return {
    line: {
      version: 1,
      name: nameOf(trimmed),
      idea: trimmed,
      station: 'brief',
      status: {
        brief: 'working',
        design: 'waiting',
        build: 'waiting',
        review: 'waiting',
        ship: 'waiting',
      },
      systemVersion: 0,
    },
  }
}

/**
 * Every time Design becomes ready its system is a new version. `print` is of
 * the station's files as they were checked for it.
 */
export function readyStation(line: Line, print?: string): Moved {
  const { station } = line

  if (line.status[station] !== 'working') {
    return { refused: `${TITLES[station]} is not being worked on.` }
  }

  return { line: asReady(line, print) }
}

/** The line without the print of a station that is ready no more. */
function unreadied({ readyPrint: _, ...line }: Line): Line {
  return line
}

function asReady(line: Line, print: string | undefined): Line {
  const { station } = line
  const ready = {
    ...unreadied(withStatus(line, station, 'ready')),
    ...(print !== undefined && { readyPrint: print }),
  }

  return station === 'design'
    ? { ...ready, systemVersion: line.systemVersion + 1 }
    : ready
}

/**
 * Hands over once more a station that is ready, whose files are no longer
 * those it became ready with: as they are now, and a design at its next
 * version.
 */
export function readyAgain(line: Line, print: string): Moved {
  const { station } = line

  if (line.status[station] !== 'ready') {
    return { refused: `${TITLES[station]} is not ready.` }
  }

  return { line: asReady(line, print) }
}

export function approveStation(line: Line): Moved {
  const { station } = line

  if (line.status[station] !== 'ready') {
    return { refused: `${TITLES[station]} is not ready to approve.` }
  }

  const approved = unreadied(withStatus(line, station, 'approved'))
  const next = STATIONS[STATIONS.indexOf(station) + 1]

  return {
    line: next
      ? { ...withStatus(approved, next, 'working'), station: next }
      : approved,
  }
}

/**
 * Has a design that is there already wait for the person at the version it
 * has: one approved elsewhere needs no work here.
 */
export const asItWas = (line: Line): Line => ({
  ...withStatus(line, 'design', 'ready'),
  systemVersion: Math.max(line.systemVersion, 1),
})

/** The ways back there are, as the person types them. */
export const waysBack = ({ station }: Line): string =>
  STATIONS.slice(0, STATIONS.indexOf(station) + 1)
    .map(each => `/factory back ${each}`)
    .join(' or ')

export function backTo(line: Line, station: string): Moved {
  if (!isStation(station)) {
    return {
      refused: `There is no station "${station}". Type ${waysBack(line)}.`,
    }
  }

  const target = STATIONS.indexOf(station)
  const current = STATIONS.indexOf(line.station)

  if (target > current) {
    return { refused: `The line has not reached ${TITLES[station]} yet.` }
  }

  if (target === current && line.status[station] === 'working') {
    return { refused: `${TITLES[station]} is already being worked on.` }
  }

  const status = { ...line.status, [station]: 'working' as const }
  for (const later of STATIONS.slice(target + 1)) status[later] = 'waiting'

  return { line: { ...unreadied(line), station, status } }
}

export function reviseStation(line: Line): Moved {
  const { station } = line

  if (line.status[station] !== 'ready') {
    return { refused: `${TITLES[station]} is not ready, so has no work to revise.` }
  }

  return { line: withStatus(line, station, 'working') }
}
