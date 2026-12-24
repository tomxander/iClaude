// The order CSS paints a page in: Appendix E of CSS 2.1, with what flexbox,
// grid and the properties that make a stacking context add to it.

/** A part of the page painted in one go, its parts in this order. */
const layerOf = own => ({ own, blocks: [], floats: [], inlines: [], edges: [] })

const isSet = (value, usual = 'none') =>
  value !== undefined && value !== '' && value !== usual

const isItem = ({ parent }) =>
  /^(inline-)?(flex|grid)$/.test(parent?.style.display ?? '')

const isPositioned = ({ style }) => isSet(style.position, 'static')

const MAKING = /opacity|transform|translate|rotate|scale|filter|perspective|clip-path|mask|isolation|mix-blend-mode|z-index|position/

/** Whether all in an element is painted within it, nothing in between. */
function isContext(element) {
  const { style, told } = element

  return (
    /^(fixed|sticky)$/.test(style.position) ||
    (isSet(style['z-index'], 'auto') &&
      (isPositioned(element) || isItem(element))) ||
    Number(style.opacity || 1) < 1 ||
    told.turn !== undefined ||
    style.isolation === 'isolate' ||
    isSet(style['mix-blend-mode'], 'normal') ||
    ['transform', 'filter', 'backdrop-filter', 'mask-image', 'perspective', 'clip-path'].some(
      name => isSet(style[name]),
    ) ||
    /strict|content|paint|layout/.test(style.contain ?? '') ||
    MAKING.test(style['will-change'] ?? '')
  )
}

const zOf = element =>
  isPositioned(element) || isItem(element)
    ? parseInt(element.style['z-index'], 10) || 0
    : 0

/** Shown as one thing in a line, or as flex and grid items are. */
const isAtomic = element =>
  isItem(element) ||
  /^inline-|^ruby/.test(element.style.display) ||
  /^(IMG|svg|VIDEO|CANVAS|IFRAME|OBJECT|EMBED|INPUT|SELECT|TEXTAREA|PROGRESS|METER)$/.test(
    element.name,
  )

/** Sorts what is in `element` into its layer and its stacking context. */
function gather(element, layer, context) {
  const enter = (each, into) => {
    into.edges.push(each)
    gather(each, into, context)
  }

  for (const each of element.inside) {
    if (each.isText) {
      layer.inlines.push({ text: each, element })
    } else if (isContext(each)) {
      context.stack.push({ z: zOf(each), context: contextOf(each) })
    } else if (isPositioned(each)) {
      // Painted whole, though what is stacked in it is stacked beside it.
      const own = layerOf(each)
      context.stack.push({ z: 0, layer: own })
      enter(each, own)
    } else if (isSet(each.style.float) && !isItem(each)) {
      const own = layerOf(each)
      layer.floats.push(own)
      enter(each, own)
    } else if (isAtomic(each)) {
      const own = layerOf(each)
      layer.inlines.push({ layer: own })
      enter(each, own)
    } else {
      if (each.style.display === 'inline') layer.inlines.push({ element: each })
      else layer.blocks.push(each)
      enter(each, layer)
    }
  }
}

function contextOf(element) {
  const layer = layerOf(element)
  const context = { layer, stack: [] }

  layer.edges.push(element)
  gather(element, layer, context)
  context.stack.sort((a, b) => a.z - b.z)

  return context
}

/**
 * Goes through a page as it is painted. `see.box` is given each element for
 * its box and what it shows itself, `see.text` each text with the element it
 * stands in, and `see.edge` each element once more for its outline.
 */
export function inOrder(root, see) {
  const paintLayer = ({ own, blocks, floats, inlines, edges }, below = []) => {
    see.box(own)
    below.forEach(paintStacked)
    blocks.forEach(see.box)
    floats.forEach(each => paintLayer(each))
    for (const each of inlines) {
      if (each.layer) paintLayer(each.layer)
      else if (each.text) see.text(each.element, each.text)
      else see.box(each.element)
    }
    edges.forEach(see.edge)
  }
  const paintStacked = ({ layer, context }) => {
    if (layer) return paintLayer(layer)

    paintLayer(
      context.layer,
      context.stack.filter(({ z }) => z < 0),
    )
    context.stack.filter(({ z }) => z >= 0).forEach(paintStacked)
  }

  paintStacked({ context: contextOf(root) })
}
