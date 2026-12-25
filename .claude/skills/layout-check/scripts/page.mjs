// Turns a drawn tree of Box, Text, Button, Input and Svg into a page that
// lies as the app lays it out. It stands in for the app and is not the app.

const THEMES = {
  dark: {
    back: '#262624',
    text: '#faf9f5',
    dim: '#a6a39a',
    border: '#4a4945',
    fill: '#30302e',
  },
  light: {
    back: '#fff',
    text: '#1f1e1d',
    dim: '#73726c',
    border: '#dad8d0',
    fill: '#f5f4ed',
  },
}

export const THEME_NAMES = Object.keys(THEMES)

/** The named steps of the space scale, in px. */
const STEPS = { xs: 4, sm: 8, md: 12, lg: 20, xl: 28 }
const TEXT_SIZES = { caption: 11, footnote: 12, heading: 16, title: 20 }
const WEIGHTS = { medium: 500, regular: 400 }

const escaped = text =>
  String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

const css = rules =>
  Object.entries(rules)
    .filter(([, value]) => value != null && value !== false)
    .map(([name, value]) => `${name}:${value}`)
    .join(';')

/** A length: a number counts columns or rows, a name is a step of the scale. */
const length = (value, unit) => {
  if (value == null) return undefined
  if (typeof value === 'number') return `${value * unit}px`

  return STEPS[value] != null ? `${STEPS[value]}px` : value
}

/**
 * The page. `isTyping` draws the fields as they are while someone types in
 * them: larger, and with the word for sending beside them.
 */
