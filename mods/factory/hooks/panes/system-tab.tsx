/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { EngineInterface, RenderElement } from 'claude-code'

import type { Editing, SystemPart, View } from '../../types'
import {
  ENOUGH,
  coloursIn,
  hexOf,
  lengthIn,
  ratioText,
  resolved,
  shadowIn,
} from '../checks/token-colour'
import type { ColourToken } from '../checks/token-colour'
import { whyNot } from '../checks/token-value'
import { componentsIn } from '../docs/system'
import type { Component } from '../docs/system'
import { inOneLine, notesIn, parseTokens } from '../docs/tokens'
import type { Token } from '../docs/tokens'
import { oneLine, plain } from '../guide/unseen'
import { rowsOf, rowsWrapped } from './fold'
import { marked } from './parts'
import {
  MOST_BAR,
  bar,
  corner,
  letters,
  shadowed,
  swatch,
} from './samples'
import type { Sample } from './samples'
import { choice } from './screens-tab'
import type { PictureKit } from './screens-tab'
import { takeKeys } from './toggle'
import { look } from './view'

const PARTS: readonly { part: SystemPart; title: string }[] = [
  { part: 'colour', title: 'Colour' },
  { part: 'type', title: 'Type' },
  { part: 'space', title: 'Space' },
  { part: 'shape', title: 'Shape' },
  { part: 'components', title: 'Components' },
]

/** The groups of tokens that each part shows. */
const GROUPS: Record<SystemPart, readonly string[]> = {
  colour: ['color'],
  type: ['font', 'text'],
  space: ['space'],
  shape: ['radius', 'shadow', 'motion'],
  components: [],
}

const NO_TOKENS =
  'There are no tokens yet. Claude writes the colours, type and spacing first, then the screens.'
const NO_COMPONENTS =
  'No components are listed yet. To have them here, tell Claude: list the components in system.md'
const HOW_TO_EDIT = 'Press a value to change it'
const NOT_NOW = 'Values can be changed once Claude is done'
/** Only a colour for text has a ratio, and its sample says that it is one. */
const MEASURED = 'Aa: contrast of text'
const ENOUGH_FOR = `${ENOUGH}:1 or more is easy to read`
const STILL_CHECKING = 'Not set yet: still checking. Press Enter again soon.'
const ENTER_TO_SET = 'Press Enter to set this one.'
const NO_BG =
  'There is no --color-bg to measure colours on, so there are no ratios.'

/** The design system as its files have it now. */
export type System = {
  tokens: Token[]
  problems: string[]
  colours: ColourToken[]
  components: Component[]
  notes: Map<string, string> // what the file says a token is for
}

export async function readSystem(
  $: EngineInterface,
  home: string,
): Promise<System> {
  const read = (name: string) =>
    $.fs.read(`${home}/.factory/design/${name}`).catch(() => undefined)
  const css = await read('tokens.css')
  const { tokens, problems } = parseTokens(css ?? '')

  return {
    tokens,
    // That a file is not there yet is no mistake in it.
    problems: css === undefined ? [] : problems,
    colours: coloursIn(tokens),
    components: componentsIn((await read('system.md')) ?? ''),
    notes: notesIn(css ?? ''),
  }
}

const shortOf = ({ name, group }: Token) => name.slice(group.length + 3)

/**
 * What a colour comes to, in a few characters: its contrast, where it is one
 * that text is written in. A line or a surface has none to meet, and a low
 * figure beside it would read as a fault.
 */
const measured = ({ name, ratio, solid, isText }: ColourToken) =>
  name === 'bg' || !isText
    ? ''
    : ratio === undefined
      ? solid && !name.startsWith('on-')
        ? ''
        : 'not measured'
      : ratioText(ratio)

/** What a length comes to where its value does not say it. */
function inPixels({ value }: Token, tokens: Token[]): string {
  const length = lengthIn(value, tokens)

  return length === undefined || /^[\d.]+px$/i.test(value) || value === '0'
    ? ''
    : `= ${Number(length.toFixed(2))}px`
}

