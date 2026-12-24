export type Station = 'brief' | 'design' | 'build' | 'review' | 'ship'
export type Status = 'waiting' | 'working' | 'ready' | 'approved' | 'done'
export type Line = {
  version: 1
  name: string // kebab-case, from the idea
  idea: string
  station: Station
  status: Record<Station, Status>
  systemVersion: number // starts at 1 when Design is first ready; 0 until then
  // SHA-256 of brief.md as the person approved it, to tell on a machine with
  // no record whether it is still the one the design was made from. A claim to
  // compare with, never an approval.
  briefPrint?: string
}
export type Approvals = { brief?: string; design?: string } // SHA-256 of the approved files
export type Strays = {
  paths: string[] // app files changed before the design was approved
  // the files could not be compared: too many of them, or no room to keep the
  // baseline; `paths` then holds those known before
  isWatchOff: boolean
}
/**
 * Where the project is. `home` is its folder in the main checkout, or in the
 * session's worktree where only that has a line, links followed: the line, its
 * approvals and its files are there, whichever copy the session works in.
 * `root` is the folder the session works in; it differs
 * from `home` only in a worktree, or by a link in its spelling.
 */
export type Place = {
  root: string
  home: string
  isWorktree: boolean
  isLost?: true // which project this is could not be told
}
export type StateName = 'default' | 'empty' | 'loading' | 'error'
export type Finding = {
  area:
    | 'hierarchy'
    | 'spacing'
    | 'type'
    | 'colour'
    | 'consistency'
    | 'accessibility'
    | 'flow'
  screen?: string
  text: string
}
export type Critique = {
  scores: Record<Finding['area'], number> // 1..5
  findings: Finding[]
  // the version judged: the one the design has, or gets once it is ready
  systemVersion: number
}
/** Radii from the top left on, clockwise. */
export type Corners = [number, number, number, number]
/** What any painted thing may have beside its own shape. */
export type Placed = {
  // the part of the page it shows in, where an ancestor cuts it off
  clip?: { x: number; y: number; w: number; h: number; corners: Corners }
  // a CSS matrix (a to f) it is drawn through, `clip` too: x, y, w and h are
  // those before it. A mere shift is in x and y already.
  turn?: [number, number, number, number, number, number]
}
export type Paint =
  | (Placed & {
      k: 'box'
      x: number
      y: number
      w: number
      h: number
      r: number
      fill?: string
      gradient?: {
        angle: number
        stops: string[] // bare colours
        at?: number[] // where each stop is, 0 to 1 along the line; else evenly
        radial?: { x: number; y: number; rx: number; ry: number } // no `angle`
      }
      border: [number, string][] // top, right, bottom, left; or none
      corners?: Corners // where they are not all `r`
      dash?: 'dashed' | 'dotted' // the border's style where not solid
      isImage?: true
    })
  | (Placed & {
      k: 'text'
      x: number
      y: number
      w: number
      s: string
      color: string
      size: number
      weight: number
      family: string
      spacing?: number // letter spacing in px
      isItalic?: true
      decoration?: string // of `text-decoration`: underline, line-through
      whole?: string // the start of the text this is one line of
    })
  | (Placed & {
      k: 'svg'
      x: number
      y: number
      w: number
      h: number
      viewBox: string
      attrs: Record<string, string>
      inner: string
    })
export type Capture = {
  w: number
  h: number
  bg: string
  paint: Paint[]
  png?: string // base64
}

declare module 'claude-code' {
  interface PluginState {
    factory: {
      line: Line | null
      tab: 'flows' | 'system' | 'screens' | 'critique'
      screen: number
      width: 390 | 1440
      state: StateName
      critique: Critique | null
      // When a station last became ready, or when the turn it did so in ended.
      // `isByApprove` where the person's own approval of the brief did it.
      readied: { at: number; isTurnOver: boolean; isByApprove?: true }
      strays: Strays
      // The project of the session while its root is `at`, whatever git says;
      // `isLeaving` while Claude moves it to a worktree.
      place: { at: string; place: Place; isLeaving?: true }
      // For the watch alone: the strays Claude has been told of; notes on
      // commands cut short, which the next command's result carries; the
      // folders no longer listed, and whether Claude has been told of that.
      watch: {
        told: string[]
        notes: string[]
        off: string[]
        isOffTold: boolean
      }
      capture: Capture | 'none' | 'working'
      // The browser found, as a path; unset until one is.
      browser: string
      // The contrast problems of each screen looked at, by the print of what
      // the screen is made of. Only screens whose every picture was read.
      looks: Record<string, string[]>
    }
  }
}
