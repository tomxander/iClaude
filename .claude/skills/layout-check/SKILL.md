---
name: layout-check
description: Design rules, and a tool that draws and measures the factory's studio. Use it by yourself whenever you make, change or are about to show any screen, pane, mockup, picture or design in this repository, however small the change, and before you say that one is done. Use it too when someone says that something looks off, crooked, cramped or jumps.
---

# Layout check

A screen is done when it was drawn, measured, looked at by you, and looked at by someone who did not make it. Not before.

## The rules

**Alignment comes first.**

1. Things that belong together share an edge. The toolbar and the ask field begin on one left line in every view, and the ask field goes on to the right line of the canvas. The screens stand in the middle between the two, one or many, at every width; a laptop's screen in the middle from top to foot too.
2. Columns stand in columns: signs, numbers, ready values and buttons each on one line down.
3. What stands in a row has one middle.
4. A name over a screen is left-aligned with that screen.

**Space**

5. Spaces are even and come from one scale. Like things have like spaces.
6. Nothing is cramped and nothing touches. No leftover gap looks like a mistake.
7. Few boxes. No box in a box without a reason. No coloured strip on one edge of a card.

**One look**

8. It looks like a part of the Claude app, in light and in dark: the app's own text, buttons, fields and theme colours.
9. Any other colour comes only from the app the person is designing. The accent (coral) marks the picked piece and nothing else.
10. There is one look for "chosen", and one look for each kind of control. A label and its value have the same text size.

**From one view to the next**

11. Nothing jumps. The same control has the same place, size and look in every state and view. The ask field stays at the foot of the window and the zoom in its place in the toolbar, whatever is on show. What has no room is cut, with a "More below" right under every screen that is cut, that goes on to it.
12. Undo and redo are always there.
13. A button that can't act yet says why.

**Whole and readable**

14. Nothing is cut, wrapped by accident, overlapping or out of its box.
15. It works at full window and beside the chat, in light and dark, with long words, and with its empty, error and loading states.
16. Names are plain words, never the name of a file or a code word.
17. The wording is plain and short, in sentence case.

**How to work**

18. One flaw stands for all like it. Look for the same flaw in every view and mend them all, not the one spot.
19. Say what was not tested. A test setup is not the real app.

## The order of work

1. **Draw and measure.** Run the tool (below). For a screen it can't draw, take pictures of it yourself in the same sizes, themes and states.
2. **Look at the pictures yourself**, one by one, with the rules beside you. A clean report is not enough: the tool knows nothing of colour, wording, or whether something looks odd. Zoom in where things stand close.
3. **Hand it to the `design-reviewer` agent.** Tell it what to look at, and not what you think of it.
4. **Mend everything alike** in one go (rule 18). Then begin again at 1.
5. **Show it**, and say with it what was not tested and what is still open.

## The tool

It draws the studio of `mods/factory` in every state, with two invented sample apps, lays the drawings out in Chromium and measures them. Run it from the root of the repository:

```sh
# quick, while you work: one to three minutes
node .claude/skills/layout-check/scripts/check.mjs --app cook --columns 72,159 --cell 9

# everything, before you show it: five to ten minutes
node .claude/skills/layout-check/scripts/check.mjs --shots <folder outside the repository>
```

Run one at a time: each already uses three processors. A shell command is often stopped after two minutes, so give the quick run ten, and run the full one in the background.

| option | what it does |
| --- | --- |
| `--app cook` or `seven` | one sample app; both if left out |
| `--columns 72,159` | widths of the pane. 159 is a full window, 72 to 88 is beside the chat |
| `--cell 9,7` | px of one column, which differs with the app's text size. `unknown` is the first moment, before the studio has measured it |
| `--state picked,all` | only these states. They are told below. The first view always comes along |
| `--shots <folder>` | saves pictures, in light and dark, at twice the size and at the first `--cell` |
| `--theme light` or `dark` | one theme for the pictures |
| `--mod <path>` | another copy of the mod |
| `--json <file>` | writes every finding there |

