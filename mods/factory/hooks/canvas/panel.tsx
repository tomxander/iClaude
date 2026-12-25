/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { EngineInterface, RenderElement } from 'claude-code'

import type { Outcome, Piece, PieceStyle, SystemPart } from '../../types'
import { parseColour } from '../checks/colour'
import type { Rgb } from '../checks/colour'
import { ENOUGH, hexOf, lengthIn } from '../checks/token-colour'
import type { ColourToken } from '../checks/token-colour'
import { inOneLine } from '../docs/tokens'
import type { Token } from '../docs/tokens'
import { oneLine } from '../guide/unseen'
import { editDesign, tokensFor } from '../line/studio-edit'
import { placeOf } from '../line/place'
import { press } from '../panes/press'
import { look } from '../panes/view'
import { ENDS, dot, icon, swatch } from './drawn'
import { showNow, showUnsure } from './gather'
import type { Studio, Trouble } from './gather'
import { AREAS, inWords, nameOf, px, titleOf } from './names'
import { chips, heading, line, setting, tool } from './parts'
import type { Choice, Kit } from './parts'
import { shadesOf } from './shades'

/** Says why a change was not made, or what came with it; one made is seen. */
export function tell(
  $: EngineInterface,
  { is, text, isWarning }: Outcome,
): void {
  if (is === 'failed' || isWarning) {
    $.ui.toast(text)
  }
}

/** Has a setting's choices opened, or closed where they are open. */
function open($: EngineInterface, { view }: Studio, id: string) {
  return look($, { open: view.open === id ? null : id })
}

/** The same for what can be changed: where that can't be now, it says why. */
function openToChange($: EngineInterface, studio: Studio, id: string) {
  if (studio.mayEdit) return open($, studio, id)
  $.ui.toast(studio.notNow)

  return undefined
}

/** The choices that are open, which are none where nothing can be changed. */
const openIn = ({ view, mayEdit }: Studio) => (mayEdit ? view.open : null)

/** What a setting is called in a `style`, to know those set by hand. */
const PROPERTY = {
  fill: /(?:^|;)\s*background/,
  ink: /(?:^|;)\s*color/,
  size: /(?:^|;)\s*font-size/,
  weight: /(?:^|;)\s*font-weight/,
  align: /(?:^|;)\s*text-align/,
  padding: /(?:^|;)\s*padding/,
  gap: /(?:^|;)\s*gap/,
  radius: /(?:^|;)\s*border-radius/,
}

const hexOfCss = (css: string): string | undefined => {
  const colour = parseColour(css)

  return colour && colour.alpha > 0 ? hexOf(colour.rgb) : undefined
}

/** Colours as dots, eight to a row, as many rows as they take. */
function palette(
  { Box, Button, Svg }: Kit,
  of: string,
  all: { id: string; name: string; colour: string; isOn: boolean; set: () => unknown }[],
): RenderElement {
  const rows = Array.from({ length: Math.ceil(all.length / 8) }, (_, at) =>
    all.slice(at * 8, at * 8 + 8),
  )

  return (
    <Box flexDirection="column" width="100%" paddingBottom={0.5}>
      {rows.map(row => (
        <Box width="100%" justifyContent="space-between">
          {row.map(({ id, name, colour, isOn, set }) => (
            <Button
              key={`${of}-${id}`}
              plain
              label={`${name}${isOn ? ', chosen' : ''}`}
              onPress={() => void set()}
            >
              <Svg
                source={swatch(colour, isOn)}
                alt={name}
                width={20}
                height={24}
              />
            </Button>
          ))}
          {/* As many places in each row, for them to stand under each other. */}
          {Array.from({ length: rows.length > 1 ? 8 - row.length : 0 }, () => (
            <Svg source={icon('minus', true, 20).replace(/<g.*<\/g>/, '')} alt="" width={20} height={24} />
          ))}
        </Box>
      ))}
    </Box>
  )
}

/** In place of a value that the next picture tells. */
const COMING = '…'

