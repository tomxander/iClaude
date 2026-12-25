let last: Promise<unknown> = Promise.resolve()

/**
 * Does it once all that was begun this way before is done. The person's edits
 * come faster than their files are written, and a check that runs beside them
 * begins and ends between two of them: neither may see half of the other.
 *
 * Nothing done this way may itself wait for `alone`.
 */
export function alone<T>(work: () => Promise<T>): Promise<T> {
  const mine = last.then(work)

  last = mine.catch(() => undefined)

  return mine
}
