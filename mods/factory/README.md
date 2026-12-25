# factory

Takes an app idea to an approved design before any code is written.

You say what you want to make. Claude asks a few questions and writes a brief. You approve it. Claude then draws every screen of the app, has the drawings judged, and mends them. You look through them, change what you like, and approve. Only then can app code be written. Until then Claude is held back, so you never find a half-built app that nobody designed.

You need no design or coding knowledge for it. You read, look, press and say what should be different.

## Start

The factory is a folder inside this repository, and Claude needs its full path. To find the path, open a terminal in the folder of this repository and type `pwd`. The answer is the path to the repository.

Then go to the folder of your own project, outside this repository. For a new app, make an empty one in your home folder:

```sh
cd ~
mkdir my-app
cd my-app
claude --plugin-dir "/path/to/iClaude/mods/factory"
```

Put what `pwd` answered in place of `/path/to/iClaude`, and keep `/mods/factory` and the quotes.

Claude Code first asks whether you trust the new folder. Choose yes.

**See that it worked.** Type `/factory`. In a new project the answer is "There is no factory line in this project. Start one with your app idea". If it is "Unknown command: /factory", the factory is not there. Most often the path is not right: a wrong path gives no other warning. Leave with `/exit`, check the path and start again. If the path is right, this Claude Code does not load mods yet (see Limits).

**Start Claude this way every time**, in the same folder. After a plain `claude` there is no factory, and nothing holds app code back.

Then type your idea in a sentence. Who it is for and when they use it helps most:

```
/factory a small recipe app for cooking from the recipes I already have: my grandmother's cards, clippings, things friends told me
```

1. **Answer the questions.** There are about three, each with a suggested answer. One is whether there is something you like, an app, a link or a picture, and what about it.
2. **Read the brief** Claude sums up. Say what is wrong, or type `/factory approve`.
3. **Wait for the design.** It takes about 20 minutes. If Claude asks to write a file, choose "accept edits", and you can leave it to work.
4. **Look through it** with `/studio`. Say in the chat or in the studio what should be different, as often as you like. What you say of one place goes for all like it, unless you say only this one.
5. **Type `/factory approve`.** Claude goes on to build the app from the design.

## Commands

| you type | what it does |
| --- | --- |
| `/factory <your idea>` | starts a line |
| `/factory` | shows or hides the line: where it is and what it waits for |
| `/factory status` | the same in a sentence or two |
| `/factory approve` | approves the brief or the design that is ready |
| `/factory back brief`, `/factory back design` | reopens one, to change it |
| `/factory accept` | keeps app files that changed too early |
| `/factory end` | ends the line. Brief and design stay; only the factory's own `line.json` goes |
| `/studio` | shows or hides the design |
| `/studio design`, `preview`, `variants`, `check` | opens that part of the studio |
| `/studio screens`, `flows`, `system`, `critique` | the same by the names of the tabs, in a terminal |
| `/studio <screen> desktop empty` | opens a screen, as `phone` or `desktop`, in one of its looks |

## The stations

| station | what comes of it | what ends it |
| --- | --- | --- |
| Brief | `brief.md`: who it is for, what they come to do, the screens, how it should feel, what is left out | you approve |
| Design | `design/`: how the screens connect, the colours, type and spacing, and a page for every screen with its empty, loading and error looks | you approve |
| Build | the app. Claude builds as it usually does, told to follow the design | |

Review and Ship are shown in the line and are not there yet.

Two agents work at Design. `factory:designer` draws. `factory:design-critic` scores seven things from 1 to 5 and lists what is wrong. The scores inform you and hold nothing back.

A design is ready for you only when a check passes: every screen of the brief is there, every value comes from the design's own list, no page holds code that a browser would run, nothing measured is out of place (a page that scrolls sideways, words cut off or over other words, an edge a hair off its neighbours'), and text stands out enough from its background to read (WCAG AA) wherever that could be measured.

All of it lies in `.factory/` in your project, as plain files. The screens open in any browser.

## The studio

In the desktop app it is a canvas between two lists: the screens and the parts of the one on show on the left, and what can be changed on the right. The screens stand in the order a person comes to them, three side by side, a fourth in a very wide window, or two or one in a smaller one, and See all shows every one, small and in rows. Plus and minus make the one on show larger or smaller from the size it has, and a press on the number between them fits it again. What has no room, More below goes on to: the field under the canvas stays where it is.

- **Design**: press a part of a screen to pick it, then change its words, colours, text size, weight, spaces or corners. Every value is a plain number, also one that grows with the window: it is told as it is on the phone or the laptop on show, with how far it goes, and a change makes all of it larger or smaller in proportion. Every setting has three ready values, from the design's own where it has some, and beside them the number it has now: type another, like `14`, `1.5rem`, `50%` or `full` for a corner, or go up and down with plus and minus. **Each side** has every side and every corner by itself. A value of the design's own stays tied to it; any other is written into the screen, marked as set by hand, and Claude keeps it. A change goes to every part like it, unless you choose only this one. **Put back** gives a part the look it had before you first changed it, for as long as undo still knows that. Undo and redo take your own changes back and forth. With nothing picked, the right side holds the colours, sizes, spaces and corners of the whole app.
- **Preview**: walk through the screens as someone using the app would.
- **Variants**: have three versions of a screen drawn. Claude says what each bets on and which one it would pick. Use one, keep the one you have, or ask for a mix: "the header of A with the list of B". Undo brings the screen and the variants back. Approve waits until you have chosen, and a press on it says so.
- **Check**: what the critic found, what was measured to be out of place on every screen in every state, and what is all good. The numbers on the screens are those in the list, each on the corner of its part or beside its words, or after the screen's name where it is of no one part. A press on one goes to its place. Where there are more than three, only the one you look at has its explanation; press another to read it. Those that have no room in the window are a press away, and so is the list of what is good. Have one thing mended, or all of them.