type Row = {
  token: Token
  note: string
  on?: string // what else than the background it is measured on
  isFailing?: boolean
  cell?: RenderElement // the sample on the terminal, in cells
  sample?: Sample
  isUnder?: boolean // the sample is below the row, for its size
}

type Group = { title: string; prefix: string; hint?: string; rows: Row[] }

const EIGHTHS = ['', '▏', '▎', '▍', '▌', '▋', '▊', '▉']

/** A bar in cells of 8 pixels, to an eighth of one. */
const cellsOf = (length: number) =>
  '█'.repeat(Math.floor(length / 8)) + EIGHTHS[Math.floor(length % 8)]!

type Seat = {
  isOpen: boolean // the design is still to be approved
  isChecking: boolean // a press is being carried out
  isChecked: boolean // the last one had the design checked
  rows: number // what there is of them for the tab, on a terminal
  isTerminal: boolean
  isShort: boolean
  columns: number
}

const SWATCH = 4

/** The rows of a part: each token with a sample of what it is. */
function groupsOf(
  { Text }: PictureKit,
  part: SystemPart,
  { tokens, colours }: System,
  { isTerminal, columns }: Seat,
): Group[] {
  const of = (group: string) => tokens.filter(token => token.group === group)
  const seen = (name: string, other: string) => {
    const solid = colours.find(each => each.name === name)?.solid

    return solid ? hexOf(solid) : other
  }
  const paper = { ink: seen('ink', seen('text', '#1b1b1a')), bg: seen('bg', '#ffffff') }

  switch (part) {
    case 'colour':
      return [
        {
          title: 'Colour',
          prefix: '--color-',
          rows: colours.map(each => {
            const { token, solid, ground, isText, fails } = each

            return {
              token,
              note: measured(each),
              ...(each.on !== undefined && each.on !== 'bg' && { on: each.on }),
              isFailing: fails,
              ...(isTerminal
                ? {
                    cell: !solid ? (
                      <Text dimColor>{' ?? '}</Text>
                    ) : isText && ground ? (
                      <Text
                        color={hexOf(solid) as never}
                        backgroundColor={hexOf(ground) as never}
                        weight="bold"
                      >
                        {' Aa '}
                      </Text>
                    ) : (
                      <Text backgroundColor={hexOf(solid) as never}>
                        {' '.repeat(SWATCH)}
                      </Text>
                    ),
                  }
                : { sample: swatch(each) }),
            }
          }),
        },
      ]
    case 'type': {
      const fonts = of('font')
      const body =
        fonts.find(({ name }) => /body|text|words|sans/.test(name)) ?? fonts[0]
      const family = (token: Token | undefined) =>
        (token && resolved(token.value, tokens)) ?? 'sans-serif'
      // As wide as the pane has it, in cells of about 8 pixels.
      const width = Math.min(Math.max(columns * 7, 240), 520)

      return [
        {
          title: 'Fonts',
          prefix: '--font-',
          hint: isTerminal ? undefined : 'as this device has them',
          rows: fonts.map(token => ({
            token,
            note: '',
            isUnder: true,
            ...(!isTerminal && {
              sample: letters(token.name, family(token), 24, paper, width),
            }),
          })),
        },
        {
          title: 'Sizes',
          prefix: '--text-',
          rows: of('text').map(token => ({
            token,
            note: inPixels(token, tokens),
            isUnder: true,
            ...(!isTerminal && {
              sample: letters(
                token.name,
                family(body),
                lengthIn(token.value, tokens) ?? NaN,
                paper,
                width,
              ),
            }),
          })),
        },
      ]
    }
    case 'space':
      return [
        {
          title: 'Spacing',
          prefix: '--space-',
          rows: of('space').map(token => {
            const length = lengthIn(token.value, tokens)
            const isBar =
              length !== undefined && length > 0 && length <= MOST_BAR
            // A short pane's columns are for the names and values.
            const isRoom = columns >= 50 + 20 || (length ?? 0) <= 64

            return {
              token,
              note: `${inPixels(token, tokens)}${isTerminal && isBar && isRoom ? `  ${cellsOf(length)}` : ''}`.trim(),
              ...(!isTerminal && isBar && { sample: bar(token.name, length) }),
            }
          }),
        },
      ]
    case 'shape':
      return [
        {
          title: 'Radius',
          prefix: '--radius-',
          rows: of('radius').map(token => {
            const value = (resolved(token.value, tokens) ?? '').trim()
            const share = /^(\d+(?:\.\d+)?)%$/.exec(value)?.[1]
            const radius =
              share === undefined
                ? lengthIn(value, tokens)
                : (Number(share) / 100) * 56

            return {
              token,
              note: inPixels(token, tokens),
              ...(!isTerminal &&
                radius !== undefined && { sample: corner(token.name, radius) }),
            }
          }),
        },
        {
          title: 'Shadow',
          prefix: '--shadow-',
          rows: of('shadow').map(token => {
            const layers = shadowIn(token.value, tokens)

            return {
              token,
              note: '',
              isUnder: true,
              ...(!isTerminal &&
                layers && {
                  sample: shadowed(token.name, layers, {
                    bg: paper.bg,
                    card: seen('surface', seen('raised', '#ffffff')),
                  }),
                }),
            }
          }),
        },
        {
          title: 'Motion',
          prefix: '--motion-',
          rows: of('motion').map(token => ({ token, note: '' })),
        },
      ]
    case 'components':
      return []
  }
}

