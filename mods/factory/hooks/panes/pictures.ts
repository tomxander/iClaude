import type { EngineInterface } from 'claude-code'

import type { Capture, StateName } from '../../types'
import { capture } from '../browser/capture'
import type { Failed } from '../browser/capture'
import { mockupPrints } from '../browser/mockups'
import type { Sums } from '../line/keep'
import type { Folder } from '../browser/mockups'
import { redraw, redrawFrom, thumb } from '../browser/redraw'

/** A mockup as it is looked at. */
export type Shot = {
  home: string
  folder: Folder
  name: string // without `.html`
  width: 390 | 1440
  state: StateName
  // For the canvas: with its letters as shapes, and no picture of the browser's.
  isDrawn?: true
}

/** What there is to show of a mockup now. */
export type Picture = {
  capture?: Capture
  isOld: boolean // `capture` is of the files before a change; a new one comes
  isComing: boolean
  failure?: Failed
}

/** Pictures kept, a few MB each at the most: enough to go back and forth. */
const MOST_KEPT = 8

/** Of the canvas, which has every screen at once and none with a PNG. */
const MOST_DRAWN = 40

/** Browsers that run at once for one who goes fast past many screens. */
const MOST_AT_ONCE = 2

// In memory and not in `$.state`, which is no place for megabytes. A new load
// of the code takes them anew.
const kept = new Map<string, Capture>() // the longest unseen first
const failures = new Map<string, Failed>()
const latest = new Map<string, string>() // the last print shown, by shot
const running = new Set<string>()
let wanted: string | undefined
let queue: { shot: Shot; print: string }[] = [] // of the canvas, the first first

const keyOf = ({ home, folder, name, width, state, isDrawn }: Shot) =>
  JSON.stringify([home, folder, name, width, state, isDrawn === true])

const withPrint = (shot: Shot, print: string) => `${keyOf(shot)} ${print}`

/** A print of the mockup and of all it loads, or undefined without one. */
export async function shotPrint(
  $: EngineInterface,
  { home, folder, name }: Pick<Shot, 'home' | 'folder' | 'name'>,
  sums?: Sums,
): Promise<string | undefined> {
  return (await mockupPrints($, home, [name], folder, sums)).get(name)
}

const TELLS_AGAIN_MS = 50
const MOST_TELLS = 100

/**
 * Has the studio drawn again. A picture comes beside the drawing, and while
 * that goes on no state may be written: then it is told a little later.
 */
export async function tell(
  $: EngineInterface,
  tries = 1,
): Promise<void> {
  try {
    await $.state.set(
      { plugin: 'factory', key: 'pictures' },
      crypto.randomUUID(),
    )
  } catch {
    if (tries < MOST_TELLS) {
      $.clock.after(TELLS_AGAIN_MS, () => void tell($, tries + 1))
    }
  }
}

/** By a key: what of the two kinds a picture is. */
const isDrawn = (key: string) => /,true\](?: |$)/.test(key)

function keep(shot: Shot, print: string, came: Capture | Failed): void {
  const key = withPrint(shot, print)

  if ('failed' in came) {
    failures.set(key, came)
    // Reasons are short, and yet there is no end to them otherwise.
    if (failures.size > Math.max(50, queue.length)) {
      failures.delete(failures.keys().next().value!)
    }

    return
  }

  const before = latest.get(keyOf(shot))

  if (before !== undefined) kept.delete(before)
  latest.set(keyOf(shot), key)
  kept.set(key, came)

  const its = [...kept.keys()].filter(each => isDrawn(each) === isDrawn(key))
  const most = isDrawn(key) ? MOST_DRAWN : MOST_KEPT
  // What is on the canvas now would only be taken again, and push out the next.
  const inUse = new Set(queue.map(({ shot, print }) => withPrint(shot, print)))

  for (const each of its.slice(0, -most)) if (!inUse.has(each)) kept.delete(each)
  for (const [of, one] of latest) if (!kept.has(one)) latest.delete(of)
}

/** Takes the picture, unless the person has gone on to another. */
async function take(
  $: EngineInterface,
  shot: Shot,
  print: string,
): Promise<void> {
  const key = withPrint(shot, print)

  const isWanted =
    key === wanted ||
    queue.some(each => withPrint(each.shot, each.print) === key)

  if (!isWanted || running.has(key) || running.size >= MOST_AT_ONCE) return
  // Two drawings may have asked for it before the first had it.
  if (kept.has(key) || failures.has(key)) return

  running.add(key)

  try {
    const { home: root, folder, name: screen, width, state } = shot
    const came = await capture($, {
      root,
      folder,
      screen,
      width,
      state,
      png: shot.isDrawn !== true,
      letters: shot.isDrawn === true,
    })

    // One of files that changed meanwhile is of neither; the next is on its way.
    if ((await shotPrint($, shot)) === print) keep(shot, print, came)
  } finally {
    running.delete(key)
    // Without one it is of files that are no more: the next drawing asks anew,
    // and where there is none, as with a closed pane, nobody waits for it.
    if (!kept.has(key) && !failures.has(key)) {
      queue = queue.filter(each => withPrint(each.shot, each.print) !== key)
    }
    pump($)
    await tell($)
  }
}

