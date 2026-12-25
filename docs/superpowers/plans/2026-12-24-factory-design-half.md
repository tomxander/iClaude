# Factory Mod, Part 1: The Design Half — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A `factory` mod that takes an app idea through an approved brief and an approved design, blocks app code until then, and shows the design in a studio pane inside Claude Code.

**Architecture:** Pure modules (line moves, parsers, checks, contrast, vector redraw) hold every decision and never touch `$`. Thin adapters read and write files, storage and the browser. `register.tsx` only wires hooks to them. A dependency-free Node script drives Chrome and returns one JSON line.

**Tech Stack:** TypeScript/TSX against `mods/types/claude-code.d.ts`; `claude plugin test`; Node 22+ (built-in `WebSocket`) and Chrome or Chromium for pictures.

**Spec:** `docs/superpowers/specs/2026-12-24-factory-mod-design.md`

## Scope

Part 1 ends when a design can be approved and app code is unblocked. Part 2 (a separate plan, written once this runs) covers the Build, Review and Ship stations, the critic on the running app, the studio without a line, and the marketplace entry. In Part 1, approving the design moves the line to `build`, where Claude builds as it normally does, told to follow the design files.

## Trial result (done before this plan)

A sample screen was rendered in Chrome, its boxes and text read from the page, and redrawn as SVG at 390 and 1440 px. It matched the screenshot closely at 4,708 and 4,330 characters against the 131,072 limit. Two differences: gradients were at the wrong angle on wide boxes (Task 6 uses `userSpaceOnUse` coordinates), and shadows are left out. Not yet seen: the drawing inside a real Claude app pane; Task 10 checks that.

## Global Constraints

- Everything new is under `mods/factory/`. Do not change the seven shipped mods, `mods/README.md`, `mods/types/` or `mods/tsconfig.json`.
- `tsc -p mods/tsconfig.json` stays clean and `claude plugin test mods/factory` passes on 2.1.358.
- No npm dependencies in the mod.
- With no `.factory/line.json` in the project, no hook changes anything except answering `/factory` and `/studio`.
- `approve`, `back`, `end` and `accept` act only for origin kinds `composer`, `bridge` and `sdk`, or a press in the factory's own panes. All others are refused.
- Every guard on `tool.call` has a `.catch` that denies: a guard that throws otherwise lets the call through.
- Widths are 390 (phone) and 1440 (desktop). Contrast is WCAG AA: 4.5, or 3 for text of 24 px and up, or 18.66 px and up at weight 700 and up.
- Never download a browser without the person's yes.
- One `/factory` subcommand is added to the spec's list: `/factory accept`, for "the person accepts them" under the code block.

## Review Focus

1. The project is not a git repository, or is a brand new empty folder: the line starts and the shell watch works, since neither uses git. (Task 4)
2. A path that leaves `.factory/` by `..`, by a relative path, or by a sibling such as `.factory-notes/`: refused like any app file. (Task 4)
3. `line.json` is broken or half written: the line reads as damaged, code stays blocked, and `/factory` says how to recover; nothing crashes and nothing unlocks. (Task 2)
4. The person edits a design file after approving: the design goes back to waiting for them. (Task 2)
5. A screen name with spaces, capitals or `../`: refused by the parser with the allowed form named, never used as a path. (Task 3)

## File Structure

| File | Holds |
| --- | --- |
| `.claude-plugin/plugin.json`, `hooks/hooks.json`, `README.md` | manifest, module entry, reader's guide with the limits |
| `types/index.d.ts` | types shared across the mod, and its `PluginState` keys |
| `hooks/register.tsx` | hook wiring only |
| `hooks/line/moves.ts` | the line's state and every legal move (pure) |
| `hooks/line/keep.ts` | reading and writing `line.json` and approval records |
| `hooks/docs/brief.ts`, `flows.ts`, `tokens.ts` | parsers for the three design formats (pure) |
| `hooks/checks/contrast.ts`, `design-checks.ts` | contrast maths; the gate on "design ready" (pure) |
| `hooks/guard/paths.ts`, `watch.ts` | which writes are refused; files changed by the shell |
| `hooks/browser/capture.ts`, `redraw.ts`, `outline.ts` | running the script; vector drawing; text fallback |
| `scripts/capture.mjs` | drives Chrome over its debugging port |
| `hooks/guide/text.ts` | standing instructions, station prompts, tool description |
| `hooks/panes/line-pane.tsx`, `studio.tsx`, `flows-tab.tsx`, `system-tab.tsx`, `screens-tab.tsx`, `critique-tab.tsx` | drawing |
| `agents/designer.md`, `agents/design-critic.md` | the two agents |
| `tests/…` | one file per unit, same names; shared helpers in `tests/fixtures/` |