/** What a token's value is as a length, for those that are one. */
const lengths = (all: Token[], kind: 'size' | 'space' | 'corner') =>
  tokensFor(kind, all)
    .flatMap(token => {
      const length = lengthIn(token.value, all)

      return length === undefined ? [] : [{ token, length }]
    })
    .toSorted((one, other) => one.length - other.length)

/** The settings of the part that is picked: only what it has. */
function pieceSettings(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement {
  const { Box, Text, Input } = kit
  const { view, system, like, seen, mayEdit, isUnsure } = studio
  const piece = studio.piece!
  const screen = studio.screen!
  const isOne = view.isOne === true || like.parts < 2
  const target = {
    folder: 'screens' as const,
    name: screen,
    at: piece.at,
    tag: piece.tag,
    isAlike: !isOne,
  }
  const now = openIn(studio)
  /** Makes the change; `shown` is what the part is then, for all to see. */
  const edit = async (change: PieceStyle, shown: Partial<Piece> = {}) => {
    if (!mayEdit) return $.ui.toast(studio.notNow)

    const came = await editDesign($, await placeOf($), seen, {
      do: 'style',
      ...target,
      style: change,
    })
    tell($, came)
    if (came.is === 'done') {
      // What it was before is not known here.
      if (Object.values(change).includes(null)) await showUnsure($)
      else await showNow($, shown)
    }
  }
  const say = async (to: string) => {
    if (to.trim() === '' || to.trim() === piece.words) return
    if (!mayEdit) return $.ui.toast(studio.notNow)

    const came = await editDesign($, await placeOf($), seen, {
      do: 'words',
      ...target,
      from: piece.words!,
      to: to.trim(),
    })
    tell($, came)
    if (came.is === 'done') await showNow($, { words: to.trim() })
  }
  /** Takes back what was set by hand, however long ago that was. */
  const asItWas = (id: keyof typeof PROPERTY): Choice[] =>
    PROPERTY[id].test(studio.byHand)
      ? [
          {
            id: 'as-it-was',
            label: 'As it was',
            isOn: false,
            set: () => edit({ [id]: null }),
          },
        ]
      : []

  const colour = (id: 'fill' | 'ink', name: string, css: string) => {
    const hex = hexOfCss(css)
    // Of two names for one colour, the one that is meant for this.
    const fits = ({ isText }: ColourToken) => isText === (id === 'ink')
    const own = system.colours.filter(({ solid }) => solid)
    const same = own.filter(({ solid }) => hexOf(solid as Rgb) === hex)
    const found = same.find(fits) ?? same[0]
    // Two names for one colour are one choice.
    const all = own.filter((each, at) => {
      const its = hexOf(each.solid as Rgb)

      return its === hex
        ? each === found
        : own.findIndex(
            one => fits(one) === fits(each) && hexOf(one.solid as Rgb) === its,
          ) === at &&
            (fits(each) ||
              !own.some(one => fits(one) && hexOf(one.solid as Rgb) === its))
    })

    if (all.length === 0) return false

    return setting(
      kit,
      {
        id,
        name,
        // A name for text says nothing of a fill.
        value: isUnsure ? COMING : found && fits(found) ? nameOf(found.token) : (hex?.toUpperCase() ?? 'None'),
        end: (
          <kit.Svg source={dot(isUnsure ? '#80808000' : (hex ?? '#80808000'))} alt="" width={17} height={24} />
        ),
        isOpen: now === id,
        toggle: () => openToChange($, studio, id),
      },
      now === id && (
        <Box flexDirection="column" width="100%">
          {palette(
            kit,
            id,
            all.map(each => ({
              id: each.name,
              name: nameOf(each.token),
              colour: hexOf(each.solid as Rgb),
              isOn: !isUnsure && each === found,
              set: () =>
                edit(
                  { [id]: each.token.name },
                  { [id]: hexOf(each.solid as Rgb) },
                ),
            })),
          )}
          {asItWas(id).length > 0 && chips(kit, id, asItWas(id))}
        </Box>
      ),
    )
  }
  const length = (
    id: 'size' | 'padding' | 'gap' | 'radius',
    name: string,
    kind: 'size' | 'space' | 'corner',
    is: number,
    value = px(is),
  ) => {
    const seenLengths = new Set<number>()
    const all = lengths(system.tokens, kind).filter(({ length: each }) => {
      // Two names for one length are one choice.
      if (seenLengths.has(each) || each > 200) return false
      seenLengths.add(each)

      return true
    })

    return setting(
      kit,
      {
        id,
        name,
        value: isUnsure ? COMING : value,
        isOpen: now === id,
        toggle: () => openToChange($, studio, id),
      },
      chips(kit, id, [
        ...all.map(({ token, length: each }) => ({
          id: token.name,
          label: String(Math.round(each * 10) / 10),
          isOn: !isUnsure && Math.abs(each - is) < 0.5,
          set: () =>
            edit(
              { [id]: token.name },
              { [id]: id === 'padding' ? [each, each, each, each] : each },
            ),
        })),
        ...asItWas(id),
      ]),
    )
  }
  const oneOf = <T extends string | number>(
    id: 'weight' | 'align',
    name: string,
    all: [T, string][],
    is: T,
  ) =>
    setting(
      kit,
      {
        id,
        name,
        value: isUnsure
          ? COMING
          : (all.find(([value]) => value === is)?.[1] ?? String(is)),
        isOpen: now === id,
        toggle: () => openToChange($, studio, id),
      },
      chips(kit, id, [
        ...all.map(([value, label]) => ({
          id: String(value),
          label,
          isOn: !isUnsure && value === is,
          set: () => edit({ [id]: value }, { [id]: value }),
        })),
        ...asItWas(id),
      ]),
    )
  const padding = piece.padding
  const isEven = padding?.every(each => Math.abs(each - padding[0]) < 0.5)
  const isHidden = piece.isHidden === true

  return (
    <Box flexDirection="column">
      {heading(
        kit,
        piece.name,
        isHidden
          ? `${piece.kind}, hidden`
          : `${piece.kind}, ${Math.round(piece.w)} × ${Math.round(piece.h)}`,
        tool(
          kit,
          'done',
          'close',
          'Stop changing this part',
          true,
          () => look($, { piece: null, open: null }),
          ENDS.close,
        ),
      )}
      {piece.words !== undefined && !isHidden && (
        <Box flexDirection="column" width="100%" paddingBottom={0.5}>
          <Input
            key={`words-${piece.at}-${piece.words}`}
            value={piece.words}
            submitLabel="change"
            onSubmit={text => void say(text)}
          />
        </Box>
      )}
      {piece.words === undefined && !isHidden && /^(Button|Link)$/.test(piece.kind) && (
        <Box width="100%" paddingBottom={0.5}>
          <Text size="footnote" dimColor>
            To change its words, ask Claude below.
          </Text>
        </Box>
      )}
      {like.parts > 1 &&
        setting(
          kit,
          {
            id: 'reach',
            name: 'Applies to',
            value: isOne
              ? 'Only this'
              : `All ${like.parts} alike`,
            isOpen: now === 'reach',
            toggle: () => openToChange($, studio, 'reach'),
          },
          chips(kit, 'reach', [
            {
              id: 'all',
              label:
                like.screens > 1
                  ? `All ${like.parts}, on ${like.screens} screens`
                  : `All ${like.parts} alike`,
              isOn: !isOne,
              set: () => look($, { isOne: false }),
            },
            {
              id: 'one',
              label: 'Only this',
              isOn: isOne,
              set: () => look($, { isOne: true }),
            },
          ]),
        )}
      {!isHidden && piece.fill !== undefined && colour('fill', 'Fill', piece.fill)}
      {!isHidden && piece.ink !== undefined && colour('ink', 'Text', piece.ink)}
      {!isHidden &&
        piece.size !== undefined &&
        length('size', 'Text size', 'size', piece.size)}
      {!isHidden &&
        piece.weight !== undefined &&
        oneOf(
          'weight',
          'Weight',
          [
            [400, 'Regular'],
            [600, 'Medium'],
            [700, 'Bold'],
          ],
          piece.weight >= 700 ? 700 : piece.weight >= 500 ? 600 : 400,
        )}
      {!isHidden &&
        piece.align !== undefined &&
        oneOf(
          'align',
          'Align',
          [
            ['left', 'Left'],
            ['center', 'Centre'],
            ['right', 'Right'],
          ],
          piece.align,
        )}
      {!isHidden &&
        padding !== undefined &&
        length(
          'padding',
          'Space inside',
          'space',
          isEven ? padding[0] : -1,
          isEven ? px(padding[0]) : 'Mixed',
        )}
      {!isHidden &&
        piece.gap !== undefined &&
        length('gap', 'Space between', 'space', piece.gap)}
      {!isHidden &&
        piece.radius !== undefined &&
        length('radius', 'Corners', 'corner', piece.radius)}
      {line(
        kit,
        <Text>{isHidden ? 'Hidden' : 'Shown'}</Text>,
        tool(
          kit,
          'hide',
          isHidden ? 'hidden' : 'shown',
          isHidden ? 'Show' : 'Hide',
          true,
          // Whether it is hidden is read from its file.
          () => edit({ isHidden: !isHidden }),
          ENDS.shown,
        ),
      )}
    </Box>
  )
}

const PARTS: [Exclude<SystemPart, 'components'>, string][] = [
  ['colour', 'Colours'],
  ['type', 'Text sizes'],
  ['space', 'Spaces'],
  ['shape', 'Corners'],
]

const GROUPS = { type: 'text', space: 'space', shape: 'radius' } as const

/** The values of a group that are shown before the rest are asked for. */
const MOST_VALUES = 8

/** The values of the app itself, which every screen reads. */
function appSettings(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement {
  const { Box, Text, Button, Input, Svg } = kit
  const { view, system, seen, mayEdit } = studio
  const now = openIn(studio)
  const part =
    view.part === undefined || view.part === 'components' ? 'colour' : view.part
  const set = async ({ name, value }: Token, to: string) => {
    if (to.trim() === '' || to.trim() === value) return
    if (!mayEdit) return $.ui.toast(studio.notNow)

    const came = await editDesign($, await placeOf($), seen, {
      do: 'token',
      name,
      from: value,
      to: to.trim(),
    })
    tell($, came)
  }
  const typed = (token: Token) => (
    <Box flexDirection="column" width="100%" paddingBottom={0.5}>
      <Input
        key={`value-${token.name}-${token.value}`}
        value={inOneLine(token.value)}
        submitLabel="set"
        onSubmit={text => void set(token, text)}
      />
    </Box>
  )
  const isAll = view.isMore === true
  let rest = 0
  /** The first of a long list, and all of it once that is asked for. */
  const some = <T,>(all: T[], isFirst: (one: T) => boolean = () => true): T[] => {
    const first = all.filter(isFirst).slice(0, MOST_VALUES)

    rest = all.length - first.length

    return isAll || rest < 2 ? all : first.length > 0 ? first : all
  }
  // What text on a colour is written in comes after the colours there are.
  const sorted = system.colours.toSorted(
    (one, other) =>
      Number(one.name.startsWith('on-')) - Number(other.name.startsWith('on-')),
  )
  const colours = part !== 'colour' ? [] : some(sorted).map(({ token, solid, isText, ratio, fails }) => {
    const id = token.name
    const isOpen = now === id

    if (!solid) {
      return setting(
        kit,
        {
          id,
          name: nameOf(token),
          value: '',
          isMinor: true,
          isOpen,
          toggle: () => openToChange($, studio, id),
        },
        typed(token),
      )
    }

    const hex = hexOf(solid)
    const { tones, hues } = isOpen ? shadesOf(solid) : { tones: [], hues: [] }

    return setting(
      kit,
      {
        id,
        name: nameOf(token),
        value: hex.toUpperCase(),
        end: <kit.Svg source={dot(hex)} alt="" width={17} height={24} />,
        isMinor: true,
        isOpen,
        toggle: () => openToChange($, studio, id),
      },
      isOpen && (
        <Box flexDirection="column">
          {palette(
            kit,
            id,
            [...tones, ...hues].map((colour, at) => ({
              id: String(at),
              name: colour,
              colour,
              // It stands in both rows, and is marked where it has its place.
              isOn: colour === hex && at < tones.length,
              set: () => set(token, colour),
            })),
          )}
          {typed(token)}
          {isText && ratio !== undefined && (
            <Box width="100%" paddingBottom={0.5}>
              <Text size="footnote" dimColor>
                {fails
                  ? `Hard to read: ${ratio.toFixed(1)} to 1, it needs ${ENOUGH}`
                  : `Easy to read: ${ratio.toFixed(1)} to 1`}
              </Text>
            </Box>
          )}
        </Box>
      ),
    )
  })
  const measures =
    part === 'colour'
      ? []
      : some(
          system.tokens.filter(({ group }) => group === GROUPS[part]),
          // The steps come first; what else is one length says little to most.
          token => part !== 'space' || /^\d+$/.test(nameOf(token)),
        ).map(token => {
            const length = lengthIn(token.value, system.tokens)

            return setting(
              kit,
              {
                id: token.name,
                name: part === 'space' && /^\d+$/.test(nameOf(token)) ? `Step ${nameOf(token)}` : nameOf(token),
                value:
                  length === undefined
                    ? oneLine(inOneLine(token.value), 14)
                    : px(length),
                isMinor: true,
                isOpen: now === token.name,
                toggle: () => openToChange($, studio, token.name),
              },
              typed(token),
            )
          })

  return (
    <Box flexDirection="column">
      {heading(kit, 'The app', 'Used on every screen')}
      {PARTS.map(([id, label]) => (
        <Box flexDirection="column">
          <Button
            key={`part-${id}`}
            plain
            label={`${label}${id === part ? ', open' : ''}`}
            onPress={() => void look($, { part: id, open: null })}
          >
            {line(
              kit,
              <Text weight="medium">{label}</Text>,
              <Svg
                source={icon(id === part ? 'down' : 'go', false, ENDS.go)}
                alt=""
                width={ENDS.go}
                height={28}
              />,
            )}
          </Button>
          {id === part && (
            <Box flexDirection="column" paddingBottom={0.5}>
              {part === 'colour' ? colours : measures}
              {rest > 1 && (
                <Button
                  key="more-values"
                  plain
                  label={isAll ? 'Fewer' : `${rest} more`}
                  onPress={() => void look($, { isMore: !isAll })}
                >
                  {line(
                    kit,
                    <Text dimColor>{isAll ? 'Fewer' : `${rest} more`}</Text>,
                    false,
                  )}
                </Button>
              )}
            </Box>
          )}
        </Box>
      ))}
    </Box>
  )
}

const STATES = {
  default: 'As usual',
  empty: 'Empty',
  loading: 'Loading',
  error: 'Error',
} as const

/** On what the screens are looked at. */
function sizeSetting(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement {
  const { view } = studio

  return setting(
    kit,
    {
      id: 'width',
      name: 'Size',
      value: view.width === 390 ? 'Phone' : 'Laptop',
      isOpen: view.open === 'width',
      toggle: () => open($, studio, 'width'),
    },
    chips(
      kit,
      'width',
      (
        [
          [390, 'Phone'],
          [1440, 'Laptop'],
        ] as const
      ).map(([width, label]) => ({
        id: String(width),
        label,
        isOn: view.width === width,
        set: () => look($, { width }),
      })),
    ),
  )
}

/** Which of its looks a screen has on show, where it has more than one. */
function stateSetting(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement | false {
  const { view, state, states } = studio

  return (
    states.length > 1 &&
    setting(
      kit,
      {
        id: 'state',
        name: 'Shows',
        value: STATES[state],
        isOpen: view.open === 'state',
        toggle: () => open($, studio, 'state'),
      },
      chips(
        kit,
        'state',
        states.map(each => ({
          id: each,
          label: STATES[each],
          isOn: each === state,
          set: () => look($, { state: each }),
        })),
      ),
    )
  )
}

/** How the screen on show is looked at. */
function screenSettings(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement {
  const { Box } = kit
  const { screen, isOpen } = studio

  return (
    <Box flexDirection="column" paddingBottom={1}>
      {heading(
        kit,
        inWords(screen ?? 'Screens'),
        isOpen ? 'Press a part of it to change it' : 'Press a part of it to look at it',
      )}
      {sizeSetting($, kit, studio)}
      {stateSetting($, kit, studio)}
    </Box>
  )
}

/** The jobs of the app, and the steps of the one that is walked. */
function previewPanel(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement {
  const { Box, Text, Button } = kit
  const { job, jobs, step, view, has } = studio

  if (!job) {
    return heading(kit, 'Preview', 'There are no steps to walk through yet')
  }

  const next = job.steps.findIndex((each, at) => at > step && has(each))
  const start = job.steps.findIndex(has)

  return (
    <Box flexDirection="column">
      {heading(
        kit,
        'Preview',
        'Press a link, or go on with Next',
        start >= 0 && (
          <Button
            key="next"
            label={next < 0 ? 'Start again' : 'Next'}
            onPress={() => look($, { step: next < 0 ? start : next })}
          />
        ),
      )}
      {sizeSetting($, kit, studio)}
      {jobs.length > 1 &&
        setting(
          kit,
          {
            id: 'job',
            name: 'Job',
            value: `${jobs.indexOf(job) + 1} of ${jobs.length}`,
            isOpen: view.open === 'job',
            toggle: () => open($, studio, 'job'),
          },
          <Box flexDirection="column" paddingBottom={0.5}>
            {jobs.map((each, at) =>
              sentence(kit, `job-${at}`, oneLine(each.job, 80), each === job, () =>
                look($, { job: at, step: 0, open: null }),
              ),
            )}
          </Box>,
        )}
      <Box paddingTop={0.5} paddingBottom={0.5} width="100%">
        <Text weight="medium">{oneLine(job.job, 200)}</Text>
      </Box>
      {job.steps.map((each, at) => {
        const title = `${at + 1}. ${titleOf(each.screen, each.state)}`

        return sentence(
          kit,
          `step-${at}`,
          !has(each)
            ? `${title}, not drawn yet`
            : at === step && each.text
              ? `${title}. ${asSentence(oneLine(each.text, 1000))}`
              : title,
          at === step,
          () =>
            has(each)
              ? look($, { step: at })
              : $.ui.toast(`${titleOf(each.screen, each.state)} is not drawn yet.`),
        )
      })}
    </Box>
  )
}

/** What the fill of a sentence stands out by, for its words to be in line. */
const OUT = 1.125

/** One of a list of sentences, as long as each is; the chosen one is filled. */
function sentence(
  { Box, Text, Button }: Kit,
  id: string,
  text: string,
  isOn: boolean,
  onPress: () => unknown,
): RenderElement {
  return (
    <Box flexDirection="column" marginLeft={-OUT}>
      <Button
        key={id}
        plain
        label={isOn ? `${text.replace(/\.$/, '')}, chosen` : text}
        onPress={() => void onPress()}
      >
        <Box
          width="100%"
          paddingX={1}
          paddingY={0.25}
          borderStyle="round"
          borderColor={isOn ? 'userMessageBackground' : 'transparent'}
          {...(isOn && { backgroundColor: 'userMessageBackground' as const })}
        >
          <Text dimColor={!isOn}>{text}</Text>
        </Box>
      </Button>
    </Box>
  )
}

/** A button that asks Claude: always there, and it says why where it can't. */
function asked(
  $: EngineInterface,
  { Button }: Kit,
  { mayCheck, notNow }: Studio,
  id: string,
  label: string,
  onPress: () => unknown,
): RenderElement {
  return (
    <Button
      key={id}
      label={label}
      {...(!mayCheck && { dimColor: true })}
      onPress={() => void (mayCheck ? onPress() : $.ui.toast(notNow))}
    />
  )
}

const asSentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`)

const LETTER = { original: 'Now', a: 'A', b: 'B', c: 'C' } as const

function variantsPanel(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement {
  const { Box, Text } = kit
  const { options, screen, view, seen, isOpen, state } = studio
  const ask = () =>
    press($, seen.station, {
      do: 'variants',
      seen,
      look: { screen: screen!, pick: 'original', state, width: view.width },
    })

  if (options.length === 0 && !isOpen) {
    return heading(kit, 'Variants', 'The design is approved')
  }
  if (options.length === 0) {
    return (
      <Box flexDirection="column">
        {heading(kit, 'Variants', `Other ways to do ${inWords(screen ?? 'it')}`)}
        <Box width="100%" paddingBottom={1}>
          <Text dimColor>
            Claude draws this screen in three other ways, to compare with the
            one you have. Nothing changes until you choose.
          </Text>
        </Box>
        {isOpen && screen !== undefined && (
          <Box>{asked($, kit, studio, 'variants', 'Draw three', ask)}</Box>
        )}
      </Box>
    )
  }

  return (
    <Box flexDirection="column">
      {heading(kit, 'Variants', 'Choose one, or ask for a mix')}
      {sizeSetting($, kit, studio)}
      {stateSetting($, kit, studio)}
      <Box flexDirection="column" paddingTop={0.5}>
      {options.map(({ pick, bets, why }) =>
        sentence(
          kit,
          `pick-${pick}`,
          pick === 'original'
            ? 'Now. The screen as it is.'
            : [
                `${LETTER[pick]}${why === undefined ? '' : ', recommended'}.`,
                bets && asSentence(bets),
                why && asSentence(why),
              ]
                .filter(Boolean)
                .join(' '),
          pick === (options.find(each => each.pick === view.pick)?.pick ?? 'original'),
          () => look($, { pick }),
        ),
      )}
      </Box>
      {isOpen && (
        <Box paddingTop={0.5}>
          {asked($, kit, studio, 'variants', 'Draw three more', ask)}
        </Box>
      )}
    </Box>
  )
}

/** What Claude was asked to fix since the critique there is, in its words. */
let asSent: { at: number | undefined; all: Set<string> } = {
  at: undefined,
  all: new Set(),
}

/** What was sent as a list or by itself names the screen before the words. */
const isIn = (sent: string, screen: string | undefined, text: string) => {
  const words = oneLine(text, 1000)

  return screen === undefined
    ? sent.includes(` finding: ${words}`) ||
        sent.includes(` the design: ${words}`)
    : sent.includes(` ${screen}: ${words}`)
}

function checkPanel(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement {
  const { Box, Text, Button } = kit
  const { troubles, critique, isStale, isJudging, seen, isOpen, missing, coming, unseen } =
    studio
  const count = troubles.length + (missing.length > 0 ? 1 : 0)
  const found = count === 0 ? '' : `${count} to look at`
  const hint = isJudging
    ? 'Claude is looking through every screen'
    : coming > 0
      ? 'Still measuring the screens'
      : !critique
        ? [found, 'Claude has not looked yet'].filter(Boolean).join(', ')
        : isStale
          ? 'Changed since Claude looked'
          : found ||
            (unseen > 0
              ? `${unseen} ${unseen === 1 ? 'screen' : 'screens'} could not be measured`
              : 'Nothing found')
  const { going, isRunning } = studio.shown
  const sent = going?.wish?.sent

  if (asSent.at !== critique?.at) asSent = { at: critique?.at, all: new Set() }
  // One that Claude never got is as if it was not asked.
  if (sent !== undefined && going?.is === 'missed') asSent.all.delete(sent)
  else if (sent !== undefined) asSent.all.add(sent)

  const isAtIt =
    going?.is === 'asked' || (going?.is === 'begun' && isRunning)
  const wasSent = (trouble: Trouble) => {
    const text =
      trouble.from === 'critic' ? trouble.finding.text : trouble.fault.text

    return [...asSent.all].some(each => isIn(each, trouble.screen, text))
  }
  const all = () =>
    press($, seen.station, {
      do: 'findings',
      seen,
      findings: troubles.flatMap(each =>
        each.from === 'critic' ? [each.finding] : [],
      ),
      faults: troubles.flatMap(each =>
        each.from === 'measure'
          ? [`${each.screen}: ${each.fault.text}`]
          : [],
      ),
    })

  return (
    <Box flexDirection="column" gap="md">
      <Box flexDirection="column">
        {heading(kit, 'Check', hint)}
        {sizeSetting($, kit, studio)}
        {stateSetting($, kit, studio)}
        {isOpen && (
          <Box gap="xs" paddingTop={0.5}>
            {troubles.length > 0 &&
              asked($, kit, studio, 'fix-all', 'Fix all', all)}
            {asked(
              $,
              kit,
              studio,
              'critique',
              critique ? 'Look again' : 'Look it all through',
              () => press($, seen.station, { do: 'critique', seen }),
            )}
          </Box>
        )}
      </Box>
      {missing.length > 0 && (
        <Box flexDirection="column" width="100%">
          {line(
            kit,
            <Text dimColor>Missing</Text>,
            isOpen &&
              asked($, kit, studio, 'missing', 'Add', () =>
                press($, seen.station, { do: 'missing', seen, missing }),
              ),
          )}
          <Text>{oneLine(missing.map(inWords).join(', '), 300)}</Text>
        </Box>
      )}
      {troubles.map((trouble, at) => {
        const { screen } = trouble
        const isThere = screen !== undefined && studio.screens.includes(screen)
        const what =
          trouble.from === 'measure'
            ? 'Measured'
            : AREAS[trouble.finding.area]

        return (
          <Box flexDirection="column" width="100%">
            {line(
              kit,
              isThere ? (
                <Button
                  key={`at-${at}`}
                  plain
                  label={`Show ${inWords(screen)}`}
                  onPress={() =>
                    look($, { screen, piece: null })
                  }
                >
                  <Text dimColor wrap="truncate-end">
                    {`${oneLine(inWords(screen), 14)}, ${what.toLowerCase()}`}
                  </Text>
                </Button>
              ) : (
                <Text dimColor wrap="truncate-end">
                  {what}
                </Text>
              ),
              isOpen &&
                (wasSent(trouble) && isAtIt ? (
                  <Text dimColor>Sent</Text>
                ) : asked($, kit, studio, `fix-${at}`, wasSent(trouble) ? 'Fix again' : 'Fix', () =>
                  trouble.from === 'critic'
                    ? press($, seen.station, {
                        do: 'finding',
                        seen,
                        finding: trouble.finding,
                      })
                    : press($, seen.station, {
                        do: 'findings',
                        seen,
                        findings: [],
                        faults: [`${trouble.screen}: ${trouble.fault.text}`],
                      }),
                )),
            )}
            <Text>
              {oneLine(
                trouble.from === 'measure'
                  ? trouble.fault.text
                  : trouble.finding.text,
                1000,
              ).replaceAll('`', '')}
            </Text>
          </Box>
        )
      })}
    </Box>
  )
}

/** The panel at the right, about what is picked or what is being done. */
export function panel(
  $: EngineInterface,
  kit: Kit,
  studio: Studio,
): RenderElement {
  const { Box } = kit

  switch (studio.mode) {
    case 'preview':
      return previewPanel($, kit, studio)
    case 'variants':
      return variantsPanel($, kit, studio)
    case 'check':
      return checkPanel($, kit, studio)
    case 'design':
      return studio.piece ? (
        pieceSettings($, kit, studio)
      ) : (
        <Box flexDirection="column">
          {studio.screen !== undefined && screenSettings($, kit, studio)}
          {appSettings($, kit, studio)}
        </Box>
      )
  }
}