It needs `claude`, Node 22 and Playwright with Chromium. It works in a temporary folder and leaves nothing behind.

It ends with 0 if nothing is wrong, 1 with findings, and 2 if it could not run or not look at everything. The report has up to four parts:

- **NOT COMPLETE**: some states were not drawn, even at a second try. It says nothing about the design. Run the commands it gives, on their own.
- **ALLOWED**: comes from the tool, or can't be otherwise. Each has its reason. Say so if a reason does not hold.
- **KNOWN FLAWS**: real, and not mended yet. They are still flaws.
- **WRONG**: everything else.

What is allowed or known is in `scripts/known.mjs`. Don't add one to get a clean report: mend it, or ask the person first.

**The states**, with the name each picture has:

| state | what it shows |
| --- | --- |
| `start`, `laptop` | Design as it opens, and with the laptop screen |
| `first`, `below` | another screen; one that is longer than the window (full window only) |
| `picked`, `heading`, `alike` | a button picked; a heading; a part that has others like it |
| `open`, `words`, `sides` | a button picked, with all fill colours, all text colours, or each side open |
| `hidden` | after Hide it was pressed: the button says "Show it". The test reads a fixed picture of the app, so the part is still seen in the screen |
| `value` | a colour of the app opened to change it |
| `space`, `look`, `sizes`, `colours` | the app's look: spaces, corners, text sizes, all colours |
| `all`, `allknown` | See all; the same after the studio was told a column of 9 px |
| `preview`, `variants` | those two views. In a narrow window `variants` shows the ones that "More below" goes on to |
| `check`, `mark`, `good` | Check; Check with a finding chosen; what is good, opened |
| `zoom`, `zoomtoo`, `lapzoom` | larger by two steps, by five, and the laptop by one (full window only). What has no room is cut |
| `known`, `larger`, `smaller` | told a column of 9 px; then one step larger, one smaller (full window only) |

The app is always called "A recipe app" in the bar. That comes from the test data.

**To see many views at once**, made smaller, and **to see small things**, or one place in several pictures under each other:

```sh
node .claude/skills/layout-check/scripts/sheet.mjs <out.png> <picture>... --across 3
node .claude/skills/layout-check/scripts/crop.mjs <out.png> <left,top,width,height> <picture>... --times 2
```

The piece for `crop.mjs` is in px of the screen, as in the report. For pictures that this tool did not take, add `--file`: the piece is then in px of the picture file.

**What it can't tell you.** The tool lays the drawing out as the app does, as far as that is known. It is not the app. It does not measure whether colours fit or can be read, wording, hover, scrolling or how a press feels. Of these it knows only a little: that what is chosen has one look, that no name is a file name, that no box has a strip on its edge. It measures the box of a sign and not the drawing in it.

The ask field is as wide as the canvas, and not as the screens over it. So it does not move when one zooms, or when the screens change size, and the tool reports it if it does. In See all and in Variants there is no panel: the canvas is wider there, and the field with it.

## When to add a rule to the tool

Add one when a flaw was found by eye, by you or by someone else, and could be measured. First see the new rule fail on the flaw, then mend the flaw and see it pass.

- Write it for the kind of flaw and not for the one place. Put the same flaw somewhere else in a copy of the mod (`--mod`) and see it fail there too.
- See that it says nothing false at every width.

- A rule is a function in `scripts/measure/`, listed in `measure/index.mjs`. A rule between two states goes in `scripts/compare.mjs`.
- Give it a plain sentence in `scripts/rules.mjs`.
- If the flaw was in a state that is not drawn, add the state to `scripts/states.test.tsx`.

## Screens other than the studio

The tool can't draw them. The rules hold all the same, and so does the order of work: take pictures at full window and beside the chat (or phone and laptop), in light and dark, in every state, and look at them. Rules that name the toolbar, the ask field or undo hold where there is such a thing.