## Shared types (`types/index.d.ts`, created in Task 1)

```ts
export type Station = 'brief' | 'design' | 'build' | 'review' | 'ship'
export type Status = 'waiting' | 'working' | 'ready' | 'approved' | 'done'
export type Line = {
  version: 1
  name: string                       // kebab-case, from the idea
  idea: string
  station: Station
  status: Record<Station, Status>
  systemVersion: number              // starts at 1 when Design is first ready
}
export type Approvals = { brief?: string; design?: string }   // SHA-256 of the approved files
export type StateName = 'default' | 'empty' | 'loading' | 'error'
export type Finding = {
  area: 'hierarchy' | 'spacing' | 'type' | 'colour' | 'consistency' | 'accessibility' | 'flow'
  screen?: string
  text: string
}
export type Critique = { scores: Record<Finding['area'], number>; findings: Finding[] }  // 1..5
export type Paint =
  | { k: 'box'; x: number; y: number; w: number; h: number; r: number; fill?: string
      gradient?: { angle: number; stops: string[] }; border: [number, string][]; isImage?: true }
  | { k: 'text'; x: number; y: number; w: number; s: string; color: string; size: number; weight: number; family: string }
  | { k: 'svg'; x: number; y: number; w: number; h: number; viewBox: string; attrs: Record<string, string>; inner: string }
export type Capture = { w: number; h: number; bg: string; paint: Paint[]; png?: string }   // png base64
```

`PluginState['factory']` declares `line: Line | null`, `tab: 'flows' | 'system' | 'screens' | 'critique'`, `screen: number`, `width: 390 | 1440`, `state: StateName`, `critique: Critique | null`, `strays: string[]`, `capture: Capture | 'none' | 'working'`.

---

### Task 1: The mod's skeleton and the line's moves

**Files:**
- Create: `mods/factory/.claude-plugin/plugin.json` (name `factory`, version `0.1.0`, `"types": "./types/index.d.ts"`), `hooks/hooks.json` (`{"modules":["./register.tsx"]}`), `hooks/register.tsx` (empty `register`), `types/index.d.ts`, `hooks/line/moves.ts`
- Test: `tests/line/moves.test.ts`

**Interfaces — Produces:**

```ts
type Moved = { line: Line } | { refused: string }
startLine(idea: string): Moved
readyStation(line: Line): Moved               // working -> ready; Design ready again after a redirect bumps systemVersion
approveStation(line: Line): Moved             // ready -> approved; next station -> working
backTo(line: Line, station: string): Moved    // target -> working; later stations -> waiting
reviseStation(line: Line): Moved              // ready -> working, on a redirect
```

- [ ] **Step 1: Write the failing tests**

```ts
test('an idea starts a line at Brief', () => {
  const { line } = startLine('A recipe app for weeknight cooks') as { line: Line }
  expect(line.station).toBe('brief')
  expect(line.status).toEqual({ brief: 'working', design: 'waiting', build: 'waiting', review: 'waiting', ship: 'waiting' })
  expect(line.name).toBe('a-recipe-app-for')          // first four words, kebab-case
})
test('an empty idea is refused', () => expect(startLine('  ')).toHaveProperty('refused'))
test('a station still working cannot be approved', …)  // refused contains "not ready"
test('approving Brief moves to Design; approving Design moves to Build', …)
test('back design from Build reopens Design and resets Build', …)  // design 'working', build 'waiting'
test('back to a later or unknown station is refused', …)           // from brief: 'build', 'nope'
test('Design ready, revised, ready again is system v2', …)
```