export function pageOf(tree, { columns, size, theme, isTyping = false }) {
  const look = THEMES[theme]
  const colours = {
    claude: '#d97757',
    promptBorder: look.border,
    transparent: 'transparent',
    userMessageBackground: look.fill,
    text: look.text,
  }
  const colour = name => name && (colours[name] ?? name)
  const wide = value => length(value, size.cell)
  const high = value => length(value, size.row)
  const keyed = ({ key }) => (key ? ` data-k="${escaped(key)}"` : '')

  function textOf(props, inner) {
    const isCut = props.wrap && props.wrap !== 'wrap'
    const style = {
      ...(isCut && {
        display: 'block',
        overflow: 'hidden',
        'text-overflow': 'ellipsis',
        'white-space': 'nowrap',
        'min-width': 0,
        'max-width': '100%',
      }),
      ...(props.maxLines && {
        display: '-webkit-box',
        '-webkit-box-orient': 'vertical',
        '-webkit-line-clamp': props.maxLines,
        overflow: 'hidden',
      }),
      color: colour(props.color) || (props.dimColor && look.dim),
      'font-size': `${TEXT_SIZES[props.size] || 14}px`,
      'font-variant-numeric': props.tabular && 'tabular-nums',
      'font-weight': props.weight && (WEIGHTS[props.weight] || 600),
    }

    return `<span class="t" style="${css(style)}">${inner}</span>`
  }

  function svgOf(props) {
    const style = {
      display: 'block',
      'max-width': '100%',
      ...(props.width
        ? { 'flex-shrink': 0, width: `${props.width}px` }
        : { 'min-width': 0 }),
      height: props.height ? `${props.height}px` : 'auto',
    }
    const source = Buffer.from(props.source).toString('base64')
    // A picture with nothing in it only keeps room.
    const isEmpty = !/<(path|rect|circle|ellipse|line|poly|text|image|use)/.test(
      props.source,
    )

    return `<img class="svg"${isEmpty ? ' data-empty' : ''} data-alt="${escaped(props.alt)}" style="${css(style)}" src="data:image/svg+xml;base64,${source}">`
  }

  function buttonOf(props, inner) {
    if (props.plain) {
      const style = { 'flex-shrink': 0, padding: isTyping && '2px' }

      const isChosen = /, chosen$/.test(props.label ?? '')

      return `<div class="card"${isChosen ? ' data-chosen' : ''}${keyed(props)} style="${css(style)}">${inner || escaped(props.label)}</div>`
    }

    const style = {
      flex: 'none',
      'box-sizing': 'border-box',
      height: `${size.button + (isTyping ? 4 : 0)}px`,
      display: 'flex',
      'align-items': 'center',
      padding: `0 ${size.pad + (isTyping ? 2 : 0)}px`,
      'border-radius': '8px',
      'font-size': '14px',
      'white-space': 'nowrap',
      ...(props.variant === 'primary'
        ? { background: look.text, color: look.back }
        : { border: `1px solid ${look.border}` }),
    }

    return `<div class="btn"${keyed(props)} style="${css(style)}">${escaped(props.label)}</div>`
  }

  function inputOf(props) {
    const words = escaped(props.value || props.placeholder || '')
    const field = {
      'box-sizing': 'border-box',
      border: `1px solid ${look.border}`,
      'border-radius': '8px',
      'line-height': `${size.button + 4}px`,
      overflow: 'hidden',
      'white-space': 'nowrap',
    }

    if (!isTyping) {
      const style = {
        ...field,
        height: `${size.button + 6}px`,
        padding: '0 12px',
        color: props.value ? look.text : look.dim,
        'text-overflow': 'ellipsis',
      }

      return `<div class="input"${keyed(props)} style="${css(style)}">${words}</div>`
    }

    const row = {
      display: 'flex',
      'align-items': 'center',
      gap: '2px',
      height: `${size.button + 6}px`,
      overflow: 'hidden',
    }
    const typed = {
      ...field,
      height: '100%',
      padding: '0 6px',
      flex: 1,
      'min-width': 0,
    }
    const send = { flex: 'none', 'font-size': '12px', padding: '0 3px' }

    return `<div class="input"${keyed(props)} style="${css(row)}"><span class="typed" style="${css(typed)}">${words}</span><span style="${css(send)}">${escaped(props.submitLabel || 'submit')}</span></div>`
  }

  function boxOf(props, children, inner) {
    const isRow = !/column/.test(props.flexDirection || '')
    const buttons = children.filter(each => each?.type === 'Button').length
    const columnGap = props.columnGap ?? props.gap
    const style = {
      display: props.display === 'none' ? 'none' : 'flex',
      'box-sizing': 'border-box',
      'flex-direction': props.flexDirection || 'row',
      'flex-wrap': props.flexWrap || 'nowrap',
      'flex-grow': props.flexGrow || 0,
      'flex-shrink': props.flexShrink ?? 1,
      'align-items': props.alignItems || 'stretch',
      'justify-content': props.justifyContent || 'flex-start',
      'align-self': props.alignSelf,
      // The app sets buttons in a row apart by itself.
      'column-gap': wide(columnGap) ?? (isRow && buttons > 1 ? '4px' : undefined),
      'row-gap': high(props.rowGap ?? props.gap),
      position: props.position,
      left: wide(props.left),
      right: wide(props.right),
      top: high(props.top),
      bottom: high(props.bottom),
      width: wide(props.width),
      height: high(props.height),
      'min-width': wide(props.minWidth),
      'min-height': high(props.minHeight),
      'margin-left': wide(props.marginLeft),
      'margin-right': wide(props.marginRight),
      'margin-top': high(props.marginTop),
      'margin-bottom': high(props.marginBottom),
      'padding-left': wide(props.paddingX ?? props.padding ?? props.paddingLeft),
      'padding-right': wide(props.paddingX ?? props.padding ?? props.paddingRight),
      'padding-top': high(props.paddingTop ?? props.paddingY) ?? wide(props.padding),
      'padding-bottom':
        high(props.paddingBottom ?? props.paddingY) ?? wide(props.padding),
      border:
        props.borderStyle &&
        `1px solid ${colour(props.borderColor) || look.border}`,
      'border-radius': props.borderStyle
        ? '8px'
        : props.backgroundColor && '6px',
      background: colour(props.backgroundColor),
      overflow: props.overflow,
    }

    return `<div class="box"${keyed(props)} style="${css(style)}">${inner}</div>`
  }

  function drawn(node) {
    if (node == null || typeof node === 'boolean') return ''
    if (typeof node !== 'object') return escaped(node)

    const { type, props = {}, children = [] } = node
    const inner = children.map(drawn).join('')

    if (type === 'Text') return textOf(props, inner)
    if (type === 'Svg') return svgOf(props)
    if (type === 'Button') return buttonOf(props, inner)
    if (type === 'Input') return inputOf(props)
    if (type === 'Client') {
      return `<i class="client"${keyed(props)} style="display:block;width:100%;height:100%"></i>`
    }

    return boxOf(props, children, inner)
  }

  const root = {
    color: look.text,
    background: look.back,
    width: `${columns * size.cell}px`,
    'box-sizing': 'border-box',
    font: '14px/20px Inter, sans-serif',
  }

  return `<!doctype html><body style="margin:0;background:${look.back}"><div id="root" style="${css(root)}">${drawn(tree)}</div>`
}