/** Has the next of the canvas's pictures taken, as many at once as may be. */
function pump($: EngineInterface): void {
  for (const { shot, print } of queue) {
    if (running.size >= MOST_AT_ONCE) return

    const key = withPrint(shot, print)

    if (!running.has(key) && !kept.has(key) && !failures.has(key)) {
      void take($, shot, print).catch(() => undefined)
    }
  }
}

/** What there is to show of a mockup by `print`, and nothing asked for. */
function foundOf(shot: Shot, print: string): Picture {
  const key = withPrint(shot, print)
  const found = kept.get(key)

  if (found) {
    // Seen last, it is the last to go.
    kept.delete(key)
    kept.set(key, found)

    return { capture: found, isOld: false, isComing: false }
  }

  const failure = failures.get(key)

  if (failure) return { isOld: false, isComing: false, failure }

  const old = kept.get(latest.get(keyOf(shot)) ?? '')

  return {
    ...(old && { capture: old }),
    isOld: old !== undefined,
    isComing: true,
  }
}

/**
 * What there is to show of all the pictures of the canvas, for a drawing to
 * call once with those it needs, the one looked at first. The rest come one
 * after the other, and those of an earlier drawing are asked for no more.
 */
export function picturesOf(
  $: EngineInterface,
  shots: { shot: Shot; print: string }[],
): Picture[] {
  queue = shots
  $.clock.after(0, () => pump($))

  return shots.map(({ shot, print }) => foundOf(shot, print))
}

/**
 * What there is to show of the mockup, as its files are by `print`. For a
 * drawing to call: where there is nothing yet it has the picture taken beside
 * the drawing, once, and the studio is drawn again when it comes.
 */
export function pictureOf(
  $: EngineInterface,
  shot: Shot,
  print: string,
): Picture {
  const found = foundOf(shot, print)

  if (found.isComing) {
    wanted = withPrint(shot, print)
    $.clock.after(0, () => {
      void take($, shot, print).catch(() => undefined)
    })
  }

  return found
}

/** Forgets the pictures of a screen's variants: the next three are others. */
export function forgetVariants(screen: string): void {
  for (const [shot, key] of latest) {
    const [, folder, name] = JSON.parse(shot) as string[]

    if (folder === 'variants' && name?.slice(0, -2) === screen) {
      latest.delete(shot)
      kept.delete(key)
    }
  }
}

/** Forgets what failed by the machine's fault, which may be mended by now. */
export function forgetFaults(): void {
  for (const [key, { isMachine }] of failures) {
    if (isMachine) failures.delete(key)
  }
}

/** Forgets what failed, for it to be tried again. */
export async function tryAgain($: EngineInterface): Promise<void> {
  failures.clear()
  await tell($)
}

export type Drawing = ReturnType<typeof redraw>

const drawings = new WeakMap<Capture, Map<string, Drawing>>()

/** A section of the picture as an SVG, worked out once. */
export function drawingOf(
  of: Capture,
  section: number,
  isDrawn = false,
): Drawing {
  const all = drawings.get(of) ?? new Map<string, Drawing>()
  const key = `${section} ${isDrawn}`
  const found =
    all.get(key) ??
    (isDrawn ? redraw(of, section, { isDrawn }) : redraw(of, section))

  all.set(key, found)
  drawings.set(of, all)

  return found
}

const windows = new WeakMap<Capture, Map<string, string>>()

/** What a window shows of a screen from there on, worked out once. */
export function windowDrawn(of: Capture, from: number, high: number): string {
  const all = windows.get(of) ?? new Map<string, string>()
  const key = `${from} ${high}`
  const found = all.get(key) ?? redrawFrom(of, from, high)

  all.set(key, found)
  windows.set(of, all)

  return found
}

const thumbs = new WeakMap<Capture, Map<number, string>>()

/** The top of a screen as a small picture, worked out once. */
export function thumbOf(of: Capture, width: number): string {
  const all = thumbs.get(of) ?? new Map<number, string>()
  const found = all.get(width) ?? thumb(of, width)

  all.set(width, found)
  thumbs.set(of, all)

  return found
}

/** The most an `Image` takes, in base64. */
const MOST_PNG = 2_796_202

/** What a PNG begins with: its signature, then a header of 13 bytes. */
const PNG_HEAD = '\x89PNG\r\n\x1a\n\0\0\0\rIHDR'

/**
 * The size of a PNG by its head, or undefined where it is none to be shown:
 * Claude Code would then refuse all that the pane draws.
 */
export function sizeOf(
  png: string | undefined,
): { width: number; height: number } | undefined {
  if (png === undefined || png.length > MOST_PNG) return undefined

  try {
    const head = atob(png.slice(0, 44))

    if (head.length < 33 || !head.startsWith(PNG_HEAD)) return undefined

    const view = new DataView(
      Uint8Array.from(head, char => char.charCodeAt(0)).buffer,
    )
    const size = { width: view.getUint32(16), height: view.getUint32(20) }

    return size.width > 0 && size.height > 0 ? size : undefined
  } catch {
    return undefined
  }
}
