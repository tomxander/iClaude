# Design system

## Point of view
A tin of cards you can cook from at arm's length: one card stands at the front, the next one already shows its first words, and the name of whoever gave it to you is on the tab.

The look comes from the tin itself: butter-yellow paint, white index cards with a red line under the heading and pale blue ruling, dividers with tabs, blue-black ink. The app borrows how a card box works, not its wear. There is no fake wood, no stain and no handwriting font.

It refuses to put anything on the cooking screen that isn't this step, its amounts, the clock or the way on. A recipe is never sold to you: no hero photo, no rating. A card without a photo loses nothing but the photo.

## Type
- **Rockwell**, a slab, for what is glanced at: recipe names, amounts at the stove, step numbers, the clock. It has the sturdiness of a typed label.
- **Seravek**, a humanist sans, for what is read: steps, ingredients, notes, buttons. Open letters stay clear at a distance.
- Scale: small 16, body 18, name 22, large 28 to 34 (it grows with the phone's width), huge 52, time 128 to 176. Steps are set in large on the phone and on a laptop window under 1200 wide or 800 high; in a bigger window they grow with its width, up to huge. The ingredient list over a step is set in name, because it too is read at the stove.
- Time is for the minutes on `time-up` only. Three digits are set at nine tenths of it, so they fit the 342 column of a 390 phone even in DejaVu, the widest fallback.
- Windows and Android show Calibri, Roboto Slab or a system face instead. DejaVu, on Linux, is about 15% wider: steps take a line more, and labels have been counted at that width.
- Clock figures are tabular, so they don't jump.

## Colour
| Role | Where | Where not | Contrast |
|---|---|---|---|
| `bg`, tin yellow | the page behind the cards; the clock's figures | large text areas | - |
| `ink` | text; the timer's ground | any other dark panel | 9.9 on bg, 14.9 on card, 12.7 on wash, 7.6 on tab |
| `muted` | sources in a list, hints, dates | on `tab`, where it falls to 4.0 | 5.1 on bg, 7.7 on card, 6.6 on wash |
| `accent`, pen blue | the main action, links on a card, where you are | decoration | 8.4 on card, 5.6 on bg; `on-accent` on it 8.4 |
| `accent-deep` | the main action, hovered or pressed | at rest | `on-accent-deep` on it 11 |
| `card` | what is read or typed | small panels inside a card | see ink |
| `tab` | dividers and quieter buttons on the tin | on a card | see ink |
| `wash` | amounts, fields and notes on a card | page background | see ink |
| `line` | the ruling | the edge of a control | decoration |
| `rule` | the red line under a heading, once per card | text, errors | decoration |
| `edge` | the lower edge of a field; all four sides of a quieter button, 2 thick and inside it | text, the focus ring | 5.5 on card, 4.7 on wash, 3.7 on bg; 2.8 on `tab`, so there it is the tin outside that sets it off |
| `danger` | what went wrong, with an icon and words | the red line | 7.2 on card |

**The timer is the only dark thing.** The start button, the running clock and the time-up screen are ink. From across the kitchen, dark means time. The `photo-` colours belong to the drawn photo and the table round it.

## Space and shape
Gaps are 4, 8, 16, 24, 40 and 64. Cooking is open, because it is read from a distance; the box and the ingredient lists are closer, because they are scanned. Everything tapped is at least 48 high, and main actions on the phone 64 or more.

On the phone a card runs to both edges of the screen, to give the type its width. On the laptop it has 8 corners and a soft brown-yellow shadow. Tabs have rounder tops, 12. Surfaces differ by tone: white card, yellow tin, darker divider. Lines appear only where a real card has them, under fields, and round the quieter buttons, which tone alone does not show to be buttons.

On a phone less than 700 high, the cooking screen closes up its gaps and keeps its type, so a step's amounts clear the next card. On a laptop from 1200 wide the amounts stand beside the step; from 900 to 1199 they go under it, so the words keep the card's width, and in a window under 800 high the gaps close up there too, so Start clears the next card. Scrolling to anything there stops above the next card and its tab.

## The memorable element
**The next card.** At the bottom of the cooking screen the next step already stands as a blue card, with a tab ("Next: step 4") and its first words. The whole card is the button. It answers "what comes next?" before you tap, and it is big enough for the side of a floury hand. It fills three quarters of the width; Back is the divider to its left.

On the last step its tab says "Last step done" and its words are "Write down what you changed". On step 1, Back returns to the recipe.

The same tab shape carries a card's source on every other screen, and brings the ingredient list to the front while cooking. A tab always says what is on the card below it.

Turning: the blue card slides up over the step in `--motion-card`. With reduced motion it simply changes.

## What it avoids
- Cream paper, an elegant serif and terracotta: the usual costume for a family recipe app. The yellow is paint, and the serif is a label.
- Handwriting fonts, stains and wood, which the brief rules out and which are hard to read at the stove.
- A grid of photo tiles. Most cards have no photo, and those would look unfinished.
- Small arrows and a percentage bar for steps. Wet hands miss the first, and nobody cooks in percentages.
- A dark cooking screen. Kitchens are lit, and dark is kept for the clock.

## Components
- Main button: the one thing to do; blue, deeper on hover and press, a blue ring set off from it on focus. In the box on the laptop it is Add card, because that is where cards are typed in; when a search finds nothing it is Show all the cards, and Add card steps back to second.
- Second button: useful but not the point; divider yellow on the tin, wash on a card, with an `edge` outline inside all four sides; underlined or white on hover, unchanged when pressed. On focus the blue ring stands clear outside that outline, with a gap between. Start cooking is one on the open card in the box, and the main button on the recipe itself. "Save and start another" is one, on a new card only: beside Save on the laptop, above it on the phone.
- Word button: the rest; underlined words with a 48 target and no ground of their own; ring on focus.
- Close: the X at the top left; divider yellow on hover, ring on focus. While a card is being typed it closes at once if nothing has changed. If anything has, "Leave without saving this card?" takes the title's place, with Keep typing as the main button, in focus, and Leave as a word button; the save buttons step back until it is answered. Escape means Keep typing. The browser's Back asks the same.
- Link to the original: names whose it is, "See Grandma's card", or "See the clipping"; never "his" or "her", since the box only knows a name.
- Next card: turns to the next step; deeper blue on hover and press, a white ring inside on focus. Its words stop after three lines.
- Back divider: turns back one step; underlined on hover, ring inside on focus.
- Source tab: whose card this is, "From Grandma" or "Clipping, Sunday paper"; not a control. With no source written, the tab is left off.
- Step tab and Ingredients tab: two buttons on the phone, and either tab switches. Ingredients brings the full list over the step; the step's tab closes it and brings the step forward, as does a second tap on Ingredients or turning to another step. The front one is white, the other divider yellow; underlined on hover, the same blue ring inside both on focus. The list scrolls inside its own sheet, and the step's own ingredients are marked "this step". On the laptop the list is always open and the step tab is only a label.
- Amounts: what this step needs; not a control. An ingredient appears at the first step that names it. With none, the block is left out.
- Progress marks: one for each step; done is ink, now is tall and blue, to come is pale. The tab says the same in words.
- Start timer: on a step that names minutes; ink, moves down a hair when pressed, ring on focus. For a range, it takes the lower number. While a step's own timer runs, its button is gone and the clock at the top says "left on this step"; the button comes back when the timer is stopped. Meanwhile another step's button reads "Start 10 minutes instead".
- Clock: the running timer, under the title on every step until it ends; "left on this step" on its own step, "left on step 6" on any other; one word button to stop it. If the sound fails, one row with it says "No sound on this device." with a button to try it.
- Person tab: shows one person's cards, or all the clippings; the chosen one is white, bold and edged in blue; underlined on hover, ring inside on focus. Most cards first. On the phone they are one row that scrolls sideways, flush on the first card and running off the screen's edge; the chosen tab is always scrolled into view. On the laptop they stand in a column.
- My newest note: a wash slip with its date, between the name and the ingredients on the phone; not a control. With no notes it is left out. On the laptop the notes stand at the right, already in view.
- Source choice: "A person" or "A clipping", one or the other; blue ring filled in when chosen, underlined on hover, ring on focus. It sets the field's label, the tab the card stands behind, and "From" or "Clipping" on the card.
- Source suggestions: names already in the box, under the source field; one tap fills it in. A new card shows them from the start, five at most; typing narrows them, so "Gran" leaves Grandma. Down arrow moves into them, Enter takes one. Capitals and stray spaces never make a second person; a name that matches nobody makes a new tab.
- Recipe card: name and source, standing in a stack; name underlined on hover, ring inside on focus. On the laptop the chosen one is blue and stands open at the right. Found by an ingredient, it shows that line under its source.
- Search field: narrows the cards as you type; white, with a darker lower edge; ring on focus.
- Text field: wash with a lower edge; the edge darkens on hover, ring on focus, red edge with words under it when something is wrong. Text areas grow with their text.
- Step field: Enter starts the next step, Backspace in an empty one removes it. Under it, in muted text, the amounts and timer it will show.
- Photo picker: a divider or words with the file input inside; turns white or keeps its underline on hover, ring on focus. Accepts a dropped file. With no photo it is a small panel, on the laptop level with the name and beside a wider card; it says "It stays beside you while you type" there and "Keep it with the card" on the phone. Once there is a photo, text and photo share the laptop's width equally.
- Photo frame: holds the photo at a fixed height, two fifths of the screen on the phone; the photo grows and moves inside it, so the buttons under it stay put. Drag or arrow keys move it; ring on focus.
- Zoom: smaller and larger, 48 targets, second buttons; pinch works too on the phone. If the photo can't be fetched, its place says "The photo isn't on this device yet".
- Note space: a ruled part of the card to write on; ring on focus.
