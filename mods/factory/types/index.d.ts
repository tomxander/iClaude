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
  // SHA-256 of the files of the station the line is at, as they were checked
  // when it last became ready; it says something only while that is ready.
  // What the person approves is compared with it: a claim, never an approval.
  readyPrint?: string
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
  title?: string // the problem in a few words
  part?: string // the words on the part it is about, or its name
  text: string
}
export type Critique = {
  scores: Record<Finding['area'], number> // 1..5
  findings: Finding[]
  // the version judged: the one the design has, or gets once it is ready
  systemVersion: number
  // The fingerprint of the design as it was judged, to tell whether it changed.
  print?: string
  at?: number // when it was kept
}
/**
 * The critique that runs: `asked` until its turn begins, and `void` once the
 * line it is of is over. It ends as the critique is kept, as its own turn ends
 * without one, or as its prompt is dropped, and by nothing else.
 */
export type Judging = Pick<Critique, 'print' | 'systemVersion'> & {
  id: string // of what was asked, as in `Going`; the critic's where Claude ran it
  // `over`: nothing runs, and what comes of it late is still of this design.
  is: 'asked' | 'begun' | 'void' | 'over'
  isTaken?: true // while `asked`: the prompt was not refused
  // The turns begun before it was asked, then the turn whose end settles it.
  turn: number
  agent?: string // the critic, while it runs
  isBeside?: true // it goes on after the turn that started it
}
/**
 * What a press of a button came to: `done`; `unfit`, with the `problems` that
 * keep the station from being approved; `soon`, pressed before there was time
 * to look; `refused` for any other reason; or Claude was asked to see to it,
 * `asked` being for what the studio asks. `failed` is a press there that
 * changed nothing, which is no word on an approval.
 */
export type Outcome = {
  isWarning?: true // of `done`: it says what the person should not miss
  is:
    | 'done'
    | 'unfit'
    | 'soon'
    | 'refused'
    | 'fixing'
    | 'undoing'
    | 'asked'
    | 'failed'
  text: string // whole, as the command answers it
  short?: string // for the pane, where a button does what `text` says to type
  problems?: string[]
  // Of `unfit`: what was done all the same, before the reasons.
  first?: string
}
/**
 * What the buttons of the factory's panes do. Each new one needs its words in
 * `workingOn` and its doer in `actOnPress`: the compiler asks for both.
 */
export type PressAction =
  | 'approve'
  | 'accept'
  | 'fix'
  | 'undo'
  | 'again'
  | DesignAction
/** Those that change the design itself, or ask Claude for a change of it. */
export type DesignAction =
  | 'change'
  | 'variants'
  | 'use'
  | 'check'
  | 'missing'
  | 'browser'
  | 'token'
  | 'finding'
  | 'findings'
  | 'critique'
/**
 * What became of a button of the factory's panes. `working` while it is at it, `by`
 * naming the load of this code that is. `answer` is dropped once the line is
 * written, and is shown while the line is as `mark` says; `turn` counts the
 * turns begun before the press, for it to go with the next one that ends.
 */
export type Pressed = {
  working?: {
    action: PressAction
    station: Station
    by: string
    isPressedMore?: true // another came meanwhile, which was not taken
  }
  answer?: Omit<Outcome, 'short'> & {
    mark: string
    turn: number
    note?: string // what a later press came to, that took nothing back of it
  }
}
/**
 * What Claude was last asked by an act of the person's: to go on at the
 * station, or by a button. `asked` until a turn begins, and `missed` where
 * none did; `typed` is what the person can type then.
 */
export type Going = {
  id: string
  what: 'station' | 'fix' | 'undo' | 'check' | 'browser' | 'critique' | 'wish'
  station: Station
  typed: string
  is: 'asked' | 'begun' | 'missed'
  isTaken?: true // while `asked`: the prompt was not refused
  // Of a `wish`, a change of the design the person asked for in the studio: it
  // outlives a handover of the design, which can't be approved without it.
  wish?: Wish
  isHeard?: true // once `missed`: Claude has it beside the prompt that is typed
  turn: number // the turns begun before it was asked
}
/** A change of the design, as the panes and the refusals name it. */
export type Wish = {
  what: string // `your change to home`
  doing: string // `Claude is changing home`
  sent: string // what Claude was sent, by which its turn is known
  // The design as it was ready before this was asked, for it to be so again
  // where Claude never begins; none where it was at work already.
  was?: Was
  words?: string // the key in `words` of what the person typed for it
}
/**
 * A design that was ready: its fingerprint, the line as its record held it, an
 * approval that lapsed included, and the version that record got as the design
 * was taken back to work, which any later write of the line moves.
 */
