# The factory mod's design half: decisions and what is left

Written while the plan `2026-12-24-factory-design-half.md` was carried out. The spec stays the authority; where a decision departs from it or from the plan, it says so. Later decisions replace earlier ones that they name.

## Still open

- Nobody has yet seen the panes in the desktop app, the phone app or VS Code, nor real pictures in a pane.
- For the person to decide: whether the critic and the designer get to see pictures of the screens (proposed as the first piece of the next plan), and whether the factory may write its own `.factory/` files without a permission prompt (R74).
- Two approvals sent within the time of one small file write can both count: `hooks/line/act.ts`, `handOverAgain` notes "just ready" after the line is written.
- The simplified drawing leaves a hole in a round border where a corner is larger than half the box and one side is much thicker: `hooks/browser/redraw.ts`.
- Three import cycles and a large `hooks/line/act.ts`: to be put in order before Build, Review and Ship are added (R75).

## Known small faults left as they are

As judged by the final review, each with the reason.

- Final wave, triage (Task 9): /factory approve typed for a brief with a design from elsewhere waits for the design check — Per the API's HookBudget a command.run hook's $ calls do not count against its 10 s, so no error is printed; the answer only comes late, once, on a machine with no record.
- Task 8 minor: changeDesign's catch writes a plain 'ready' at a design that needed approval again, so the lapse's reason is lost — Confirmed at change-design.ts:331-336, but it needs a file write to fail during the person's own edit on a lapsed line; the result still waits for the person's approval, only without the sentence why.
- Final wave, add (Task 9): /factory end during a value check leaves that answer on the new line — Wrong for one press on a line the person has just ended; showLine(null) drops the answer once the check settles on no line (press.ts:226 writes {} when there is no line). Cheap to fix with the others, not needed for merge.
- Final wave, add (Task 9): second session not told that the first asked for a mend — Session state is per session by the API; R49 already keeps the wording to what is known. Two sessions on one design is outside the spec's one-line use.
- Task 4 minor: a git pull or branch switch during Brief or Design lists its files as strays until /factory accept — Follows from R12's baseline; the README says the person's own changes need /factory accept.
- Task 4 minors: line in a subfolder; a folder whose .git points at the main git folder counts as a copy; Write allows pkg/wt/other/b.ts but the watch lists it — Both need a line in a subfolder of a repository plus a hand-made worktree; the first needs a shell command to set up, the second errs on the safe side.
- Task 5 minor: shell guard over-refuses package-runner forms with a folder called claude or screen when the command also names a /factory move — Only fires when the command text contains '/factory approve|accept|back|end' (shell.ts:126), and the refusal says to run that part on its own.
- Task 7 minor: /factory accept typed while the pane says 'Claude is undoing its changes' can show a new file without buttons until the turn ends — Clears itself at the turn's end, and the command still works meanwhile.
- T3: brief.ts skips a Screens list indented 2-3 spaces, with no hint — Still so (brief.ts:34), but the result is 'Screens has 0 screens in the right form and needs 3 to 7', which Claude, who writes the brief, can act on.
- T3: tokens.ts one depth counter for ( and [, so rgb(0 0 0] passes — The browser drops such a declaration and the contrast check measures what is really painted; R70 covers the person's own edits.
- T3: legacy <style><!-- --></style> hides its literals — No generated mockup writes this; it only weakens tokens-only for a file written to do so.
- T6: very fine dashes make a slow drawing; nested <use> of empty symbols makes a large capture — Only a page written for it; the 25 s and 4 MiB limits end it with a reason and nothing is left behind (limits tried).
- T6: data-factory-mark set by a page mixes up fields — Needs a mockup that writes the factory's own attribute; costs that screen's field texts only.
- T6: words on a thick border or an inset shadow that fills the box wrongly refused; ::first-line passes in silence — Both need unusual styling; the common grounds (fills, gradients, table rows, bars over drawings) measured right in my probes.
- T6 triage: P51 vertical text hidden by a scroller neither measured nor named — Vertical writing inside a scroller and out of view; rare.
- T6 triage: P52 rows of a scroller resting behind an absolute or fixed bar pass in silence — designer.md asks for sticky, never fixed, and sticky is handled; the same colour is nearly always in view on other rows.
- T6 triage: P53 underline used as a marker behind the words — Needs text-decoration-skip-ink: none with a thick negative-offset underline; a background is the usual way and is measured.
- T6 triage: P55 fields named nodeType and remove in a closed details stop the capture — Fails loudly for one crafted screen; nothing runs or leaks.
- T6 triage: one wide table uses up the 24 views — What is past the cap is put in a last view as isUnknown (paint/index.mjs:240-247), so it is named as not measured, as R32 asks.
- T9 triage: 1.75 for --text-lead at 1.5rem; 200 for .2s suggests 200s; hex without # in a shadow suggests 0003px — Each is a suggestion beside a refusal, and nothing is written. In my probe a bare number for a size, space, radius or time was refused with the right unit offered (18 -> 18px, 1.25 -> 1.25rem, 90 -> 90ms).
- Task 10: the designer's Components notes are shown in full — Seen live ("↓ 107 more"), but it scrolls and reads well. Cutting it would hide the designer's reasoning.
- Task 7: /factory accept typed while the pane says "Claude is undoing its changes" can show a new file without buttons until the turn ends — Rare, and it mends itself at the end of the turn.
- Task 7 L20: a UserPromptSubmit hook slower than 1 s gives a false "Claude did not start" and a double send — Carried into Task 8 and not seen in this run: every button's prompt started Claude and the pane followed. Needs a slow hook of the person's own.
- Task 7: Build says "Claude is building the app" while another queued prompt runs; emoji with a variation selector count one column — Polish. The Build wording is better mended with the row state in finding 6.
- Task 8: changeDesign's catch writes a plain "ready", so the lapse's reason is lost — Needs a failed write at a lapsed design; the person only loses one explanatory sentence.
- Task 9: /factory end during a value check leaves that answer on the new line — Needs an end within the 15 seconds of a check and then a new line.
- Task 9: lab(banana) and rgb(1 2,3) accepted, hsl(none 0% 50%) refused; 200 for .2s suggests 200s; hex without # in a shadow suggests 0003px; 1.75 for --text-lead — R68 and R70 settle it: the browser judges the value after MUST (a), and the typed rules are not to grow. If any is touched, remove the two wrong suggestions and add none.
- Task 9: a second session is not told that the first asked for a mend — Two sessions on one line is outside ordinary use for this owner, and R49's wording already avoids stating anything untrue.
- Task 9: focus lands on the Critique tab after Put back — Harmless: a second Enter only changes the tab. Put back by mouse worked cleanly live.
- Task 9: /factory approve typed for a brief with a design from elsewhere waits for the design check — A wait, not a wrong answer.
- Task 9: the ignored-value sentence falls under "More below" at 60x24 with an unfit design — "More below" is shown, and five rows cannot hold more.
- Task 3 deferred minors: brief list indented 2-3 spaces skipped without a hint; <script> inside a CSS comment eats the rest; one depth counter for ( and [; legacy <style><!-- --> hides literals — All need input the designer agent is told not to write, and the worst outcome is a check that asks for a fix or misses a literal; none unlocks code.
- Task 4 deferred: a git pull or branch switch during Brief or Design lists its files as strays until /factory accept — The README says app files you change yourself also need /factory accept; the behaviour follows R12.
- Task 5 deferred: the shell guard over-refuses package-runner forms with a folder called claude or screen — Rare, refuses rather than allows, and R23 accepts the guard as coarse.

## Decisions

- **R1**: act('back') calls dropApprovals from the target — spec puts the block back on going back — costs a re-approval if wrong.
- **R2**: brief.md is refused to tools at Design as well as from Build on; copy "The brief is approved and frozen. The person can reopen it with /factory back brief." — a silent bounce back to Brief would confuse — costs one extra command if wrong.
- **R3**: /studio is registered in Task 8, not Task 5 — a command nobody answers is a defect — no cost.
- **R4**: Task 8 draws only Screens and Flows tab buttons; Task 9 adds the other two — no dead buttons — no cost.
- **R5**: commit trailers name the model that did the work — accurate attribution — no cost.
- **R6**: "both store keys" in plan = only approvals:<root> exists — plan slip — no cost.
- **R7**: README (Task 10) must state the remote rollout switch and the late-load window — found in live check.
- **R8** (Task 4): the shell watch also compares line.json before/after; if a shell command changed or removed it, the mod writes the earlier text back and says so — deleting it would otherwise unlock everything; keeps the spec's "no line.json, no rules" — cost if wrong: a person's own shell-tool delete needs /factory end.
- **R9** (Task 5): act('back','brief') drops design approval too (dropApprovals does); approve refuses an empty/absent brief or design. When honoured() bounces to brief, re-approving brief must also drop the design record.
- **R10** (Task 6): capture must fold element opacity into colour alpha, convert every computed colour to rgb()/rgba() (draw to a 1x1 canvas), and give gradient stops as bare colours — from T3 review's cannot-verify list — otherwise sound oklch designs are blocked.
- **R11**: keep a marker in $.store that a line exists at root; line.json missing while the marker stands reads as damaged, with copy naming /factory end — a background shell delete would otherwise unlock everything; overrides the spec's "no line.json, no rules" for that one case (its anti-goal "a line that can be talked past" is the stronger statement) — cost: a person who deletes .factory by hand must run /factory end.
- **R12**: strays are the difference from a baseline snapshot kept in $.store (taken at start, on accept, on going back to Brief/Design), so they survive a new session and catch background writes; approve takes a fresh snapshot. The per-command report still names what that command changed — cost: the person's own edits during Design need /factory accept.
- **R13** (replaces R11 and the put-back of line.json): the truth of the line is a record in $.store keyed by the project's main checkout, holding the last text the factory wrote; line.json is a readable copy. A deleted, changed or unreadable copy changes nothing; it is rewritten on the factory's next move, not after each command. — closes overlap forging, background delete, git branch switching, worktree lookup and unreadable-file findings at once — cost: hand edits to line.json are ignored; deleting .factory by hand needs /factory end. Spec to be updated once built.
- **R14**: in a worktree the brief and design live in the main checkout; the worktree's own .factory/ copy is refused with the right path named.
- **R15**: MCP file tools are not refused (no reliable path field); they are caught by the baseline at turn end and at approve; README says so.
- **R16**: in a worktree at Brief/Design the message sends Claude back with ExitWorktree; the mod does not write files for it — one copy of the design — cost: one extra step.
- **R17**: a session the person starts at another folder (claude -w from a subfolder, or at the repo root when the line is in a subfolder) is not guarded; Claude can't do this by itself; README limit.
- **R18** (Task 5): approve with isWatchOff proceeds, and tells the person stray files could not be checked — refusing would lock large projects forever.
- **R19**: a line.json with no record is adopted as the record on first sight — cost: visiting a branch or clone with a committed line guards that folder until /factory end.
- **R20**: the session's home is kept in $.state across Claude's own moves; git is only asked at a session's start or after a person's move — closes the worktree family.
- **R21** (Task 5): damaged messages follow Kept's `what`; "restore line.json from git" from the brief is dropped, since the store is the truth.
- **R22** (Task 5): the designer agent runs without worktree isolation; the main conversation writes the brief with the person.
- **R23**: a shell command that starts claude, tmux or screen with /factory approve, accept, back or end in it is refused while a line exists; obfuscated shell tricks and editing the store file remain possible and are a README limit told to the owner — the block guards against drift, not a hostile agent.
- **R24**: approve runs the same checks as ready again.
- **R25**: one word that is no subcommand doesn't start a line; it answers with how to start.
- **R26**: the watch leaves out all of .claude/ (Claude Code's own files, no app code).
- **R27**: an approve arriving within 3 s of the turn that made the station ready is refused, so a queued double press can't approve an unseen design — cost: one more typing.
- **R28**: on a machine with no record, re-approving an unchanged brief brings a complete design straight to ready.
- **R29** (Task 6): the browser check at approve reuses the captures made at ready when the design's fingerprint is unchanged, so approving doesn't wait.
- **R30**: opacity is kept as a group, not folded into colours (replaces that part of R10) — folding refused sound faded buttons.
- **R31**: only blurred shadows are left out of pictures; zero-blur shadows and outlines are drawn, since they are lines — the spec's "shadows" meant depth.
- **R32**: text that can't be measured never blocks, and is always named as not measured.
- **R33**: Chrome is driven over its pipe, not a port (overrides the brief) — a port lets any local program read files as the person during a capture.
- **R34**: text behind a see-through veil is not checked, since a dialog dims its page on purpose — cost: a veil over text meant to be read goes unnoticed.
- **R35** (Task 7): the Open studio button is added in Task 8 with /studio, not in Task 7, since a button that does nothing is worse than none.
- **R36**: while the line is at Brief or Design, Claude's shell may not send keys through tmux or screen, since that could press Approve — cost: harmless uses are blocked then too; README limit.
- **R37**: the pane never opens by itself, since an unasked open takes another pane's place; the start answer names /factory instead.
- **R38**: a refused approval offers "Have Claude fix this", which sends the reasons as the person's prompt; "Have Claude undo them" may only undo Claude's own changes and must ask about the rest.
- **R39**: at Build with no turn running the pane says only what is known, "The design is approved. Building comes next.", and how to set Claude going; it doesn't claim that the app is being built. No new stored state — cost if wrong: one wording. Done with Task 8.
- **R40** (Task 8): the studio doesn't open by itself at the first ready either, which departs from the plan's $.ui.open; an unasked open takes another pane's place (R37). The ready answer and the line pane's Open studio button lead there — cost if wrong: one press more.
- **R41** (Task 8): the studio has the same Approve button and refusal as the line pane, through the same press() and content, since the person should approve where they look at the pictures; approval passes the version drawn.
- **R42**: rotated ::before/::after boxes (ticks, chevrons) are drawn wrongly in the Svg (scripts/page/turns.mjs, Task 6). Real designs use them everywhere, so it is Important and goes into Task 8's fix round 1, not the final wave.
- **R43**: variants are no part of the design's fingerprint; approving with undecided variants approves the original screens and says so.
- **R44**: a new picture that fails takes the old one away; the outline is shown and Approve works for the files as they are.
- **R45**: Approve is held back while a change or variants asked for are pending or being made, by button and command.
- **R46**: after a dropped request, a turn begun with the words the factory gave counts as that request (design taken back, Approve waits); any other turn only ends the "did not start" notice and tells Claude that the request was not begun, and to call revise if the person asks for it. — cost if wrong: one press more.
- **R47**: a request that is dropped before anything changed gives the design back as ready at the same version, if its fingerprint is the same.
- **R48**: "Open in the browser" is not offered on Windows until someone has tried it there; the path is shown. — cost if wrong: one convenience on Windows.
- **R49**: a main turn of this session that begins while the design is at work counts as its own work. For a session that has done nothing yet the pane says what is known first ("The design is not finished yet"), and only then that no other session should be on it; no text states another session as fact. — cost if wrong: one wording.
- **R50** (Task 9): "fails AA" is said only of a colour used for text; a surface, border or accent shows its ratio with no verdict, since a page background against itself is 1:1 and would read as an error. A --color-on-<x> is measured against --color-<x>, any other against --color-bg. — cost if wrong: one label.
- **R51** (Task 9): not one Input per token at once, but the value of each token is a press that opens one field in its place. 30 fields in a pane are no design tool, and the spec asks for "editable in place". — cost if wrong: one press more.
- **R52** (Task 9): after a token edit the tab offers to put the earlier value back, by the same changeDesign. A person who tries a colour must be able to return.
- **R53** (Task 9): Run a critique never takes a ready design back and leaves Approve open, for it changes no file; Fix does take it back, like a change (R45). A critique older than the present files is shown as such.
- **R54** (Task 9): a colour that "fails AA" on the System tab but that no drawing could measure does not hold the design back (as R32), but the answer to the edit must say it in plain words, never only "checked and waits for your approval". — cost if wrong: one rule.
- **R55** (Task 9): a critique is kept with the line in $.store, so that it outlives the session; it goes with the line and shows its age (R53).
- **R56** (Task 9): the owner is no developer: "fails AA" stands with plain words, "hard to read", at least where there is room, and once explained.
- **R57** (Task 9): values stay editable while a critique or any other turn runs that isn't on the design. A critique carries the fingerprint of the design at the time it was asked for (or its agent started); an edit doesn't make the pane forget that one is running. Put back is open whenever it was the person's own edit that made the design unfit and Claude hasn't been asked to mend it or changed the files since. — cost if wrong: a critique that is older on arrival, and says so.
- **R58** (Task 9): the findings stand in the critic's order, worst first, with the area as a label beside the screen; no groups. In few rows the findings come first, under one row that sums the scores up.
- **R59** (Task 9): a critique that arrives after the approval is kept, for looking only.
- **R60**: no press or field waits for the browser check in its handler; the pane shows progress and result from state. Holds for the presses of Task 8 and for Approve too, since six screens take over 10 s and Claude Code then prints an error.
- **R61** (Task 9): lengths and shadows a browser would drop are refused with a suggestion ("Did you mean 1.5rem?").
- **R62** (Task 9): a typed value is refused only when a browser would surely drop it for that token. The present value and the token's name only help to choose the wording; where the kind is not certain, a value valid for any plausible kind passes. A suggestion never alters a part it was not mending. — cost if wrong: an odd but valid value passes and the design check judges it.
- **R63** (Task 9): sentences about something in progress are worked out while drawing, never stored. After the check: "Checked. Press Enter to set this one."
- **R64** (Task 9): Put back always names its token unless the answer beside it is about that same token.
- **R65** (Task 9): the brief's Approve is awaited (fast, no browser). For the design the prompt goes after the handler (R60); the code says that the consent may not count there, and nothing at Build may rely on it.
- **R66** (Task 9): a suggestion is shown only when every number typed is still in it, in order, and it has as many layers as what the person meant can have (a digit,digit without a space is a decimal comma). When two readings are both plausible, no suggestion, only the example. — cost if wrong: a plain refusal without help.
- **R67** (Task 9, corrects R65): Approve of the brief is awaited only where no design check follows; any press that may open the browser goes by R60.
- **R68** (Task 9): the value rules are not to become a CSS parser. A value of a form the rules do not know passes and the design check judges it; only known slips are refused. No more kinds after this round.
- **R69** (Task 9, corrects R68): a plain word is no unknown form. Where a token's value is a size, a time or a shadow, a word that is neither a CSS keyword for it, a CSS-wide keyword nor a colour name (in a shadow) is refused with the example, since "checked and waits for your approval" over `big` or `banana` would be untrue: no check catches a declaration the browser dropped. Functions and forms the rules do not know still pass. — cost if wrong: a rare keyword must be added to a list. Added to round 3 before its re-review.
- **R70** (Task 9): the hand-written value rules leaked in rounds 1, 2 and 3, so the browser becomes the judge of a typed value. The check that runs beside the pane after an edit already opens Chromium; it also asks CSS.supports whether the value (var() resolved) is valid for any property that this kind of token serves. If for none, the answer does not say "checked"; it says plainly that a browser ignores the value and offers Put back. It is a warning on the person's own edit, not a new reason that blocks a design (no false blocks). Without a browser the answer makes no such claim. The typed rules stay as quick first help, are not extended beyond Z1-Z3's plain bugs, and may be cut where the browser now covers them. — cost if wrong: one more question per check, a warning too many for a rare token.
- **R71** (final wave, F1 with the Task 9 approve race and the Task 8 "ready ignores agents" minor): the station keeps the fingerprint it had when it became ready. Approve compares it before and after its checks and inside the move; where it differs it refuses once, hands the station over again at the next version, and says so. No automatic take-back on a write. — cost if wrong: one more press after a hand edit.
- **R72** (F3/F21): the spec ("no line changes nothing", nothing registered without a line) goes before the plan's "isDeferred: false": the station tool is there only where a line is, and must be there in the turn that starts or takes over one. If the engine can't do that safely, keep it registered and mark it deferred without a line. — cost if wrong: Claude lacks the tool in a turn; hence the live check.
- **R73** (F5/F22): without a line, only a command word followed by filler (it, this, the design, the brief, now, please) is refused as an idea; "back pain tracker app" stays an idea. — cost if wrong: an odd line name, undone by /factory end.
- **R74** (proposals): the factory answering Claude Code's permission prompt for its own .factory/ files changes what the person is asked, so it is theirs to decide and is not built in this wave; F11 gets the missing sentence. Critic and designer seeing pictures: put to the person as the first piece of the next plan. — cost if wrong: one prompt per session until then.
- **R75**: F23 (import cycles) waits for the start of Part 2. F7, F19, F27 refuted by the verifier, not built. Every "leave" in the four triages stands as the reviewers reasoned it.
- **R76** (F26): plugin.json names no author. "Anthropic" would be untrue for this mod, and the person's own name is theirs to add. — cost if wrong: one line and a validate warning.
- **R77** (R72 as built): the tool stays registered, deferred behind tool search without a line; the engine lists a newly registered tool only from the next prompt. — cost if wrong: one tool name in projects without a line.
- **R78**: the procedure allows no second fix wave, but G2 and G7 are regressions of the wave itself with small, stated fixes, and handing them over knowingly would be worse. One correction limited to G2, G3, G4, G7, G8, G9, G10, by the same agent, then one check by a single reviewer. Nothing else is added; what that check still finds goes to the person as open. — cost if wrong: some more usage.
