# Factory mod: design

Date: 2026-12-24. Status: approved 2026-12-24.

Lines marked **(decided)** are the owner's own words or choices. Lines marked
**(call)** were filled in by the designer and are open to correction.

## Intent and why

The owner wants their Claude Code to work "like a software factory for
creating apps", with "very big importance on design and UI and UX", meaning
the factory both designs the app (flows, look, screens) and builds it
**(decided)**.

Read as: hand Claude an app idea, and it goes down a fixed production line
that ends in a working app, where design is a station that cannot be skipped
rather than polish added at the end.

The app's own source is not public; this repository is a fork of
`anthropics/claude-code` holding seven shipped mods and the kit for writing
more. So the factory is a new mod, not a rebuilt app **(decided, after being
told there is no app source to fork)**.

The owner also wants "all the tools that helps me make my design, UI and UX
better", and wants them "within Claude code's UI itself" **(decided)**. So the
design tools are panes and commands beside the chat, not a web app, a browser
tab or a separate program.

## Goals

- The person can see, judge and change the design without leaving Claude
  Code: flows, design system, screens and critique each have a view there.
- One command starts a line for an app idea and carries it through five
  stations: Brief, Design, Build, Review, Ship.
- Design is produced and approved by the person before any app code exists.
- The build is held to the approved design, and a critic that looks at the
  running app sends design failures back.
- The person can always see where the line is.

## Non-goals (first version)

- Native mobile or desktop apps. Web apps only **(call)**: they can be opened
  and screenshotted automatically, which the Review station depends on.
- Deploying the app. Ship ends at a verified production build and a commit
  **(call)**.
- More than one line per project, or lines running in parallel **(call)**.
- A free-form drawing canvas (dragging shapes about). Changes are made by
  controls, by words, or by editing files **(call)**.
- Figma or other design-tool round trips **(call)**.
- Any change to the seven shipped mods, `mods/README.md`, `mods/types/` or
  `mods/tsconfig.json`.

## Anti-goals

- Needing a browser tab, or any window but Claude Code, to use the factory.
- Claude approving its own design. Approval comes only from the person.
- A line that can be talked past: if the block on code can be skipped by
  asking nicely, it is a checklist, which the owner turned down (option 3).
- Generic-looking output. A design system that is only library defaults with
  a new accent colour fails the Design station's own checks.
- Getting in the way outside a line. With no line in the project, the mod
  changes nothing about how Claude behaves.

## Constraints

- Follows the mod conventions in `mods/README.md`: a complete plugin with
  `.claude-plugin/plugin.json`, `hooks/hooks.json` naming one module with a
  `register(on, options)` entry, TypeScript typed against
  `mods/types/claude-code.d.ts`, tests under `tests/` named for what they
  cover, run by `claude plugin test`.
- Lives at `mods/factory/` **(call)**, so the existing typecheck
  (`mods/tsconfig.json`) and the `mod-tests.yml` workflow cover it with no
  edits. Upstream's automated "Update mods/" commits touch only their own
  folders, so a merge from upstream should not collide.
- `claude` 2.1.358 in the build environment has `claude plugin test`; tests
  must pass there and `tsc -p mods/tsconfig.json` must stay clean.
- Loads in the `user` tier, beneath `sec-default` and `hipaa-default`; it
  must work with whatever those allow and never try to get around them.
- No workflow that calls Claude is added, so the repository's Actions
  hardening rules are not in play.

## Approaches

1. **Full line (picked by the owner).** One mod runs all five stations, blocks
   app code until the design is approved, has a screenshot critic that sends
   failures back to Build, and shows a pane. Most work; the block can feel
   strict on small apps. Picked because it is the only one where design
   cannot be skipped.
2. **Design studio first.** Only the design half (flows, system, mockups,
   critic); building stays ordinary Claude. Sooner, but nothing ties the
   build to the design.
3. **Commands only.** Commands and agents, no enforcement. Quickest, but
   Claude can skip or drift: a checklist, not a factory.

