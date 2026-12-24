import type { Pressed } from '../../types'

/** There where tests run, and in no types of theirs. */
declare const setTimeout: (run: () => void, ms: number) => unknown

export const aWhile = (ms: number) =>
  new Promise<void>(resolve => setTimeout(resolve, ms))

// One test runs at a time, and each begins with a table of its own.
let stirred = 0
let isAtIt = false

/** A new table: nothing of the last one goes on. */
export function afresh() {
  isAtIt = false
}

/** Notes that the mod did something: read a file, kept a value. */
export function stir() {
  stirred++
}

/** Notes what the panes are told of a press, for `pressDone` to wait by. */
export function stirPress(value: unknown) {
  isAtIt = (value as Pressed | undefined)?.working !== undefined
}

/** Rounds in which nothing happened, after which nothing is on its way. */
const STILL = 6

/**
 * Waits until the mod does nothing more. It works its prints out in real time,
 * which no mocked clock waits for; one worked out here after those that it has
 * begun is through after them.
 */
export async function still(clock: { settle: () => Promise<unknown> }) {
  let quiet = 0
  let before = -1

  for (let tries = 0; tries < 2000 && quiet < STILL; tries++) {
    for (let i = 0; i < 3; i++) await clock.settle()
    await crypto.subtle.digest('SHA-256', new Uint8Array(1))
    await aWhile(1)
    quiet = stirred === before ? quiet + 1 : 0
    before = stirred
  }
}

/**
 * Waits until the press is carried out, which its handler does not wait for:
 * what a test presses it asks the outcome of.
 */
export async function pressDone() {
  for (let tries = 0; tries < 3000 && isAtIt; tries++) await aWhile(1)
}
