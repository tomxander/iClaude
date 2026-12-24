// Keeps the page of mockups/design/screens/parts.html as Chrome lays it out,
// with what the page answered when asked: what `paintOf` works from. To be run
// again, and the tests looked over, whenever the page, scripts/page/ or the
// styles asked for change.
//
//   node tests/fixtures/record.mjs [browser]

import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { endChrome } from '../../scripts/chrome.mjs'
import { open } from '../../scripts/open-page.mjs'
import { STYLES, paintOf } from '../../scripts/paint/index.mjs'

const at = path => fileURLToPath(new URL(path, import.meta.url))
const answers = {}

try {
  const { page, ask } = await open({
    browser: process.argv[2] ?? 'google-chrome',
    file: at('mockups/design/screens/parts.html'),
    width: 390,
    state: 'default',
    isPng: false,
  })
  const { documents, strings } = JSON.parse(page.snapshot).result
  const { nodes, layout, textBoxes } = documents[0]
  const { nodeName, nodeType, parentIndex, attributes } = nodes
  // Only what is read of it: the rest is as long again.
  const snapshot = {
    documents: [
      {
        nodes: { nodeName, nodeType, parentIndex, attributes },
        layout: {
          nodeIndex: layout.nodeIndex,
          styles: layout.styles,
          bounds: layout.bounds,
          text: layout.text,
        },
        textBoxes,
      },
    ],
    strings,
  }

  await paintOf(snapshot, page.settled, page.size, async asked => {
    const told = await ask(asked)

    for (const [kind, keys] of Object.entries(asked)) {
      keys.forEach((key, i) => ((answers[kind] ??= {})[key] = told[kind][i]))
    }

    return told
  })
  await writeFile(
    at('parts.mjs'),
    `// Written by record.mjs.\nexport default ${JSON.stringify({ styles: STYLES, snapshot, settled: page.settled, size: page.size, answers })}\n`,
  )
} finally {
  await endChrome()
}