export type Was = { print: string; line: Line; version: number }
/**
 * What Claude is to be told beside a prompt that waits, once the turn of that
 * prompt begins: told at once it would reach the turn that runs, without it.
 */
export type Held = {
  id: string // of what was asked, as in `Going`
  sent: string // the prompt, by which its turn is known
  note: string
  isWish?: true // it is true of a design at work alone
  isTold?: true // no turn was on, so it went before the prompt
  turn: number // the turns begun before it was asked
}
/** One of the three mockups a screen is tried in. */
export type Letter = 'a' | 'b' | 'c'
/** The parts of the design system that are looked at by themselves. */
export type SystemPart = 'colour' | 'type' | 'space' | 'shape' | 'components'
/** A token whose value is being typed, with what the field holds. */
export type Editing = {
  name: string
  text: string
  at: string // the value the token had as the field was opened
  why?: string // why it was not taken
  isHeld?: true // it was sent while another was checked, and not taken
}
/** A value the person gave a token in the studio, and the one before it. */
export type TokenEdit = { name: string; from: string; to: string }
/**
 * What a browser is asked of a value typed for a token: whether any of these
 * properties, which such a token serves, takes it. `value` has no `var()`.
 */
export type Question = { value: string; properties: string[] }
/**
 * A change of the person's own that took the design back to work, kept until
 * the design is ready again: a session may end before the check is through.
 * `version` is that of the line's record since; `print` is of the design with
 * the change made, and missing until it is.
 */
export type Tried = {
  version: number
  print?: string
  told: string // what was changed, as it was said
  warning?: string // what is to be said of it in place of that it is checked
  edits: TokenEdit[] // to be taken back
  // While it is made, for a session that finds it so: the files' print before
  // it, what is so if they have that still, and the note this one took over.
  was?: string
  unmade?: string
  earlier?: Tried
}
/** What the design studio shows; what is not there any more reads as the first. */
export type View = {
  tab: 'screens' | 'flows' | 'system' | 'critique'
  screen?: string // the first until one is chosen
  width: 390 | 1440
  state: StateName
  pick: Letter | 'original'
  section: number // of a long screen's drawing, from 0
  part?: SystemPart // of the design system; its colours without
  editing?: Editing | null
  fields?: number // those drawn for a value so far, each with a key of its own
  // Of the desktop app's studio alone:
  mode?: 'design' | 'preview' | 'variants' | 'check' // `design` without
  isAll?: boolean // every screen at once
  mark?: number | null // the number of what the check found that is looked at
  piece?: number | null // the picked piece's `at`, on the screen on show
  isOne?: boolean // a change is for the picked part alone, not all like it
  open?: string | null // the setting whose choices are open
  isMore?: boolean // a long list is shown whole
  zoom?: number | null // else as it fits
  cell?: number // a column in pixels, once that was measured
  job?: number // of the preview, and the step of it
  step?: number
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
  // The part of the page a turned thing shows in, where what cuts it off is
  // not turned with it: done after `turn`.
  edge?: { x: number; y: number; w: number; h: number; corners: Corners }
  // Turned in a way that `turn` can't say, so it is drawn about right at best.
  isRough?: true
  // Each faded element it is in, outermost first, itself included: a number
  // that stands for the element, and its opacity. What shares one is painted
  // at full strength together and then faded as one, `clip` and `turn` done.
  // Paints that share one follow each other in the list.
  fade?: [group: number, opacity: number][]
  // Under a filter, a mask or a blend mode, which are not drawn: what colour
  // it comes to on the page is not known.
  isUnknown?: true
}
export type Gradient = {
  angle: number
  stops: string[] // bare colours
  at?: number[] // where each stop is, 0 to 1 along the line; else evenly
  radial?: { x: number; y: number; rx: number; ry: number } // no `angle`
}
export type Stroke = 'solid' | 'dashed' | 'dotted' | 'double'
/** Words in a drawing: where they are, `y` being the top. */
export type Label = {
  s: string
  x: number
  y: number
  w: number
  h: number
  size: number
  weight: number
  color: string
  isUnknown?: true // `color` is not what the words are painted with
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
      gradient?: Gradient
      border: [number, string][] // top, right, bottom, left; or none
      corners?: Corners // where they are not all `r`
      strokes?: [Stroke, Stroke, Stroke, Stroke] // the border's, else solid
      isImage?: true
      isLine?: true // drawn along words, and no ground for any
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
      // The words are filled with it and not with `color`, its middle; it is
      // laid out over that rectangle.
      gradient?: Gradient & { over: { x: number; y: number; w: number; h: number } }
      spacing?: number // letter spacing in px
      wordSpacing?: number
      variant?: string // of `font-variant`: small-caps, tabular-nums
      isItalic?: true
      // Of `text-decoration`, where plain: underline, line-through. One with a
      // place, a colour or a width of its own is a box beside the text.
      decoration?: string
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
      // Where it paints, letters aside, in square cells of `cell` px, row by
      // row with `across` to a row: `1` where it may. Only where text needs it.
      inked?: { cell: number; across: number; marks: string }
      labels?: Label[] // the words in it, which `inner` has too
    })
