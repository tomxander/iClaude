import type { EngineInterface } from 'claude-code'

import type { Capture, StateName } from '../../types'
import { capture } from '../browser/capture'
import type { Failed } from '../browser/capture'
import { mockupPrints } from '../browser/mockups'
import type { Sums } from '../line/keep'
import type { Folder } from '../browser/mockups'
import { redraw } from '../browser/redraw'

/** A mockup as it is looked at. */
export type Shot = {
  home: string
  folder: Folder
  name: string // without `.html`
  width: 390 | 1440
  state: StateName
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

/** Browsers that run at once for one who goes fast past many screens. */
const MOST_AT_ONCE = 2

// In memory and not in `$.state`, which is no place for megabytes. A new load
// of the code takes them anew.
const kept = new Map<string, Capture>() // the longest unseen first
const failures = new Map<string, Failed>()
const latest = new Map<string, string>() // the last print shown, by shot
const running = new Set<string>()
let wanted: string | undefined

const keyOf = ({ home, folder, name, width, state }: Shot) =>
  JSON.stringify([home, folder, name, width, state])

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
async function tell($: EngineInterface, tries = 1): Promise<void> {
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

function keep(shot: Shot, print: string, came: Capture | Failed): void {
  const key = withPrint(shot, print)

  if ('failed' in came) {
    failures.set(key, came)
    // Reasons are short, and yet there is no end to them otherwise.
    if (failures.size > 50) failures.delete(failures.keys().next().value!)

    return
  }

  const before = latest.get(keyOf(shot))

  if (before !== undefined) kept.delete(before)
  latest.set(keyOf(shot), key)
  kept.set(key, came)

  while (kept.size > MOST_KEPT) kept.delete(kept.keys().next().value!)
  for (const [of, one] of latest) if (!kept.has(one)) latest.delete(of)
}

/** Takes the picture, unless the person has gone on to another. */
async function take(
  $: EngineInterface,
  shot: Shot,
  print: string,
): Promise<void> {
  const key = withPrint(shot, print)

  if (key !== wanted || running.has(key) || running.size >= MOST_AT_ONCE) return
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
      png: true,
    })

    // One of files that changed meanwhile is of neither; the next is on its way.
    if ((await shotPrint($, shot)) === print) keep(shot, print, came)
  } finally {
    running.delete(key)
    await tell($)
  }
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
  const key = withPrint(shot, print)
  const found = kept.get(key)

  if (found) {
    // Seen last, it is the last to go.
    kept.delete(key)
    kept.set(key, found)

    return { capture: found, isOld: false, isComing: false }
  }

  const failure = failures.get(key)

  // The one before is of another screen by now, and would stay for good.
  if (failure) return { isOld: false, isComing: false, failure }

  const old = kept.get(latest.get(keyOf(shot)) ?? '')

  wanted = key
  $.clock.after(0, () => {
    void take($, shot, print).catch(() => undefined)
  })

  return {
    ...(old && { capture: old }),
    isOld: old !== undefined,
    isComing: true,
  }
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

const drawings = new WeakMap<Capture, Map<number, Drawing>>()

/** A section of the picture as an SVG, worked out once. */
export function drawingOf(of: Capture, section: number): Drawing {
  const all = drawings.get(of) ?? new Map<number, Drawing>()
  const found = all.get(section) ?? redraw(of, section)

  all.set(section, found)
  drawings.set(of, all)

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