const FAILS = '✗ fails AA'

/** The same in plain words too, where there is room. */
const FAILS_FOR = '✗ hard to read, fails AA'

/** Under this what is said of a colour stands in a row below its ratio. */
const NARROW = 54

/** What is said of a colour beside its ratio. */
const asideOf = ({ on, isFailing }: Row, fails: string) =>
  [on && `on ${on}`, isFailing && fails].filter(Boolean).join('  ')

/** The most columns a name takes, before it is cut. */
const nameWidth = (rows: Row[], { columns, isTerminal }: Seat) =>
  Math.min(
    // Letters of a face that is not of one width may take more than a cell.
    Math.max(...rows.map(({ token }) => shortOf(token).length)) +
      (isTerminal ? 0 : 2),
    columns < NARROW ? 13 : columns < 90 ? 20 : 30,
  )

/** What stands in the open field, where the person changed it since. */
let typed: { name: string; text: string } | undefined

/** With no more rows than these a terminal has none that counts the rest. */
export const FEWEST = 2

const fieldKey = ({ fields = 0 }: Pick<View, 'fields'>) => `token-${fields}`

/** Why what was typed is in its field still; undefined where it was not sent. */
function whyIn(
  { why, isHeld }: Editing,
  { isChecking, isChecked }: Seat,
): string | undefined {
  if (!isHeld) return why
  if (isChecking) return STILL_CHECKING

  return isChecked ? `Checked. ${ENTER_TO_SET}` : ENTER_TO_SET
}

/** Leaves what was typed in the field, with the reason it was not taken. */
async function stay(
  $: EngineInterface,
  { name, value }: Token,
  text: string,
  why: Pick<Editing, 'why' | 'isHeld'>,
): Promise<void> {
  const view = await look($, { editing: { name, text, at: value, ...why } })

  await takeKeys($, 'studio', fieldKey(view))
}

const wasSent = ({ why, isHeld }: Editing) => why !== undefined || isHeld === true