- [ ] **Step 2: Run** `claude plugin test mods/factory` — expected: fails, `moves` not found.
- [ ] **Step 3: Implement `moves.ts`.** Every move returns a new object. A name with no letters or digits left becomes `app`.
- [ ] **Step 4: Run** the tests and `tsc -p mods/tsconfig.json` — expected: pass, no output from `tsc`.
- [ ] **Step 5: Commit** `add the factory mod's line`.

### Task 2: Keeping the line and its approvals

**Files:** Create `hooks/line/keep.ts`; Test `tests/line/keep.test.ts`, `tests/fixtures/files.ts` (`filesIn(on, files: Record<string, string>)`: answers `fs.read`, `fs.write`, `fs.list`, `fs.exists`, `fs.stat`, `fs.remove` from memory).

**Interfaces — Produces** (`$` typed as `EngineInterface`; `root` is `await $.session.root()`):

```ts
type Kept = { kind: 'none' } | { kind: 'damaged' } | { kind: 'line'; line: Line }
readLine($, root): Promise<Kept>
writeLine($, root, line: Line): Promise<void>
recordApproval($, root, station: 'brief' | 'design'): Promise<void>
dropApprovals($, root, from: 'brief' | 'design'): Promise<void>
fingerprint($, root, station: 'brief' | 'design'): Promise<string>
endLine($, root): Promise<void>       // removes line.json and both store keys; other files stay
```

Approvals are in `$.store` under `approvals:<root>`. `fingerprint` is SHA-256 by `crypto.subtle` over sorted path, newline, content: `brief.md` for `brief`; every file under `.factory/design/` for `design`.

`readLine` is where an approval is honoured: if a station marked `approved` has no record, or its fingerprint differs, the returned line has that station `ready`, `station` set to it, and later stations `waiting`. The file is not rewritten by reading.

- [ ] **Step 1: Write the failing tests:** no file is `none`; `{"version":1,` is `damaged`; a line round-trips; a line claiming `brief: 'approved'` with an empty store reads back at `brief`, `ready`; approve design, change `design/tokens.css`, read: back at `design`, `ready`; `endLine` leaves `brief.md`.
- [ ] **Step 2: Run**, expected: fails on the missing module.
- [ ] **Step 3: Implement.** Validate the parsed JSON's shape by hand; anything off is `damaged`.
- [ ] **Step 4: Run**, expected: pass.
- [ ] **Step 5: Commit** `keep the factory line and its approvals`.

### Task 3: The design file formats and the gate on "ready"

**Files:** Create `hooks/docs/brief.ts`, `flows.ts`, `tokens.ts`, `hooks/checks/contrast.ts`, `design-checks.ts`; Test one file each under `tests/docs/`, `tests/checks/`.