Under the canvas you ask Claude for anything else. With a part picked, Claude is told which one you mean. Once the design is approved, **Change the design again** stands there: it does what `/factory back design` does.

In the terminal, VS Code and the phone app the same work is in four tabs: **Screens**, **Flows**, **System** and **Critique**. Parts can't be picked there.

## The rules

- **Only you approve.** Claude has no tool for it, and "looks good" in the chat does not count. If a line's file says "approved" and you never did, it is not believed.
- **No app code before the design is approved.** At Brief and Design, Claude's editing tools are refused outside `.factory/`.
- **What a shell command changes is noticed, not stopped.** Claude is told, you see the files in the pane, and they hold your approval back until they are undone or you accept them.
- **You approve what you were shown.** If the files change after Claude hands them over, the first approval is refused once: the factory checks them as they are now, a design becomes its next version, and you look again.
- **A change after approval counts.** If the brief or the design changes, it needs your approval again. Put back exactly as it was, it is approved as before. Claude is told so when one of its commands, a formatter say, changes such a file.

## Limits

**What it is for**
- Web apps only.
- It guards against drift. It does not stop an agent that sets out to cheat.

**Starting**
- Mods are being rolled out in Claude Code, so yours may not load them yet, and an organization can turn hooks off. Either way `/factory` is an unknown command, the factory does not run, and nothing holds app code back.
- Mods can also load a moment after a session starts, and the block is not there until then.
- In a project with no line the factory does nothing. Claude still has its two commands and the name of its one tool there, and loads that tool only when a line starts.
- Start Claude in the project's own folder. In a git worktree, brief and design are changed from the main checkout.
- A new machine or a fresh clone asks for your approval once more.
- A line taken over from a clone does not follow a teammate's newer one. To follow it, type `/factory end`, which removes `.factory/line.json`, then get the teammate's file back from git: pull again, or `git checkout -- .factory/line.json`. The line it describes is taken over at your next prompt.
- For the same reason, if `.factory/line.json` is committed, an ended line comes back when that branch is checked out.

**The block**
- In a project of more than 5,000 files, changes made by shell commands are not noticed.
- What an MCP server writes is noticed when Claude's turn ends. What is written into another copy of the project is not noticed.
- App files you change yourself also need `/factory accept`.
- At Brief and Design, Claude's shell can't send keys through tmux or screen, since that could press Approve.
- Each shell command takes longer: about a quarter of a second at 4,000 files.

**The studio**
- Pictures and measured contrast need Chrome, Edge, Chromium or Brave, and `node` on your path. If your browser is somewhere the factory does not look, set `CHROME_PATH` to its program before you start Claude. Without a browser the studio lists the words of a screen, and can't tell you that a browser would ignore a value you typed. It offers to have Claude get one, and Claude asks you before the download.
- Many terminals can't show pictures. There you get the words, and the way to open the page in a browser. On Windows and over a remote connection it names the file instead.
- Where a picture can't be sent, the app gets a simplified drawing. Photos and conic gradients are grey areas. Blurred shadows, filters, masks, blend modes, cut-out shapes and 3D are left out. Cards that only a soft shadow sets apart run together there.
- Text over a picture can't always be measured. The studio then names it as not checked.
- Undo covers what you changed on the canvas and the variant you chose. Once Claude changes the design, the earlier steps can't be undone, and Put back has nothing to go back to.
- The canvas shows a drawing of each screen, not a browser. Shadows and photos are left out there, and of a very long page the end. Check says so.
- One pane shows at a time: the line or the studio.
- After you send a change from the studio, the keys stay in its field. Press Escape or click the chat before you type there.
- The designer and the critic read files and see no picture. Look at the pages in a browser yourself before you approve.

**Working with it**
- A design takes many model calls. Three variants or one more round take several minutes each.
- If you ask for something while Claude is busy, one refused first step may show. It does no harm.
- All projects on a machine share about 4 MiB of storage for lines, approvals and critiques.

**Not tried**
- Windows, macOS, Edge and Brave.
- The desktop app, the phone app and VS Code. The panes for them are tested, and nobody has seen them there yet.
- A Node version other than 22 and 24.

## Tests

```sh
claude plugin test mods/factory
```

That suite starts no browser. What only a real one can show is checked by hand, with Chrome or another Chromium on the machine, after any change under `scripts/` or to the styles asked of a page:

```sh
mods/factory/tests/fixtures/capture-real.sh
node --experimental-transform-types mods/factory/tests/fixtures/taken-real.mjs
node mods/factory/tests/fixtures/record.mjs
```

- `capture-real.sh` takes pictures of the fixture pages and checks that no code of a page runs, that nothing outside the design is loaded, that failures are told, that nothing is left behind, and that getting a page ready does not change how it looks. For one page alone: `node mods/factory/tests/fixtures/untouched.mjs <browser> <file> <390|1440> <state>`.
- `pieces-real.mjs`, which it runs too, checks the parts of a page that can be picked and the faults measured on it. `node mods/factory/tests/fixtures/pieces-real.mjs <browser> <file>...` checks for other mockups too that each part is where the factory says it is in the file.
- `taken-real.mjs` asks the browser what the factory asks it of values typed in the studio.
- `record.mjs` writes `tests/fixtures/parts.mjs` anew from `mockups/design/screens/parts.html`, which the suite's drawing tests read. Run the suite after it.

Each takes the browser's path as its argument, and looks for `google-chrome` without one.
