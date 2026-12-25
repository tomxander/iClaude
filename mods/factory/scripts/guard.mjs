// What the mockup may have: itself, the design's own files, and web fonts.

import { readFile, realpath, stat } from 'node:fs/promises'
import { extname, isAbsolute, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { FONT_HOSTS } from './chrome.mjs'

const MOST_FILE = 20 * 1024 * 1024

const TYPES = {
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
}

const POLICY = [
  "default-src 'none'",
  `style-src 'unsafe-inline' file: https://${FONT_HOSTS[0]}`,
  `font-src data: file: https://${FONT_HOSTS[1]}`,
  'img-src data: file:',
  "base-uri 'none'",
  "form-action 'none'",
  // No scripts, and no leaving: not even for a page that asks for nothing,
  // such as about:blank.
  'sandbox allow-same-origin',
].join('; ')

/** The file a `file:` address leads to, where it is the design's to load. */
async function designFile(address, design, main) {
  const url = new URL(address)

  // On Windows a host makes it another machine's file.
  if (url.protocol !== 'file:' || url.host !== '') return undefined

  const asked = fileURLToPath(url)
  const real = await realpath(asked)

  if (real === main) return undefined

  const inside = relative(design, real)
  // Another drive of Windows is not reached by `..`.
  const isInside =
    inside !== '' && !/^\.\.(?:[\\/]|$)/.test(inside) && !isAbsolute(inside)
  const type = TYPES[extname(real).toLowerCase()]

  // What starts with a dot is left out of the design's print.
  if (
    !isInside ||
    !type ||
    inside.split(sep).some(part => part.startsWith('.'))
  ) {
    return undefined
  }

  return { type, body: await contentOf(real) }
}

export async function contentOf(path) {
  const found = await stat(path)

  if (!found.isFile() || found.size > MOST_FILE)
    throw new Error('not a file to load')

  return readFile(path)
}

const isFont = ({ url, method }, type) => {
  const { protocol, host } = new URL(url)

  return (
    method === 'GET' &&
    protocol === 'https:' &&
    FONT_HOSTS.includes(host) &&
    /^(Stylesheet|Font)$/.test(type)
  )
}

/** Answers every request of the page itself, or refuses it. */
export function guard({ send, on }, session, { address, body, design, main }) {
  let isServed = false

  const answer = (requestId, type, content, more = []) =>
    send(
      'Fetch.fulfillRequest',
      {
        requestId,
        responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: type }, ...more],
        body: content.toString('base64'),
      },
      session,
    )

  const decide = async ({ requestId, request, resourceType }) => {
    if (resourceType === 'Document') {
      // The mockup once, and no page it would lead to or hold. An answer
      // without content leaves the mockup standing; a refusal would not.
      if (isServed || request.url !== address) {
        await send(
          'Fetch.fulfillRequest',
          { requestId, responseCode: 204 },
          session,
        )
        return true
      }
      isServed = true
      await answer(requestId, 'text/html; charset=utf-8', body, [
        { name: 'Content-Security-Policy', value: POLICY },
      ])
      return true
    }
    if (isFont(request, resourceType)) {
      await send('Fetch.continueRequest', { requestId }, session)
      return true
    }

    const file = await designFile(request.url, design, main)
    if (!file) return false
    await answer(requestId, file.type, file.body)
    return true
  }

  on('Fetch.requestPaused', paused => {
    void decide(paused)
      .catch(() => false)
      .then(isAnswered =>
        isAnswered
          ? undefined
          : send(
              'Fetch.failRequest',
              { requestId: paused.requestId, errorReason: 'BlockedByClient' },
              session,
            ),
      )
      .catch(() => undefined)
  })
}