Build order within approach 1 **(call)**: first a throwaway trial of the
vector redraw, the least proven part; then line state and commands, then
Brief and Design with the block, then the line pane and the studio, then Build, then Review,
then Ship. The design half is usable before the rest exists.

## What the person sees

### Commands

| Command | What it does |
| --- | --- |
| `/factory <idea>` | Starts a line in the current project from a one-line or longer idea. Refused, with a reason, if a line already exists. |
| `/studio [flows\|system\|screens\|critique]` | Opens the design studio on that tab. Works with or without a line. |
| `/factory` | With a line: shows or hides the pane. Without one: says how to start. |
| `/factory approve` | Approves the station that is waiting on the person (Brief or Design) and moves on. |
| `/factory back <station>` | Sends the line back to an earlier station, keeping its files. Going back to Brief or Design puts the block on code back. |
| `/factory status` | One-paragraph status in the transcript, for surfaces with no pane. |
| `/factory end` | Ends the line and lifts every rule. Files stay. |

`approve`, `back` and `end` act only when they come from the person: typed in
the terminal, sent from the Claude app (web, phone, desktop, VS Code), or
pressed as a button in the factory's own panes. Every other origin (a plugin,
another session, a schedule, a relayed channel, an unclassified one) is
refused **(call)**. Outside the terminal the engine reports the app the message
came through, not proof of who typed it; that is accepted, since otherwise a
line could not be approved from the app at all.

### The pane

Beside the transcript, updated as the line moves:

```
FACTORY  recipe-app
✓ Brief     approved
✓ Design    approved · 6 screens · system v2
▶ Build     4/6 screens
  Review    waiting
  Ship
```

A station waiting on the person says what to do (`Design  ready · /factory
approve`). A failed review shows the round and the count of findings
(`Review  round 2 · 3 findings → Build`).

### The design studio

A second pane, `/studio`, holding the design tools **(call on the exact set;
the owner asked for the tools to live in Claude Code)**. When the Design
station has something to look at the mod asks for it to open; where Claude Code
holds that back (a narrow terminal, or a pane the person closed by hand) a
line in the transcript says to run `/studio`.

Claude Code shows one pane at a time, the others as tabs behind it. So the
studio's header repeats the line's station, and the line pane links to the
studio. Four tabs:

```
STUDIO  recipe-app · Design 2/5      Flows | System | [Screens] | Critique
 < 2/6  Recipe detail >      [Phone] Desktop    state: [Default] Empty Error
 +---------------------------+
 |      (the screen)         |
 +---------------------------+
 Change this screen: ______________________________   [Try 3 variants]
```

- **Flows.** Each job as a chain of screens and states; a missing state is
  marked. Selecting a step opens that screen.
- **System.** Colour swatches with their contrast ratios, the type scale,
  spacing, radius and shadow, and the components with their states. Token
  values are editable in place; a change that breaks AA contrast says so at
  once, and the screens redraw from the new tokens.
- **Screens.** Every mockup, one at a time, by phone or desktop width and by
  state. A text field asks for a change to the screen shown. "Try 3 variants"
  asks the designer agent for three different directions for that screen, to
  look through and pick one; the rest are discarded.
- **Critique.** A scored review on hierarchy, spacing, type, colour,
  consistency, accessibility and flow, each finding tied to a screen with a
  "Fix" button that sends it to Claude. During Design it reviews the mockups;
  during Review it shows the critic's findings on the running app. On mockups
  the scores inform the person and never block; approval is theirs. Findings
  on the running app do block, as under Review **(call)**.

Everything the controls do can also be asked for in chat, because some mobile
apps don't draw text fields and the mod can't tell when.

Without a line, the studio works on an existing web project: it reads the
project's CSS variables and Tailwind theme into the System tab, asks for the
running app's address and pages, and critiques those screens. Other ways of
keeping styles (SCSS variables, CSS-in-JS themes) are not read in the first
version, and the tab says so **(call)**. It enforces nothing there, and it offers changes as
ordinary edits Claude makes.

After the design is approved, the studio's editing controls are off until
`/factory back design`.

**How a screen is drawn.** The mockup's HTML is the one source. A headless
browser renders it, and the pane shows one of two pictures made from that
render:

| Where | What the pane shows |
| --- | --- |
| Desktop app, session on the same machine | the real screenshot |
| Terminals that draw pictures (kitty, Ghostty; WezTerm and iTerm2 3.5+ in fullscreen; not WezTerm on Windows, WSL or SSH) | the real screenshot |
| Desktop app on a cloud session, mobile apps, VS Code | a vector redraw: boxes, colours and text at their rendered positions |
| Other terminals | a text outline of the screen and the file's path |

Claude Code draws screenshots only in the first two; it shows alternative text
elsewhere. The vector redraw is simplified (no photos, web fonts may fall back)
and says so beneath it. Live HTML cannot be embedded in a pane, so screens are
pictures, not clickable prototypes. Pictures are scaled, and long screens split
into sections, to stay within Claude Code's limits (2 MiB of screenshots per
pane, 131,072 characters per vector drawing).

**The browser.** The mod uses a Chrome or Chromium already on the machine. If
there is none it asks before downloading one, and never does so unasked
**(call)**. Without one, the Screens tab shows a text outline read from the
mockup's HTML, Brief, Design and Build still work, and Review stops with a
message, since it can't judge what it can't see.

### The stations

**1. Brief.** Claude turns the idea into `brief.md`: who the app is for, the
jobs they come to do, the three to seven key screens, what the app should
feel like (with named references if the person gave any), platform targets
(phone, desktop or both), and what is out of scope. Claude may ask the person
questions. Ends on `/factory approve`.

**2. Design.** A designer agent produces, in this order:

- `design/flows.md`: each job from the brief as a step-by-step flow, naming
  the screens and the empty, loading and error states along the way.
- `design/system.md` and `design/tokens.css`: colour, type scale, spacing,
  radius, shadow and motion as named tokens (CSS variables), plus the
  component list (button, field, card and so on) with their states. The
  written part says what the look is going for and why.
- `design/screens/<screen>.html`: a static mockup of every key screen, built
  only from `tokens.css`, laid out for phone and desktop width.

Before the station reports ready, a self-check runs: every flow step lands on
a screen that exists, every mockup uses only tokens, text contrast meets
WCAG AA, and the system is not library defaults (it names its own type
pairing, palette and spacing scale). The person looks at the design in
the studio and either redirects there or in chat, or runs `/factory approve`. Each redirect bumps the
system version shown in the pane.

**3. Build.** A builder agent builds the app screen by screen from the
approved design. `tokens.css` is copied in as the single source of style
values. Default stack **(call)**: Next.js, TypeScript and Tailwind wired to
the tokens; the brief can name another web stack and the builder follows it.
The pane counts screens done.

**4. Review.** A critic agent starts the app, opens every key screen in a
headless browser at 390 and 1440 pixels wide, and screenshots it beside a
screenshot of that screen's mockup. It then checks:

- match to the mockup: layout, hierarchy, spacing, type, colour;
- tokens only: no raw colour or size values in the app's styles;
- accessibility: an automated audit (axe), keyboard reach and visible focus;
- states: the empty, loading and error states from the flows exist;
- flows: each flow in `flows.md` can be walked end to end.

Findings go to `review/round-N.md` with the screenshots. Any finding sends
the line back to Build with that list as the work order. After three failed
rounds the line stops and asks the person **(call)**, rather than looping.

**5. Ship.** The production build and the app's tests pass, a README says how
to run it, and the work is committed. The pane shows the line complete.

## Rules the mod enforces

- **Code block.** While the line is at Brief or Design, a call by Claude or
  any subagent to a file-writing tool (Write, Edit, NotebookEdit) on a path
  outside `.factory/` is refused with a message naming the station and how to
  move on. Read-only work is never blocked. Shell commands
  cannot be judged reliably by reading them, so they run, and the mod looks at
  the result instead **(call)**: after each one, and at the end of each turn,
  it compares the project's files with how they were when the station began.
  App files that appeared or changed outside `.factory/` are listed to Claude
  to undo, shown in the pane, and `/factory approve` is refused until they are
  gone or the person accepts them. Files written by other connected tools are
  caught the same way. Above 5,000 files the comparison is off, and approving
  says so.