export type Capture = {
  w: number
  h: number
  // So much at the page's end stands at the window's foot wherever one looks.
  foot?: number
  bg: string
  paint: Paint[]
  // What a scroller keeps out of view, to be measured and not drawn: each is
  // a list as if scrolled there, with only those words and what is by them.
  views?: Paint[][]
  png?: string // base64
  // The parts of the state on show that can be picked, outermost first. One
  // the page does not show has no size and is `isHidden`.
  pieces?: Piece[]
  // The letters of its words as shapes, by `letterKey` of a text's font: a
  // machine without the font draws them all the same.
  letters?: Record<string, Letters>
  // What is out of place, measured: said to Claude and to the person.
  faults?: Fault[]
}
/** A part of a mockup as the page lays it out, and where its file has it. */
export type Piece = {
  // Where its start tag's `<` is in the file, counted as a JS string is.
  at: number
  tag: string // `button`
  kind: 'Button' | 'Link' | 'Field' | 'Heading' | 'Text' | 'Picture' | 'Group'
  name: string // plain, from its words or its label: `Start cooking`
  in: number // the piece it is in, by its place in the list, or -1
  x: number
  y: number
  w: number
  h: number
  isHidden?: true
  words?: string // all it holds, where that is words and no other element
  to?: string // the screen its link leads to
  // As the browser has it; a colour as in `Paint`, a see-through one left out.
  fill?: string
  ink?: string // of words of its own
  size?: number // of those words, px
  weight?: number
  leading?: number // the height of a line of them, px
  align?: 'left' | 'center' | 'right'
  padding?: [number, number, number, number]
  margin?: [number, number, number, number] // may be less than nothing
  gap?: number // of a flex or grid box with more than one child
  radius?: number // of the top left corner
  corners?: Corners // each of them, wherever there is a `radius`
}
/** A font's letters: each its advance and its outline, y down from the line. */
export type Letters = {
  em: number // units
  of: Record<string, [advance: number, path: string]> // `m`, `l`, `q`, `c`, `z`
}
export type Fault = {
  is: 'wide' | 'cut' | 'overlap' | 'uneven'
  at?: number // of the piece, as in `Piece`
  text: string // whole, for the person: `"Start cooking" is cut off.`
}
export type Side = 'top' | 'right' | 'bottom' | 'left'
export type Corner = 'topLeft' | 'topRight' | 'bottomRight' | 'bottomLeft'
/**
 * What a setting is given: a token by its name, a value as the person typed it
 * (`14`, `1.5rem`, `50%`, `#a00`), or `null` for as it was. A typed one is
 * read before it goes anywhere near a file.
 */
