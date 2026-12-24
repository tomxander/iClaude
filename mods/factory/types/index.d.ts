export type Station = 'brief' | 'design' | 'build' | 'review' | 'ship'
export type Status = 'waiting' | 'working' | 'ready' | 'approved' | 'done'
export type Line = {
  version: 1
  name: string // kebab-case, from the idea
  idea: string
  station: Station
  status: Record<Station, Status>
  systemVersion: number // starts at 1 when Design is first ready; 0 until then
}
export type Approvals = { brief?: string; design?: string } // SHA-256 of the approved files
export type Strays = {
  paths: string[] // app files changed before the design was approved
  isWatchOff: boolean // the project has too many files to watch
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
}
export type Paint =
  | {
      k: 'box'
      x: number
      y: number
      w: number
      h: number
      r: number
      fill?: string
      gradient?: { angle: number; stops: string[] }
      border: [number, string][]
      isImage?: true
    }
  | {
      k: 'text'
      x: number
      y: number
      w: number
      s: string
      color: string
      size: number
      weight: number
      family: string
    }
  | {
      k: 'svg'
      x: number
      y: number
      w: number
      h: number
      viewBox: string
      attrs: Record<string, string>
      inner: string
    }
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
      strays: Strays
      // For the watch alone: the strays Claude has been told of, and notes on
      // commands cut short, which the next command's result carries.
      watch: { told: string[]; notes: string[] }
      capture: Capture | 'none' | 'working'
    }
  }
}