/** Has the one value typed, or closes the field. */
async function onSent(
  $: EngineInterface,
  token: Token,
  text: string,
  editing: Editing,
  tokens: Token[],
  edit: (token: Token, value: string) => Promise<boolean>,
): Promise<void> {
  const value = text.trim()

  // Left as it was opened, or as the token is by now: nothing is to change.
  if (
    value === inOneLine(token.value) ||
    (text === editing.text && !wasSent(editing) && typed === undefined)
  ) {
    return leave($, token)
  }

  const why = whyNot(token, value, tokens)

  if (why !== undefined) return stay($, token, text, { why })
  if (!(await edit(token, value))) {
    return stay($, token, text, { isHeld: true })
  }

  await leave($, token)
}

/** Opens the field of one token, and puts the keys there. */
async function open($: EngineInterface, { name, value }: Token): Promise<void> {
  typed = undefined
  const view = await look($, {
    editing: { name, text: inOneLine(value), at: value },
  })

  await takeKeys($, 'studio', fieldKey(view))
}

/** Closes the field, and puts the keys on the value it was of. */
async function leave($: EngineInterface, { name }: Token): Promise<void> {
  typed = undefined
  await look($, { editing: null })
  await takeKeys($, 'studio', `value-${name}`)
}

/** Has the value just changed in sight, where the person looks at it still. */
export async function showValue(
  $: EngineInterface,
  name: string,
): Promise<void> {
  const { value: view } = await $.state.get({ plugin: 'factory', key: 'view' })

  if (view?.tab !== 'system' || view.editing) return

  await $.ui
    .scroll({ in: 'studio', to: { key: `value-${name}` } })
    .catch(() => undefined)
}

const partOf = ({ part }: View): SystemPart => part ?? 'colour'

const PART_GAP = 1

/** How many there are of what the part shows, where few of them are in sight. */
export function countIn({ tokens, components }: System, view: View): string {
  const part = partOf(view)
  const groups = GROUPS[part]
  const count =
    part === 'components'
      ? components.length
      : tokens.filter(({ group }) => groups.includes(group)).length

  return `↕ ${count} in all`
}

/**
 * The parts of the system to look at, one of them at a time; `count` stands
 * beside them where there is room.
 */
export function partsRow(
  $: EngineInterface,
  kit: PictureKit,
  view: View,
  count?: string,
) {
  const { Box, Text } = kit

  if (count !== undefined) {
    return (
      <Box justifyContent="space-between" columnGap={2}>
        {partsRow($, kit, view)}
        <Box flexShrink={0}>
          <Text dimColor>{count}</Text>
        </Box>
      </Box>
    )
  }

  return (
    <Box columnGap={PART_GAP} flexWrap="wrap">
      {PARTS.map(({ part, title }) =>
        choice(kit, `part-${part}`, title, part === partOf(view), () =>
          look($, { part }),
        ),
      )}
    </Box>
  )
}

export const rowsOfParts = (columns: number, count = '') =>
  rowsWrapped(
    PARTS.map(({ title }) => title.length + 2),
    columns - (count === '' ? 0 : count.length + 2),
    PART_GAP,
  )

/**
 * The design system: every token with its value and what it looks like, and the
 * components that are made of them. `edit` is there where a value can be
 * changed now; the value is then what is pressed to change it.
 */