- **The block follows Claude.** It holds in the project's git worktrees, in a
  subagent's own copy, and after Claude moves itself into one. A session the
  person starts in a different folder from the one holding the line is not
  covered.
- **Design files are frozen after approval.** From Build onward, writes under
  `.factory/design/` are refused; changing the design means
  `/factory back design`.
- **Standing instructions.** While a line exists, Claude's context carries a
  short section saying which station the line is at, what that station
  allows, and where the brief and design files are.
- **Approval is the person's.** As under Commands. An approval is recorded in
  the mod's own storage, outside the project, with a fingerprint of the files
  approved. If the line claims an approval the record doesn't hold, or the
  approved files have changed since, the station goes back to waiting for the
  person. A new machine or a fresh cloud session has no record, so it asks for
  one re-approval.
- **Checks.** What can be measured is checked by the mod's code and gates the
  hand-off: flow steps land on existing screens, mockups and app styles use
  only tokens, text contrast, required files present, every key screen
  captured at both widths. What needs taste (match to the mockup, "not library
  defaults", hierarchy) is judged by the critic agent **(call)**.
- **No line, no rules.** In a project with no line, none of the above runs. A
  line ends only with `/factory end`: deleting `.factory/` does not end it.

## Where things are kept

In the app's own project folder **(call)**, so a line survives a closed
session and can be committed with the app:

```
.factory/
  line.json          station, per-station status, system version, review round
  brief.md
  design/flows.md
  design/system.md
  design/tokens.css
  design/screens/*.html
  review/round-N.md and screenshots
```

The mod's own storage holds where the line is. `line.json` is a readable copy,
rewritten at each move, so deleting or editing it, or switching branches,
changes nothing. It is read only where the storage has no line yet, such as a
fresh clone: the mod takes it over once, and from then on its own record
counts. A teammate's later progress is not picked up until `/factory end`. A
write to `line.json` by Claude's editing tools is refused.

## Installing

Run from source with `claude --plugin-dir mods/factory`. An entry is also
added to `.claude-plugin/marketplace.json` pointing at `./mods/factory`
**(call)**, so it can be installed into the owner's everyday Claude Code from
this fork.

Checked on 2.1.358: a mod given with `--plugin-dir` loads in a live session
with no setting of the person's. It does depend on a switch Anthropic controls
remotely for mods that don't ship with Claude Code; it was on when checked.
Two consequences, both to be stated in the README:

- If that switch is turned off, or an organization turns hooks off, the
  factory does not run at all, its block on code included.
- A session can start before the switch has been read. The mod then loads at
  the start of a turn, so the block may be missing for the first moments.

## Testing

Per `mods/README.md`: one test file per unit under `hooks/`, using the kit's
`mock` for store and clock, and the test's own `fs` hooks for files. At least:

- the line's moves: start, approve, back, end, and each refused move;
- the code block: refused at Brief and Design, allowed inside `.factory/`,
  allowed from Build, design files frozen after approval, `line.json` never
  writable by tools;
- approval taken from the terminal and the app, refused from every other
  origin; a forged `line.json` approval not honoured, and a deleted one unlocks
  nothing;
- app files written through the shell noticed, and approval held;
- the pane's drawing for each station state;
- each studio tab's drawing on terminal, desktop, mobile and VS Code, with
  and without a line, and its controls off after approval;
- contrast maths, token edits reaching `tokens.css`, and the vector redraw;
- the standing instructions present with a line and absent without one;
- nothing registered or refused in a project with no line.

The agents' output quality (is the design good?) is not unit-testable; it is
checked by running one real line end to end on a small app before the work is
called done, and showing the owner the result.

## Left to the builder

- Which hook events carry each rule, and how agents are declared (plugin
  agent files or registered from the hooks module).
- The exact shape of `line.json` and the internal module layout.
- The wording of refusals, standing instructions and agent prompts.
- How mockup and app screenshots are compared (side-by-side judgement by the
  critic is enough; pixel diffing is optional).
