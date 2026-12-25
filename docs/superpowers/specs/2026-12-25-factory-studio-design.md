# The factory's design studio

Date: 2026-12-25. Replaces `2026-12-25-factory-studio-board-design.md` where they
differ. The rules on approval in `2026-12-24-factory-mod-design.md` and the
rulings R1 to R75 stand.

**(owner)** marks the owner's words. **(learned)** marks what comes from how the
owner corrects designs and builds apps. **(call)** marks the designer's own call.

## Why

A board of cards was tried and refused: "i dont feel like this looks like a
design studio at all" **(owner)**. A clickable canvas with a settings panel,
layers, undo, preview and variations was "the right direction but the UI needs to
be better. Alignment, positioning, placements, spacing, etc" **(owner)**. This is
that studio, on the person's real screens.

## What was learned, and what follows

| How the owner works | What the studio does |
| --- | --- |
| Alignment and spacing are noticed first, and having to say so again is the worst of it | One grid, measured by a test. The person's own screens are measured too, before they are shown as ready |
| One flaw pointed out stands for all like it | A change goes to every part like it, on every screen, unless they say "Only this" |
| Points at a thing and says a few words | Click a part, type; screen, part, state and size go along by themselves |
| Chooses fast between drawn options, with a recommendation, and mixes them | Variants side by side with the present one, each with a line on what it bets on, one recommended; the ask field mixes them |
| Tries the thing before approving | Preview walks each job by clicking |
| Has it all gone through for faults, then all of them fixed | Check lists what is wrong, with Fix and Fix all |
| Wants back what was better before | Undo and redo for every change made by hand, "As it was" on every setting |
| Corrects by taking away | Hide is one press, for one part or all like it |
| Starts from references, each for a quality | The brief asks for them; `system.md` says what was taken from each |
| Few words, few boxes, calm | One look for what is chosen, one filled area, one outlined field |

## The studio in the desktop app

- **Top bar.** Design, Preview, Variants, Check. At the right zoom, undo, redo,
  Approve design. Always there, at the same place in every mode.
- **Rail** (110 columns and more). Screens, as small pictures with names; Layers,
  the parts of the screen, indented as they are nested. Narrower, the screens are
  a strip over the canvas.
- **Canvas.** The picked screen large, the ones beside it smaller. A press picks
  a part; the innermost first.
- **Ask field**, under the canvas, naming what is picked. Under it one line that
  says what goes on: Claude at work, checking, what the last press came to.
- **Panel** (28 columns). Nothing picked: the screen (phone or laptop, which
  state) and the app's colours, text sizes, spaces and corners. A part picked: its
  words, fill, text colour, size, weight, align, space inside, gap, corners,
  shown; and whether a change is for all like it or only this. Only what the part
  has is there.
- **Preview.** One screen of a job at its state. A link leads where it leads;
  the panel has the job's steps, and Next.
- **Variants.** The present one and A, B, C side by side, one picked, Use.
- **Check.** What was measured, what the critic found, by screen, with Fix.

Values are offered from the design's own tokens, never free numbers **(call)**:
so the screens stay one system, and the check that refuses raw values holds.

## How a change by hand works

The capture tells where each part's tag is in the file. A change writes the
part's `style` (or its words) there, or the token. It is written at once; the
check follows once the person has paused, and Approve waits for it. Every change
is one step of undo. A step is refused where the file no longer has what it put
there. Once Claude has changed the design, the steps are dropped.

## Looks

The app's own text, buttons, fields and named theme colours, in light and dark.
Other colours come from the person's app only; coral marks the picked part on the
canvas. No text sizes mixed on a line. One look for chosen: a quiet fill, no
edge. Names over screens, left-aligned. Every line of the panel ends at the same
right edge. Nothing moves between states that need not. Letters are drawn as
shapes, so the person's fonts look right on a machine that has not got them.

## Unchanged

Only the person approves. The studio never opens by itself. The terminal, VS Code
and phones keep the present studio.

## Not now

Moving parts by dragging, motion on the canvas, colour styles for the whole app,
a tray of reference pictures, sharing. Each was asked for in some app or other
and none is needed to go from a design to an approval.

## Done when

- On real screens, the owner can pick a part, change it everywhere, undo it, ask
  Claude for the rest, walk a job, choose a variant, fix what the check found and
  approve, without a command.
- The layout test passes at 50 to 200 columns in every mode.
- Every present test on approval passes.
