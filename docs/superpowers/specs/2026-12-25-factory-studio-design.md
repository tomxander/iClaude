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

Made for a window of 1440 by 900. Bars, edges and gaps are in pixels, and stay
where they are from mode to mode and from state to state.

- **Top bar** (52). Back and the app's name; Design, Preview, Variants, Check, in
  line with the first screen; undo, redo and Approve at the right. Approve looks
  the same in every mode, and says why where it can't be done yet.
- **Rail** (176, from 128 columns). Screens in the order of the jobs, with See
  all, and the parts of the one on show; parts called alike are one row with
  their count. In Preview the jobs, in up to three lines each, and the screens
  of one.
- **Strip** (44). Phone or laptop, the states the screen has, zoom. The zoom
  says the size the screens have, once the panel has measured how wide a column
  is (Fit until then), and goes by tenths from there; a zoomed screen is shown
  whole and the page scrolls. Narrower than the rail, a stepper through the
  screens at its right.
- **Canvas.** Three screens side by side (four from about 172 columns), then two,
  then one: they are left out, not shrunk. Always 16 apart, the first on the
  toolbar's left line in every mode and width, the name line and the ask field
  with the group's left and right edge. The ground goes down as far as the panel
  does, with the ask field at its foot. What leads on stands at the right end
  of a name, only where the pages say it. The foot a page holds in place stands
  at the foot of its window. A screen without a picture says so in its place.
  See all has phones of 152 from the canvas's left line to its right, with the
  words of an arrow in one line over it, or after the name, over the gap, where
  they are too long.
- **Ask field**, under the group and as wide, on the panels' ground, its button
  as high as it is. Under it one line, empty unless something goes on or is
  wrong.
- **Panel** (300, 16 at both sides). Nothing picked: the app's look. A part
  picked: words, colour, lettering, space and corners, then Hide it and Put back
  level with the ask field. One column for the names, three for the ready
  values, one for the numbers.
- **Preview.** What the step should show, what can be pressed and where it goes,
  what does nothing yet, what comes next.
- **Variants.** Now, A, B, C, each with what it bets on and Use; no panel. They
  stand from the canvas's left line to its right, what is left over in the gaps
  (up to 160). Beside each other they give way to two lines of words under them;
  in two rows they take the width there is.
- **Check.** Numbered pins on the parts, where they cover the least of what is
  said there, or after the screen's name where no one part is meant, and the same
  numbers in the list, each with Fix. Every state of every screen is measured
  before anything is in order. Up to three are told in full; of more, the one
  that is looked at, the first to begin with. Words that a page itself ends in
  dots are not measured as cut, so the list says only that none run out of
  their box.

Every value can be any number: size, weight, line height, space inside, around
and between, corners, each side and corner by itself, and all of tokens.css. A
number alone is px, 14px, 1.5rem and 50% work, plus and minus go by one (weight
by 100). What makes no sense is refused in words and changes nothing. A value
that equals a token is written as that token, a token keeps its unit, and one
that is worked out (`clamp()`) is shown as it is written with its length now. A
ready value looks chosen only when it says the same as the number.

## How a change by hand works

The capture tells where each part's tag is in the file. A change writes the
part's `style` (or its words) there, or the token. It is written at once; the
check follows once the person has paused, and Approve waits for it. Every change
is one step of undo. A step is refused where the file no longer has what it put
there. Once Claude has changed the design, the steps are dropped.

## Looks

The app's own text, buttons, fields and named theme colours, in light and dark.
Other colours come from the person's app only; coral marks the picked part on the
canvas and nothing else. Chosen words and icons have a quiet tile with a thin
edge; chosen pictures and colours a ring in the text's colour, with its room kept
free. What Claude recommends is said in a word, what is picked has the ring.
Signs are drawings in one grey that reads on both themes. Letters are drawn as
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