export function systemTab(
  $: EngineInterface,
  kit: PictureKit,
  system: System,
  view: View,
  seat: Seat,
  edit?: (token: Token, value: string) => Promise<boolean>,
): { drawn: RenderElement; rows: number } {
  const { Box, Text, Button, Input, Svg } = kit
  const { isOpen, isTerminal, isShort, columns } = seat
  const part = partOf(view)
  const air = isShort ? 0 : 1
  let rows = 0

  const trouble = system.problems.map(problem => oneLine(problem, 200))
  const said = trouble.length > 0 && (
    <Box flexDirection="column">
      {marked(kit, <Text>tokens.css can’t all be read:</Text>)}
      {trouble.slice(0, 3).map(text => (
        <Text>{text}</Text>
      ))}
      {trouble.length > 3 && (
        <Text dimColor>{`and ${trouble.length - 3} more`}</Text>
      )}
    </Box>
  )

  if (said) {
    rows +=
      1 +
      air +
      trouble.slice(0, 3).reduce((sum, text) => sum + rowsOf(text, columns), 0) +
      (trouble.length > 3 ? 1 : 0)
  }

  if (part === 'components') {
    const { components } = system

    if (components.length === 0) {
      return {
        rows: rows + rowsOf(NO_COMPONENTS, columns),
        drawn: (
          <Box flexDirection="column" rowGap={air}>
            {said}
            <Text dimColor>{NO_COMPONENTS}</Text>
          </Box>
        ),
      }
    }

    const drawn = components.map(({ name, what, states }) => {
      rows +=
        1 +
        (what ? rowsOf(what, columns - 2) : 0) +
        (states ? rowsOf(`States: ${states}`, columns - 2) : 0) +
        air

      return (
        <Box flexDirection="column">
          <Text weight="bold">{plain(name)}</Text>
          {(what !== '' || states !== '') && (
            <Box flexDirection="column" paddingLeft={2}>
              {what !== '' && <Text>{plain(what)}</Text>}
              {states !== '' && (
                <Text dimColor>{`States: ${plain(states)}`}</Text>
              )}
            </Box>
          )}
        </Box>
      )
    })

    return {
      rows,
      drawn: (
        <Box flexDirection="column" rowGap={air}>
          {said}
          {drawn}
        </Box>
      ),
    }
  }

  if (system.tokens.length === 0) {
    return {
      rows: rows + rowsOf(NO_TOKENS, columns),
      drawn: (
        <Box flexDirection="column" rowGap={air}>
          {said}
          {!said && <Text dimColor>{NO_TOKENS}</Text>}
        </Box>
      ),
    }
  }

  const groups = groupsOf(kit, part, system, seat).filter(
    group => group.rows.length > 0,
  )
  const canEdit = edit !== undefined && Input !== undefined
  const lead = part === 'colour' ? (isTerminal ? SWATCH + 2 : 8) : 0
  const isNarrow = columns < NARROW

  /** The columns, the same all the way down a group. */
  const columnsOf = (all: Row[]) => {
    const names = nameWidth(all, seat)
    const roomWith = (fails: string) => {
      const noted = Math.max(
        0,
        ...all.map(row => {
          const aside = isNarrow ? '' : asideOf(row, fails)

          return row.note === '' && aside === ''
            ? 0
            : row.note.length + 2 + (aside ? aside.length + 2 : 0)
        }),
      )

      return columns - lead - names - 2 - noted
    }
    const longest = Math.max(
      0,
      ...all.map(({ token }) => inOneLine(token.value).length),
    )
    const wanted = Math.min(longest, 24)
    // As if one of them failed, for the words to be the same in every row.
    const fails =
      isNarrow || roomWith(FAILS_FOR) >= wanted ? FAILS_FOR : FAILS
    const room = Math.max(8, roomWith(fails))

    return {
      fails,
      names,
      values: Math.min(room, longest + (isTerminal ? 0 : 2)),
      // Of a value that nothing stands beside.
      most: Math.max(8, columns - lead - names - 2),
    }
  }

  const valueOf = (token: Token, most: number, isLast: boolean) =>
    canEdit ? (
      <Button
        key={`value-${token.name}`}
        plain
        label={oneLine(inOneLine(token.value), most)}
        onPress={() => open($, token)}
      />
    ) : (
      // Where no press shows all of a value, it is all there.
      <Text wrap={isLast ? 'wrap' : 'end'}>
        {oneLine(inOneLine(token.value), isLast ? 500 : most)}
      </Text>
    )

  const editing = canEdit ? view.editing : undefined

  const rowOf = (
    row: Row,
    { fails, names, values, most }: ReturnType<typeof columnsOf>,
  ) => {
    const { token, note, isFailing, cell, sample, isUnder } = row
    const drawing = sample && Svg && (
      <Box flexShrink={0}>
        <Svg {...sample} />
      </Box>
    )

    if (editing?.name === token.name && Input) {
      const value = inOneLine(token.value)
      const isMoved = token.value !== editing.at
      // Not theirs to undo by an Enter: only what they typed stays.
      const isTyped =
        wasSent(editing) ||
        (typed?.name === token.name && typed.text !== editing.text)
      const text = isMoved && !isTyped ? value : editing.text
      const it = isMoved
        ? `It changed meanwhile and is ${oneLine(value, 60)} now`
        : `It is ${oneLine(value, 60)}`
      const reason = whyIn(editing, seat)
      // Few rows scroll no further than to the field, which has the keys, and
      // Cancel is to be in sight below it: so the reason stands beside that,
      // without the value, unless there is more to be said there.
      const isAside = isShort && !(isMoved && isTyped)
      const whyDrawn = (
        <Text wrap={isShort ? 'end' : 'wrap'}>
          {(isAside ? reason?.replace(/^“.*” is not /s, 'Not ') : reason) ?? ''}
        </Text>
      )
      const why =
        reason !== undefined &&
        // That it can be set now is nothing to be warned of.
        (editing.isHeld && !seat.isChecking ? whyDrawn : marked(kit, whyDrawn))

      rows +=
        2 +
        (!reason || isAside ? 0 : isShort ? 1 : rowsOf(reason, columns - 2))

      return (
        <Box flexDirection="column">
          {isShort && !isAside && why}
          <Input
            key={fieldKey(view)}
            label={token.name}
            value={text}
            submitLabel="set"
            autoFocus
            onInput={(now: string) => {
              typed = { name: token.name, text: now }
            }}
            onSubmit={(now: string) =>
              onSent($, token, now, { ...editing, text }, system.tokens, edit!)
            }
          />
          {!isShort && why}
          <Box columnGap={2}>
            <Button
              key="cancel"
              plain
              label="Cancel"
              onPress={() => leave($, token)}
            />
            {isAside && why ? (
              why
            ) : isMoved && isTyped ? (
              marked(kit, <Text wrap="end">{it}</Text>)
            ) : (
              <Text dimColor wrap="end">{it}</Text>
            )}
          </Box>
        </Box>
      )
    }

    // What says nothing in a column leaves its room to the value.
    const isLast = note === '' && (isUnder || !drawing)
    const aside = asideOf(row, fails)
    const isBelow = isNarrow && aside !== ''

    rows += isLast && !canEdit ? rowsOf(inOneLine(token.value), most) : 1
    if (isBelow) rows++

    const asideDrawn = aside !== '' && (
      <Box columnGap={2} flexShrink={0} {...(isBelow && { paddingLeft: lead })}>
        {row.on !== undefined && <Text dimColor>{`on ${row.on}`}</Text>}
        {isFailing && (
          <Text color="error" weight="bold">
            {fails}
          </Text>
        )}
      </Box>
    )

    const line = (
      <Box columnGap={2} alignItems="center">
        {cell !== undefined && (
          <Box flexShrink={0} width={SWATCH}>
            {cell}
          </Box>
        )}
        {!isUnder && part === 'colour' && drawing}
        <Box flexShrink={0} width={names}>
          <Text wrap="end">{shortOf(token)}</Text>
        </Box>
        <Box flexShrink={isLast ? 1 : 0} {...(!isLast && { width: values })}>
          {valueOf(token, isLast ? most : values, isLast)}
        </Box>
        {note !== '' && (
          <Box flexShrink={isFailing ? 0 : 1}>
            <Text dimColor={!isFailing} wrap="end">
              {note}
            </Text>
          </Box>
        )}
        {!isBelow && asideDrawn}
        {!isUnder && part !== 'colour' && drawing}
      </Box>
    )

    return isUnder && drawing ? (
      <Box flexDirection="column" rowGap={1}>
        {line}
        {drawing}
      </Box>
    ) : isBelow ? (
      <Box flexDirection="column">
        {line}
        {asideDrawn}
      </Box>
    ) : (
      line
    )
  }

  const isMeasured =
    part === 'colour' &&
    system.colours.some(({ ratio, isText }) => isText && ratio !== undefined)
  // It stays where it is while a value is checked, for no row to jump; with an
  // answer in the fewest rows the values themselves go first.
  // An open field has a row more than a value, its Cancel.
  const hasTop = !isShort || seat.rows > (editing ? FEWEST + 1 : FEWEST)
  const first = isOpen && hasTop ? [canEdit ? HOW_TO_EDIT : NOT_NOW] : []
  const isExplained = isMeasured && hasTop
  const whole = [...first, ...(isExplained ? [MEASURED] : [])].join(' · ')
  // Too long for a phone: what is measured then goes before its limit.
  const top = whole.length <= columns ? whole : first.join('')
  const limit = top === whole ? ENOUGH_FOR : `Contrast: ${ENOUGH_FOR}`
  const isInTop = top.length + 3 + ENOUGH_FOR.length <= columns
  const explained = isExplained && !isInTop

  rows += (top === '' ? 0 : 1 + air) + (explained ? 1 : 0)

  const isBare =
    part === 'colour' && !system.colours.some(({ name }) => name === 'bg')
  const drawn = groups.map(group => {
    const widths = columnsOf(group.rows)
    // In few rows the choice above says it, where there is only one.
    const hasTitle = !isShort || groups.length > 1

    rows += (hasTitle ? 1 : 0) + air

    return (
      <Box flexDirection="column" rowGap={isTerminal ? 0 : 1}>
        {hasTitle && (
          <Box columnGap={2}>
            <Text weight="bold">{group.title}</Text>
            <Text dimColor wrap="end">
              {[`${group.prefix}*`, group.hint].filter(Boolean).join(' · ')}
            </Text>
          </Box>
        )}
        {group.rows.map(row => rowOf(row, widths))}
      </Box>
    )
  })

  return {
    rows,
    drawn: (
      <Box flexDirection="column" rowGap={air}>
        {said}
        {top !== '' && (
          <Box flexDirection="column">
            <Text dimColor wrap="end">
              {isMeasured && isInTop ? `${top} · ${ENOUGH_FOR}` : top}
            </Text>
            {explained && !isShort && <Text dimColor>{limit}</Text>}
          </Box>
        )}
        {isBare && marked(kit, <Text>{NO_BG}</Text>)}
        {drawn}
        {drawn.length === 0 && (
          <Text dimColor>The design has no tokens of this kind.</Text>
        )}
        {explained && isShort && <Text dimColor>{limit}</Text>}
      </Box>
    ),
  }
}

/** All of it in words, for where no pane can be shown. */
export function systemInText({
  tokens,
  problems,
  colours,
  components,
}: System): string {
  if (tokens.length === 0 && problems.length === 0) return NO_TOKENS

  const notes = new Map(
    colours.map(each => {
      const { token, ratio, on, fails, isText } = each

      return [
        token.name,
        ratio === undefined || !isText
          ? ''
          : ` (${ratioText(ratio)} on --color-${on}${fails ? ', hard to read, fails AA' : ''})`,
      ]
    }),
  )

  return [
    'The design system:',
    ...tokens.map(
      ({ name, value }) =>
        `${name}: ${oneLine(value, 200)}${notes.get(name) ?? ''}`,
    ),
    ...problems.map(problem => `Can’t be read: ${oneLine(problem, 200)}`),
    '',
    components.length > 0 ? 'Components:' : `Components: ${NO_COMPONENTS}`,
    ...components.map(({ name, what, states }) =>
      plain(
        `${name}${what && `: ${what}`}${states && ` (states: ${states})`}`,
      ),
    ),
  ].join('\n')
}
