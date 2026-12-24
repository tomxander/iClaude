/**
 * In the page: puts `factory` beside it, by which the other functions here
 * read it. A form gives its fields' names, and a document those of its forms
 * and pictures, precedence over its own properties: with a field named `style`
 * a form's `style` is that field. So an element, or the document, is asked
 * nothing but through `of`, which goes by the prototypes; the names stay as
 * they are, for styles may go by them.
 */
export function reading() {
  const MARK = 'data-factory-mark'
  let marks = 0

  const of = (node, name) => {
    for (
      let its = Object.getPrototypeOf(node);
      its;
      its = Object.getPrototypeOf(its)
    ) {
      const found = Object.getOwnPropertyDescriptor(its, name)

      if (found?.get) return found.get.call(node)
      if (found) return found.value.bind(node)
    }

    return undefined
  }
  const inPage = name => of(document, name)

  globalThis.factory = {
    MARK,
    of,
    inPage,
    all: (selector, from = document) => [
      ...of(from, 'querySelectorAll')(selector),
    ],
    byId: id => inPage('getElementById')(id),
    attribute: (element, name) => of(element, 'getAttribute')(name),
    boxOf: element => of(element, 'getBoundingClientRect')(),
    set: (element, name, value) =>
      of(element, 'style').setProperty(name, value, 'important'),

    /** What is told of elements, by a mark that is put on each. */
    notes() {
      const told = {}

      return {
        told,
        mark(element) {
          if (!of(element, 'hasAttribute')(MARK)) {
            of(element, 'setAttribute')(MARK, ++marks)
          }

          return (told[of(element, 'getAttribute')(MARK)] ??= {})
        },
      }
    },

    /** How see-through a computed colour is. */
    alphaOf(css) {
      const [, alpha = '1'] =
        /^rgba\(.*,\s*([\d.]+)\)$/.exec(css) ??
        /^[a-z-]+\([^()]*\/\s*([\d.]+%?|none)\s*\)$/.exec(css) ??
        []

      if (css === 'transparent' || alpha === 'none') return 0

      return parseFloat(alpha) / (alpha.endsWith('%') ? 100 : 1)
    },
  }
}
