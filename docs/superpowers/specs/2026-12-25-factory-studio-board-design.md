# Factory studio as a board: design

Date: 2026-12-25. Status: approved 2026-12-25.

**(decided)** marks the owner's own words or choices. **(call)** marks what the
designer filled in, open to correction. Builds on
`2026-12-24-factory-mod-design.md`, whose rules on approval stand unchanged.

## Intent

The owner wants the studio "more akin to the Claude app UI" and "the best of
what everyone provides", combined into something coherent that fits the
factory. They like how Stitch works and do not want a copy of it **(decided)**.

The idea that holds it together **(call)**: the design is shown as the jobs it
does. Each job of the brief is a row, and its screens stand in the order a
person goes through them. One thing is picked at a time, the whole app or a
screen or a variant, and everything else on the page speaks about that.

## What the person sees

- **Top bar.** App name, status in a few words, Phone or Laptop, Approve design.
- **Board.** One row for each job in `flows.md`. A step that names a state shows
  that state. A screen in two jobs stands in both rows and is picked in both.
  A row with many steps scrolls sideways. A screen no job uses goes in a last
  row, "Not in any job yet". A step whose screen is missing is an empty card
  that says so. While the design is being made, cards fill in as screens arrive.
- **Side panel.** Whole app: style, critique, notes. A screen: a larger picture,
  Open large, Try variants, the critique of that screen with Fix. A variant: Use
  this one, Keep the original, and what the next three may change.
- **Ask box.** Under the board, with a label that names what is picked. A note is
  added to a list; the list goes to Claude as one request.
- **Variants.** A row of their own on the board. The person says how far they may
  go (a little, further, start afresh) and what may change (colours, layout,
  text size and font, wording).
- **Style.** Plain names first, values second. The board stays in view, and its
  pictures are drawn again after a change, which takes seconds. Every change can
  be put back.

The four tabs go. Screens and Flows become the board; System and Critique
become the panel.

## What stays as it is

- Only the person approves, in the studio or with `/factory approve`. Approving
  with variants undecided approves the original screens and says so.
- While a change is asked for or being made, Approve waits.
- The studio never opens by itself. The terminal keeps the present studio.
- What the checks refuse, and where files are kept.

## Whose ideas, and what is not taken

| From | The idea |
| --- | --- |
| Stitch | Screens stay in view; the picked one is named in the ask box; variants with a range and a choice of what may change |
| Claude's design tool | The design has most of the room; notes are collected and sent together |
| MagicPath | Variants in a row of their own |
| Gamma | Style beside a preview, with a way back |
| Canva | One approve button, always in one place |
| Higgsfield | Empty cards for what is still being made |

Not taken: Stitch's free canvas with zoom, its floating glass panels, toolbar,
colours, icons or wording. The rows by job, the critique and the approval are
the factory's own.

## Look and feel

"It has to match what Claude looks like be it light or dark modes. It should look
like its a part of the claude app" **(decided)**. So the studio uses the app's own
text, buttons, fields, borders and named theme colours only. The one place for
other colours is the person's own app: its pictures and its swatches. The
mockup's cream and coral were an impression of the app and are not to be copied.
Both modes are checked by the owner in the desktop app.

## Constraints

- A mod draws with the app's own boxes, text, buttons, fields and pictures. It
  follows the app's light or dark theme and does not set colours of its own
  beyond the pictures and swatches. Details will differ from the mockup.
- No clicking or drawing on a part of a picture, and no free zoom.
- An Svg holds at most 131,072 characters and a tree's Images 2 MiB together, so
  cards need lighter pictures than the large view.
- A narrow panel puts the side panel under the board. VS Code and the phone apps
  draw a card as its label only, so there the board is a list by job.

## Approaches

1. **Restyle the four tabs.** Least work; the person still changes tab to
   connect a screen, its critique and its colours.
2. **A free canvas like Stitch's.** Not possible in a mod, and a copy.
3. **A board by job (proposed).** Fits what a mod can draw and uses what the
   factory already knows. More work than 1; the terminal needs its own drawing.

## First step

A throwaway version of the board with fixed pictures, tried by the owner in the
desktop app. It answers what cannot be tried here: whether mods load there, how
cards and pictures look, how wide the panel gets. The rest is planned after it.

## Done when

- With the recipe app's files, the owner can go from the board to a changed
  screen, a chosen variant, a changed colour and an approval without typing a
  command, in the desktop app.
- Every present rule on approval still passes its tests.
- The terminal studio is unchanged.
