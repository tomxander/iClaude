/**
 * Why there is no picture, in words for the person. `isMachine` where no other
 * mockup would fare better.
 */
export class Failure extends Error {
  constructor(why, isMachine = false) {
    super(why)
    this.isMachine = isMachine
  }
}

/** `promise`, or `late` where it takes longer. */
export function within(promise, ms, late) {
  let timer
  const limit = new Promise(done => {
    timer = setTimeout(done, ms, late)
  })

  return Promise.race([promise, limit]).finally(() => clearTimeout(timer))
}