export type Setting = string | null
/** What a part of a mockup is given. */
export type PieceStyle = {
  fill?: Setting // `--color-accent`
  ink?: Setting
  size?: Setting // `--text-title`
  weight?: number | Setting // 100 to 900
  leading?: Setting // the line height
  align?: 'left' | 'center' | 'right' | null
  padding?: Setting | Partial<Record<Side, Setting>> // `--space-2`
  margin?: Setting | Partial<Record<Side, Setting>>
  gap?: Setting
  radius?: Setting | Partial<Record<Corner, Setting>>
  isHidden?: boolean
}
/**
 * A change the person makes on the canvas, without Claude. Those of one `run`,
 * as presses of a plus in a row, are one step of undo, and one that waits as
 * the next comes is left out.
 */
export type StudioEdit = { run?: string } & (
  | {
      do: 'style'
      folder: 'screens' | 'variants'
      name: string // of the file, without `.html`
      at: number // the piece's
      tag: string
      style: PieceStyle
      isAlike: boolean // and every part like it, on every screen
    }
  | {
      do: 'words'
      folder: 'screens' | 'variants'
      name: string
      at: number
      tag: string
      from: string
      to: string
      isAlike: boolean // wherever a part like it says the same
    }
  // As it was before the first change of theirs that is still known.
  | {
      do: 'back'
      folder: 'screens' | 'variants'
      name: string
      at: number
      tag: string
      isAlike: boolean
    }
  | { do: 'token'; name: string; from: string; to: string }
)
/** One step of undo: for each file, what stood where, and what stands there. */
export type Step = {
  told: string // `Start cooking: colour`
  run?: string // the changes in a row that it is made of
  files: {
    path: string
    splices: { at: number; was: string; is: string }[]
    none?: 'before' | 'after' // there is no such file then: it is made or removed
  }[]
}
/** The person's own changes, to go back and forth through. */
export type History = {
  past: Step[] // the last one last
  future: Step[] // the next one last
  // The design's print after the last of them: with another one the files were
  // changed by someone else since, and these steps no longer fit.
  print: string
}

declare module 'claude-code' {
  interface PluginState {
    factory: {
      line: Line | null // as this session last wrote it
      view: View
      // Set anew as a picture comes or fails, for the studio to be drawn again;
      // the pictures themselves are kept in the code's memory.
      pictures: string
      // What the person asked for in the studio, until Claude has it: by the
      // screen and the variant it was typed for. It goes with the line.
      words: Record<string, string> | null
      // The critique itself is in the store, with the line.
      judging: Judging | null
      // The values the person gave tokens in the studio, the last one last.
      edits: TokenEdit[]
      // The person's changes on the canvas; null once Claude has changed it.
      history: History | null
      // The last change on the canvas: `checking` until the design is checked.
      canvas: { is: 'checking' | 'checked' | 'failed'; text: string } | null
      // When a station last became ready, or when the turn it did so in ended.
      // `isByApprove` where the person's own approval of the brief did it.
      readied: { at: number; isTurnOver: boolean; isByApprove?: true }
      strays: Strays
      // Whether the station tool is in the list Claude reads, as with a line,
      // or behind the search for tools, as without one.
      tool: boolean
      // What the last check of a design's contrast could not look at, of the
      // version named; null where it saw all.
      // `ignored` is said of values of the person's that a browser drops.
      unchecked: { text?: string; ignored?: string; systemVersion: number } | null
      // When files were last accepted by a button, which Approve then replaces.
      accepted: number
      pressed: Pressed
      going: Going | null // of the line as it is
      // By no line: a prompt that waits comes whatever becomes of that.
      held: Held[]
      // The version of the design at work that a turn here last was at.
      hand: number | null
      // Claude's turns in the main conversation: those begun, and whether one
      // is running.
      turn: { count: number; isRunning: boolean }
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
      // The files the person approved, by path from `.factory/` with the
      // SHA-256 of each, as they were when every approval last held here.
      // `told` is the change of them that Claude has been told of.
      frozen: { files: Record<string, string>; told?: string } | null
      // What the contrast check found on each screen looked at, by the print of what
      // the screen is made of. Only screens whose every picture was read.
      looks: Record<string, { problems: string[]; unmeasured: string[] }>
      // What a browser last said of the values typed, by the questions as
      // JSON: a check that looks at no screen anew has no browser to ask again.
      taken: { asked: string; taken: (boolean | null)[] }
    }
  }
}