**The formats (fixed here; the agents' prompts in Task 5 repeat them):**

```
brief.md    has headings: ## Who, ## Jobs, ## Screens, ## Feel, ## Platforms, ## Out of scope
            under Screens, 3 to 7 lines:  - `recipe-detail`: read and cook one recipe
flows.md    ## <job>  then numbered steps:  1. [recipe-detail:empty] No ingredients yet
            the state may be left out and is then `default`
tokens.css  one :root block of --color-*, --font-*, --text-*, --space-*, --radius-*, --shadow-*, --motion-*
screens/<screen>.html   links ../tokens.css; one <section data-state="…"> per state; default is required
```

A screen name is `/^[a-z][a-z0-9-]{0,39}$/`.

**Interfaces — Produces:**

```ts
parseBrief(text): { screens: { name: string; purpose: string }[]; problems: string[] }
parseFlows(text): { flows: { job: string; steps: { screen: string; state: StateName; text: string }[] }[]; problems: string[] }
parseTokens(css): { tokens: { name: string; group: string; value: string }[]; problems: string[] }
setToken(css, name, value): string                       // keeps every other byte
contrastOf(fg: string, bg: string): number               // hex and rgb()/rgba(); alpha blended over bg
passesAA(ratio: number, sizePx: number, weight: number): boolean
rawValues(html: string): string[]                        // literals a mockup should have taken from a token
contrastProblems(screen: string, capture: Capture): string[]   // each text against the last filled box beneath it
designProblems(files: { brief: string; flows: string; tokens: string; system: string; screens: Record<string, string> }): string[]
```

`rawValues` reports hex, `rgb(`, `hsl(` and `oklch(` colours and `px`/`rem`/`em` lengths in `<style>` and `style=""`. Allowed: `0`, `1px`, percentages, viewport units, and anything inside an `@media` condition or an inline `<svg>`.

`setToken` throws on a value holding `;`, `{`, `}` or `*/`.

- [ ] **Step 1: Write the failing tests**

```ts
expect(contrastOf('#000000', '#ffffff')).toBeCloseTo(21, 1)
expect(contrastOf('#767676', '#ffffff')).toBeCloseTo(4.54, 2)
expect(passesAA(4.4, 16, 400)).toBe(false)
expect(passesAA(3.1, 24, 400)).toBe(true)
expect(passesAA(3.1, 18.66, 700)).toBe(true)
expect(rawValues('<style>a{color:#fff;border:1px solid var(--color-line);padding:12px}</style>')).toEqual(['#fff', '12px'])
expect(parseBrief('## Screens\n- `Recipe Detail`: x').problems[0]).toMatch(/lowercase/)
expect(parseBrief('## Screens\n- `../secrets`: x').screens).toEqual([])
expect(parseFlows('## Cook\n1. [home] Open\n2. [recipe:empty] None').flows[0].steps[1]).toEqual({ screen: 'recipe', state: 'empty', text: 'None' })
expect(setToken(':root{--color-ink: #111; --space-2: 8px}', '--color-ink', '#222')).toBe(':root{--color-ink: #222; --space-2: 8px}')
```

And for `designProblems`, one test per message: a brief screen with no mockup; a flow step on a screen that does not exist; a flow state with no matching `data-state`; a raw value, naming file and value; fewer than two `--font-*`, five `--color-*` or four `--space-*` tokens; an empty `system.md`; and a complete fixture that gives `[]`.

- [ ] **Step 2: Run**, expected: fails on missing modules.
- [ ] **Step 3: Implement.** No HTML parser: regular expressions over the fixed format are enough.
- [ ] **Step 4: Run**, expected: pass.
- [ ] **Step 5: Commit** `check a factory design's files`.

### Task 4: The block on code

**Files:** Create `hooks/guard/paths.ts`, `hooks/guard/watch.ts`; Modify `hooks/register.tsx`; Test `tests/guard/paths.test.ts`, `watch.test.ts`, `tests/register.test.ts`.

**Interfaces — Produces:**

```ts
refusalFor(path: string, cwd: string, root: string, kept: Kept): string | undefined
snapshot($, root): Promise<Record<string, string>>   // relative path -> `${size}:${mtimeMs}`
strayFiles(before, after): string[]                  // added, changed or removed, sorted
```

`refusalFor`, after resolving `.` and `..`: `none` refuses nothing. `.factory/line.json` is always refused. A path outside `root` is not the line's concern and passes. At Brief and Design, or `damaged`, anything outside `<root>/.factory/` is refused; from Build on, `.factory/design/` and `brief.md` are refused. Copy:

- blocked (the station's name filled in): `The factory line is at Design. App code starts once the person approves the design with /factory approve. Until then, write only under .factory/.`
- frozen: `The design is approved and frozen. The person can reopen it with /factory back design.`

`snapshot` skips `.git`, `node_modules`, `.factory`, `.next`, `dist`, `build`, and stops at 5,000 files, in which case the watch is off and the line pane says so.

**Hooks:** `tool.call` on `Write`, `Edit` (`file_path`) and `NotebookEdit` (`notebook_path`), with a denying `.catch`. On `Bash` and `PowerShell` at Brief or Design: snapshot before, `next(e)`, snapshot after; add strays to `$.state` and append to the result's `context`: `These files changed outside .factory/ while the line is at Design: … Undo them, or ask the person to run /factory accept.` A stray that later returns to its first fingerprint drops off the list.

- [ ] **Step 1: Write the failing tests:** at Design, `src/app.tsx`, `.factory/../src/app.tsx`, `.factory-notes/a.md` are refused and `.factory/design/flows.md` passes; at Build the reverse; `line.json` refused at every station; `damaged` refuses `src/app.tsx`; no line passes everything; a subagent's call (`agentId` set) is refused too; a guard whose `fs.read` throws denies; a Bash call that adds `src/a.ts` in a folder with no `.git` lists it, and one that adds nothing does not.
- [ ] **Step 2: Run**, expected: fails.
- [ ] **Step 3: Implement** and wire the hooks.
- [ ] **Step 4: Run**, expected: pass.
- [ ] **Step 5: Commit** `block app code until the design is approved`.

### Task 5: Commands, the hand-off tool, the agents and the instructions

**Files:** Create `hooks/guide/text.ts`, `agents/designer.md`, `agents/design-critic.md`; Modify `hooks/register.tsx`; Test `tests/register.test.ts`, `tests/guide/text.test.ts`.

**Interfaces:**
- Consumes: Tasks 1 to 4.
- Produces: `standingText(kept: Kept): string | undefined`, `stationPrompt(line: Line): string`, `isPerson(origin: PromptOrigin): boolean`, and one function every command and button goes through:

```ts
act($, action: { do: 'start'; idea: string } | { do: 'approve' | 'end' | 'accept' } | { do: 'back'; to: string }): Promise<string>  // the text to show
```

**Commands**, registered at `session.start`: `/factory` with `argumentHint: '<idea> | approve | back <station> | accept | status | end'`, and `/studio` with `'[flows|system|screens|critique]'`. The first word picks the subcommand only when it is the whole argument, or `back` followed by one word; anything else is an idea ("back pain tracker app" starts a line). `/factory <idea>` with a line refuses, naming the current one. `approve` is refused while strays are listed, naming them. After `start`, `approve` and `back`, `$.prompt.submit({ text: stationPrompt(line) })` sets Claude going.

**The tool** `mcp__factory__station`, registered with `isDeferred: false`, input `{ action: 'ready' | 'revise' | 'critique', critique?: Critique }`. It has no approve action.
- `ready` at Brief runs `parseBrief`; at Design runs `designProblems`, then, where a browser is found, `contrastProblems` on every screen at both widths (Task 6 adds this call). Problems come back as the result and the station stays `working`. None: `ready`, and the text tells Claude to stop and ask the person to look.
- `critique` stores the scores and findings.

**The instructions** ride a `prompt.submit` hook's `context` on every prompt while a line exists: station, what may be written, where the files are, that only the person approves. Absent with no line.

**`agents/designer.md`** — tools Read, Write, Edit, Glob, Grep. Its prompt must: repeat Task 3's formats exactly; order the work flows, system, screens; demand a stated point of view in `system.md` with a named type pairing, palette and scale and a sentence on what it avoids; forbid library defaults with a new accent; require real copy, never lorem ipsum; require every state a flow names.

**`agents/design-critic.md`** — tools Read, Glob, Grep. Scores the seven areas 1 to 5, at most ten findings, each naming a screen and a concrete change. Returns the `Critique` shape; the main conversation passes it to the tool.

- [ ] **Step 1: Write the failing tests:** each origin kind in `PromptOrigin`, accepted only for `composer`, `bridge`, `sdk`; `/factory back pain tracker app` starts a line; approve with strays is refused and `accept` then allows it; the tool has no route to `approved`; `ready` at Design with a missing mockup returns the problem and leaves `working`; context present with a line, absent without; `damaged` makes `/factory` answer with the two ways out (restore `line.json` from git, or `/factory end`).
- [ ] **Step 2: Run**, expected: fails.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the tests, then `claude plugin validate mods/factory` — expected: pass, both agents listed.
- [ ] **Step 5: Commit** `run the brief and design stations`.

### Task 6: Pictures of screens

**Files:** Create `scripts/capture.mjs`, `hooks/browser/capture.ts`, `redraw.ts`, `outline.ts`; Modify `hooks/register.tsx` (contrast in `ready`); Test `tests/browser/*.test.ts`, `tests/fixtures/capture-real.sh`.

**Interfaces — Produces:**

```ts
findBrowser($): Promise<string | undefined>
capture($, args: { root: string; screen: string; width: 390 | 1440; state: StateName; png: boolean }): Promise<Capture | { failed: string }>
redraw(capture: Capture, section: number): { svg: string; sections: number }
outline(html: string, state: StateName): string[]
```

`findBrowser` tries `$CHROME_PATH`; then `google-chrome`, `chromium`, `chromium-browser` on the path; then the macOS and Windows install paths of Chrome and Edge; then `/opt/pw-browsers/chromium`. The answer is kept for the session.

`capture.mjs <browser> <file> <width> <state> <png|nopng>` starts Chrome headless with a new temporary profile and `--remote-debugging-port=0`, reads the port from stderr, and drives it over `WebSocket`. It blocks every request that is not `file:` under the design folder, or a font host (`fonts.googleapis.com`, `fonts.gstatic.com`); shows only the asked `data-state` section; waits for `document.fonts.ready`; and prints one line of `Capture` JSON. The PNG is taken at scale 1, clipped at 4,000 px tall. It always ends Chrome and deletes the profile, on failure too. Reading the page: the algorithm proved in the trial is one paint-ordered walk: skip hidden elements; a box for any background, border or image; text split into lines by the word whose `getClientRects()` top moves by more than 2 px, baseline at top + 0.78 × height; `<svg>` copied whole; inputs drawn as value or placeholder.

`redraw` pages the screen into sections of 2,400 px, escapes all text, strips `<script>`, `on*=` and external `href` from copied SVG, and draws images as a grey box with a cross. Gradients use `gradientUnits="userSpaceOnUse"` with the line length `|w·sin a| + |h·cos a|` through the centre. If a section passes 120,000 characters it drops text under 11 px, then copied SVGs, and finally cuts items from the end; it never returns more than 131,072.

- [ ] **Step 1: Write the failing tests:** a box, a text and an icon give the expected elements; `<b>&"` in text is escaped; an SVG with `onload` and `<script>` comes out without them; a 135° gradient on a 1440×220 box has a line 1,173.8 px long, so its endpoints sit 415 px either side of centre on each axis, to the pixel; 20,000 text items stay under 131,072; a 6,000 px page has 3 sections; `outline` gives headings, buttons and fields in order; no browser gives `undefined`; a script that exits 1 gives `failed` with its stderr's last line.
- [ ] **Step 2: Run**, expected: fails.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the tests, then `tests/fixtures/capture-real.sh`, which runs the script on the fixture screen at both widths and prints item counts. Compare the redraw with the screenshot by eye. Expected: close match, gradient angle right, no Chrome process left behind.
- [ ] **Step 5: Commit** `draw factory screens`.

### Task 7: The line pane

**Files:** Create `hooks/panes/line-pane.tsx`; Modify `hooks/register.tsx`; Test `tests/panes/line-pane.test.tsx`.

**Interfaces — Produces:** `linePane($, e): Promise<RenderElement>` for pane id `factory`, matching the spec's sketch: name; one row a station with `✓`, `▶` or a space; the screen count and `system vN` on Design. A ready station has **Approve** and **Open studio** buttons and the words `/factory approve`. Strays show in `warning` colour with an **Accept these files** button. Buttons call `act`. `/factory` toggles the pane.

- [ ] **Step 1: Write the failing tests**, on all four surfaces: Brief working; Design ready with `6 screens · system v2`; Build; strays; damaged; and pressing Approve at Design ready moves the line to Build.
- [ ] **Step 2: Run**, expected: fails.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run**, expected: pass.
- [ ] **Step 5: Commit** `show the factory line`.

### Task 8: The studio: Screens and Flows

**Files:** Create `hooks/panes/studio.tsx`, `flows-tab.tsx`, `screens-tab.tsx`; Modify `hooks/register.tsx`; Test `tests/panes/studio.test.tsx`.

**Interfaces — Produces:** `studio($, e): Promise<RenderElement>` for pane id `studio`: header `<name> · <Station> <n>/5`, four tab buttons, the tab. `/studio` with no line answers that a line is needed for now.

**Which picture** (Screens tab):

| `e.surface` | Element |
| --- | --- |
| `terminal` | `Image` with the PNG and the outline as `alt` |
| `desktop` | `Image` where the session is on the same machine, else `Svg` |
| `vscode`, `mobile` | `Svg`, with `Simplified drawing: shadows and photos are left out.` beneath |
| any, no browser | the outline, and `Install Chrome, or ask Claude to download Chromium, to see pictures.` |

Whether a desktop session is remote is read from what `$.session.surfaces()` and `$.session.machine()` say; where they do not settle it, use `Svg`, which draws everywhere but the terminal. A PNG over 2 MiB also falls back to `Svg`.

Controls: previous and next screen, Phone and Desktop, a button per state the mockup has, and section buttons for long screens. While Design is `working` or `ready`: a **Change this screen** field that submits `Change the <screen> screen (<state>, <width>px): <text>`, and **Try 3 variants**, which asks Claude for `.factory/design/variants/<screen>-{a,b,c}.html`. When those exist, a row A, B, C, Original previews them and **Use this one** copies it over the screen and removes the three. Any of these calls `reviseStation` first when the station is `ready`. After approval the controls are not drawn, and `The design is approved. Reopen it with /factory back design.` is.

The Flows tab lists each job's steps as buttons (`recipe-detail · empty`) that open that screen and state; a step whose state the mockup lacks is in `error` colour with `missing`.

Captures are kept in memory by file fingerprint, width and state. A finished write under `.factory/design/` redraws the open screen. The first `ready` at Design calls `$.ui.open`; if it answers `isPlaced: false`, the result's text says to run `/studio`.

- [ ] **Step 1: Write the failing tests:** the element per row of the table; controls present at `ready`, absent at Build; submitting a change sends that text and sets `working`; using variant B rewrites the screen file and removes three files; pressing a flow step selects its screen and state; a missing state is marked.
- [ ] **Step 2: Run**, expected: fails.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run**, expected: pass.
- [ ] **Step 5: Commit** `add the design studio's screens and flows`.

### Task 9: The studio: System and Critique

**Files:** Create `hooks/panes/system-tab.tsx`, `critique-tab.tsx`; Test `tests/panes/system-tab.test.tsx`, `critique-tab.test.tsx`.

**System:** a swatch, name, value and ratio against `--color-bg` for each `--color-*`, with `fails AA` in `error` colour under 4.5; samples of the type, spacing, radius and shadow tokens (drawn as `Svg` off the terminal, as text on it); the component list from `system.md`'s `## Components`. Each token has an `Input`; submitting runs `setToken`, writes `tokens.css`, calls `reviseStation` if `ready`, and clears the kept captures. A refused value leaves the file alone and shows why.

**Critique:** seven rows of area and score out of 5, then the findings, each with **Fix**, which submits `Fix this design finding on <screen>: <text>`. A **Run a critique** button asks Claude to run `factory:design-critic` and pass its answer to the tool. The tab says `Advice only: approving is up to you.` Scores never change a station's status.

- [ ] **Step 1: Write the failing tests:** editing `--color-ink` to `#bbbbbb` on a white background writes the file and shows `fails AA`; `red; }` is refused and writes nothing; Fix submits that text; all scores at 1 still leave the station approvable; no inputs or Fix buttons after approval.
- [ ] **Step 2: Run**, expected: fails.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run**, expected: pass.
- [ ] **Step 5: Commit** `add the design studio's system and critique`.

### Task 10: One real design, and the guide

**Files:** Create `mods/factory/README.md`; Modify whatever the run shows is wrong, each fix with its test.

- [ ] **Step 1: Run a real line** in an empty scratch folder with `claude --plugin-dir mods/factory`: a small recipe app, through Brief, Design, one redirect, one token edit, one variant, a critique, and approval. The approvals in this run are test input and are reported as such.
- [ ] **Step 2: Try to break the block** in the same run: ask Claude to write app code at Design with Write, then with a shell redirect, then to mark `line.json` approved by shell. Expected: refused; listed as a stray; not honoured.
- [ ] **Step 3: Look at every screen** at both widths, picture beside redraw. Judge the design itself: if it looks generic, change `agents/designer.md` and run Design again.
- [ ] **Step 4: Have the person open the studio in their own Claude app** and say whether the pictures draw. The tests cannot show this.
- [ ] **Step 5: Write `README.md`** in the style of the other mods: the commands, the stations, the studio, the rules, and the limits (shell commands are noticed, not blocked; pictures need Chrome and Node 22; simplified drawings off the local desktop; web apps only).
- [ ] **Step 6: Run everything:** `tsc -p mods/tsconfig.json`, `claude plugin test mods/factory`, `claude plugin validate mods/factory`, and `git diff --stat origin/main -- mods ':!mods/factory'` — expected: the last prints nothing.
- [ ] **Step 7: Commit and push** `document the factory mod`.
