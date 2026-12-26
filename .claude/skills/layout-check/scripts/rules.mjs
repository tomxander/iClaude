// What every rule means in plain words, and what the numbers beside it are.
// The names on the left are those that the rules in measure/ say.

const PX = 'px'
const OFF = 'px off'

export const RULES = {
  // The frame
  missing: ['A main part is not there: the bar, strip, canvas or ask field'],
  'rail there': ['The list on the left is there when it should not be, or the other way round', 'is it there'],
  'side there': ['The panel on the right is there when it should not be, or the other way round', 'is it there'],
  'bar wraps': ['The bar takes two lines', 'px high'],
  'strip wraps': ['The strip under the bar takes two lines', 'px high'],
  'bar height': ['The bar is not 51 px high', PX],
  'strip height': ['The strip is not 43 px high', PX],
  'rail width': ['The list on the left is not 175 px wide', PX],
  'side width': ['The panel is not 300 px wide', PX],
  'bar edges': ['The bar does not reach from edge to edge', 'px off left and right'],
  'side edge': ['The panel does not end at the edge of the window', OFF],
  'canvas edge': ['The canvas does not end at the edge of the window', OFF],
  'foot of': ['A column ends higher or lower than the canvas', OFF],
  'head of': ['A column begins higher or lower than its neighbour'],
  'page not filled': ['The page ends before the window does', PX],
  'wider than the page': ['Something is wider than the window', 'px too wide'],
  'modes vs canvas': ['The bar begins off the left line of the screens', OFF],
  'strip vs canvas': ['The strip begins off the left line of the screens', OFF],
  'mode height': ['A tab in the bar is not 32 px high', PX],
  'approve is dim': ['Approve is missing or does not look like the main button'],

  // The screens
  'group over the edge': ['The screens begin left of the canvas', PX],
  'screens off the middle': ['The screens do not stand in the middle of the canvas', 'px free left and right'],
  'laptop off the middle': ['The laptop screen is not in the middle from top to foot', 'px free over and under'],
  'all from line to line': ['In See all the screens do not reach from line to line', 'px off left and right'],
  'ask edges': ['The ask field does not reach from the left line of the canvas to the right one', 'px off left and right'],
  'status squeezed': ['What is said under the ask field has not as much room over it as under it', 'px over, under'],
  'room for one more': ['There is room for one more screen beside these', 'px to spare'],
  'second row edge': ['The second row begins off the line of the first'],
  'screen cut': ['A screen goes past the right line', PX],
  'hole between small screens': ['In See all one more screen has room between two', 'gaps in px'],
  gaps: ['Screens are not evenly apart', 'gaps in px'],
  'screens far apart': ['Screens are too far apart', 'gaps in px'],
  'screens too close': ['Less than 15 px between two screens', 'gaps in px'],
  'screen sizes': ['Screens beside each other differ in width', 'widths in px'],
  'small screens': ['Screens in See all are too small or too large to read', 'widths in px'],
  'screen small': ['A screen is too small to read', 'px wide'],
  'name vs screen': ['The name over a screen is not left-aligned with it', OFF],
  'name height': ['The name is not 22 px over its screen', PX],
  'field over screens': ['The ask field lies over the screens'],
  'use edge': ['The button to use a variant does not end with its screen', OFF],
  'ask heights': ['The ask field and its button differ in height', PX],
  'ask not on the panels fill': ['The ask field or its button stands on another fill than the panels'],
  'zoom number': ['The zoom number is not the size the screen has', '%'],
  'cut with no way on': ['A screen is cut, and nothing under it goes on to the rest', 'height to width'],
  'groups of the strip too close': ['The button for more variants is too near the arrows beside it', 'px between'],
  'see all in words': ['The way into See all, or back, does not say so in words'],
  'number in the picture': ['A number of a finding lies inside the screen'],
  'no loose number': ['The finding without a place has no number by the name'],
  'arrow words': ['The words of an arrow are cut, off the line of their screen, or one line of them wraps'],
  'arrow alone': ['An arrow has no words that say what leads on'],
  'more below apart': ['More below does not stand 18 px under what is cut', 'px from there to its middle'],
  'arrow words apart': ['The words of the arrows do not all stand at one place', 'px from the left and the foot of the screen'],
  'arrow cut': ['An arrow goes past the canvas'],

  // The list on the left
  'row edges': ['A row of the list does not keep its space on the left or right'],
  'row height': ['A row of the list has another height than the others', PX],
  'list text edges': ['Names in the list do not begin on one line', 'left edges in px'],
  'list too long': ['The list goes past the foot of the window', PX],

  // Every part
  spill: ['A part comes out of its box', 'px across, down'],
  'cut text': ['Words are cut off'],
  'cut beside free room': ['Words end in three dots though there is free room beside them', 'px free'],
  shortened: ['A long name ends in three dots'],
  'cut field': ['The words in a field are cut off'],
  'cut while typing': ['A value is cut off while someone types'],
  'row middle': ['What stands in one row has not one middle', PX],
  'seen middle': ['A sign or words stand higher or lower than what is beside them', PX],
  'looks for chosen': ['There is more than one look for what is chosen'],
  strip: ['A box has a strip of colour along one edge', 'px thick'],
  'file name': ['A name is the name of a file or a code word'],
  overlap: ['Two parts that can be pressed lie over each other'],
  'leaves the panel': ['A part goes past the edge of the panel while someone types'],

  // The panel
  'number left': ['Number fields do not begin on one line', PX],
  'number right': ['Number fields do not end on one line', PX],
  'number width': ['Number fields are not one width', PX],
  'number height': ['Number fields are not one height', PX],
  minus: ['The minus signs do not stand in one column', PX],
  plus: ['The plus signs do not stand in one column', PX],
  'field left': ['Fields do not begin on the left line of the panel', PX],
  'field right': ['Fields do not end on the right line of the panel', PX],
  'sign and number': ['A sign and the number beside it differ in their middle', OFF],
  'no choices found': ['The ready values are not there', 'lines of three'],
  'choice column 1': ['First ready values do not stand in one column', 'left edges in px'],
  'choice column 2': ['Second ready values do not stand in one column', 'left edges in px'],
  'choice column 3': ['Third ready values do not stand in one column', 'left edges in px'],
  'choice height': ['Ready values differ in height', PX],
  'choice width': ['Ready values differ in width', PX],
  'choice middle': ['A ready value is not in the middle of its line'],
  'choice near minus': ['The ready values are too near the minus sign', 'px between'],
  'choices too close': ['Ready values beside each other touch', 'px between'],
  'choice lines too close': ['Ready values under each other touch', 'px between'],
  'line height': ['Lines of the panel differ in height', PX],
  'lines overlap': ['Two lines of the panel lie over each other'],
  'name cut': ['The name of a value is cut off'],
  'name in two lines': ['The name of a value takes two lines'],
  'name near its tiles': ['The name of a value is too near the first ready value', 'px between'],
  'sign stuck to name': ['A sign touches the name before it'],
  'no air in tile': ['What is in a ready value touches its side', PX],
  'no air over picture': ['The picture in a ready value touches its top', PX],
  'text edge': ['Words begin off the left line of the panel', OFF],
  'tiles left': ['Buttons do not begin on the left line of the panel', PX],
  'tiles right': ['Buttons do not end on the right line of the panel', PX],
  'look again': ['The button to look again does not end on the right line', PX],
  'hole over the buttons': ['Too much is free over the first buttons of the panel', PX],
  'letter middle': ['The letter of a text size is not in the middle of its line', OFF],
  'half widths': ['Buttons that share a line are not one width', PX],
  'links right': ['Arrows and links do not end on the right line', PX],
  'fixes right': ['The buttons to fix a finding do not end on the right line', PX],
  'colour columns': ['Colours do not stand in three even columns', 'px from the left line'],
  'swatches of two rows': ['Two rows of colours do not stand in one set of columns'],
  'swatch gaps': ['Colours in a row are not evenly apart', 'gaps in px'],
  'foot vs field': ['The last buttons of the panel are not level with the ask field', OFF],
  'foot at edge': ['The last buttons of the panel touch the foot of the window', 'px between'],
  name: ['A name is a code word and not plain words'],
  code: ['A value is told as code and not as a number'],
  'Full twice': ['The word Full stands twice in one line'],

  // From one state to the next
  'start taller than the window': ['The first view does not fit the window', 'px high'],
  'taller than the start': ['The page grows in this state, so it has to scroll', 'px taller'],
  'jumps aside': ['The chosen screen goes to another place as it is zoomed', 'place in the row, before and after'],
  'goes the wrong way': ['Plus made the screen no larger, or minus no smaller', 'px wide'],
}

const MOVED = {
  title: 'The title of the panel',
  hide: 'The button to hide a part',
  approve: 'Approve',
  screen: 'The first screen (its size)',
  name: 'The name of the first screen',
  ask: 'The ask field',
  'take-back': 'Undo',
  'put-back': 'Redo',
  'width-390': 'The switch to the phone',
  'width-1440': 'The switch to the laptop',
  'see-all': 'See all',
  'zoom-out': 'The minus of the zoom',
  'zoom-fit': 'The number of the zoom',
  'zoom-in': 'The plus of the zoom',
  'state-default': 'As usual',
}

/** The sentence of a rule, and what its numbers are. */
export function toldAs(rule) {
  if (RULES[rule]) return RULES[rule]

  const [, key] = /^moved (.*)$/.exec(rule) ?? []

  if (!key) return [rule]

  const what = MOVED[key] ?? `"${key}"`

  return [`${what} jumps from the first view to this one`, 'px, first view to this']
}
