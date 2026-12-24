import type { EngineInterface, FsEntry, FsStat, On } from 'claude-code'

type Answer<T> = { value: T } | { deny: string }


export type Files = Record<string, string | Uint8Array>

/** What a disk has besides its files' content. */
export type Disk = {
  /** Path of a symbolic link to where it leads. */
  links?: Record<string, string>
  /** When a file was last changed; 0 where not named. */
  mtimes?: Record<string, number>
}

type Range = { as?: 'text' | 'bytes'; offset?: number; length?: number }

const MOST_BYTES = 4 * 1024 * 1024

const bytesOf = (content: string | Uint8Array) =>
  typeof content === 'string' ? new TextEncoder().encode(content) : content

function base64Of(bytes: Uint8Array) {
  let binary = ''
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  }

  return btoa(binary)
}

/**
 * `$.fs` over the named files (absolute path to text or bytes); a folder is
 * there while a file is under it. Writes and removals change `files` itself.
 */
function memoryFs(files: Files, { links = {}, mtimes = {} }: Disk = {}) {
  const real = (path: string): string => {
    const link = Object.keys(links).find(
      name => path === name || path.startsWith(`${name}/`),
    )

    return link === undefined
      ? path
      : real(`${links[link]}${path.slice(link.length)}`)
  }
  const missing = (path: string) => {
    const isPastFile = Object.keys(files).some(name =>
      path.startsWith(`${name}/`),
    )

    return {
      deny: `no such file ${path} failed: ${isPastFile ? 'ENOTDIR' : 'ENOENT'}`,
    }
  }
  const under = (path: string) =>
    Object.keys(files).filter(name => name.startsWith(`${path}/`))
  const isThere = (path: string) =>
    path === '/' || path in files || under(path).length > 0

  return {
    read: (
      path: string,
      { as, offset = 0, length }: Range = {},
    ): Answer<string | { base64: string }> => {
      const content = files[path]

      if (content === undefined) return missing(path)

      const bytes = bytesOf(content)

      // As the engine does: a whole read, or a longer range, is refused.
      if ((length ?? bytes.length - offset) > MOST_BYTES) {
        return { deny: `${path} is over 4 MiB` }
      }

      const piece = bytes.subarray(offset, offset + (length ?? bytes.length))

      return {
        value:
          as === 'bytes'
            ? { base64: base64Of(piece) }
            : new TextDecoder().decode(piece),
      }
    },
    write: (path: string, text: string): Answer<undefined> => {
      const denied = missing(path)
      if (denied.deny.endsWith('ENOTDIR')) return denied

      files[path] = text

      return { value: undefined }
    },
    list: (path: string): Answer<FsEntry[]> => {
      if (!isThere(path)) return missing(path)

      const names = new Set(
        under(path).map(name => name.slice(path.length + 1).split('/')[0]!),
      )
      const linked = Object.keys(links).filter(
        name => name.slice(0, name.lastIndexOf('/')) === path,
      )

      return {
        value: [
          ...[...names].map((name): FsEntry => {
            const text = files[`${path}/${name}`]

            return {
              name,
              kind: text === undefined ? 'dir' : 'file',
              size: text === undefined ? 0 : bytesOf(text).length,
              mtimeMs: mtimes[`${path}/${name}`] ?? 0,
              isLink: false,
            }
          }),
          ...linked.map(
            (name): FsEntry => ({
              name: name.slice(path.length + 1),
              kind: 'other',
              size: 0,
              mtimeMs: 0,
              isLink: true,
            }),
          ),
        ],
      }
    },
    exists: (path: string): Answer<boolean> => ({ value: isThere(path) }),
    stat: (path: string): Answer<FsStat> => {
      const at = real(path)
      const isLink = path in links

      if (!isThere(at)) {
        return isLink
          ? { value: { kind: 'other', size: 0, mtimeMs: 0, isLink } }
          : missing(path)
      }

      return {
        value: {
          kind: at in files ? 'file' : 'dir',
          size: bytesOf(files[at] ?? '').length,
          mtimeMs: mtimes[at] ?? 0,
          isLink,
          realPath: at,
        },
      }
    },
    remove: (path: string): Answer<undefined> => {
      if (!(path in files)) return missing(path)

      delete files[path]

      return { value: undefined }
    },
  }
}

/** Answers the plugin's `$.fs` calls from memory. */
export function filesIn(on: On, files: Files, disk?: Disk) {
  const fs = memoryFs(files, disk)

  on('fs.read', (_$, e) => fs.read(e.path, e))
  on('fs.write', (_$, e) => fs.write(e.path, e.text))
  on('fs.list', (_$, e) => fs.list(e.path))
  on('fs.exists', (_$, e) => fs.exists(e.path))
  on('fs.stat', (_$, e) => fs.stat(e.path))
  on('fs.remove', (_$, e) => fs.remove(e.path))
}

const call =
  <A extends unknown[], T>(answer: (...args: A) => Answer<T>) =>
  async (...args: A): Promise<T> => {
    const answered = answer(...args)
    if ('deny' in answered) throw new Error(answered.deny)

    return answered.value
  }

/**
 * A `$` over the same memory, holding `fs`, `store`, `state` and a session at
 * `/work` alone, for calling a module's functions directly: a test cannot make
 * the plugin's calls itself. Two over one store are two sessions.
 */
export function engineOver(
  files: Files,
  store: Map<string, unknown> = new Map(),
  disk?: Disk,
): EngineInterface {
  const fs = memoryFs(files, disk)
  const state = new Map<string, unknown>()

  return {
    fs: {
      read: call(fs.read),
      write: call(fs.write),
      list: call(fs.list),
      exists: call(fs.exists),
      stat: call(fs.stat),
      remove: call(fs.remove),
    },
    store: {
      get: async (key: string) => store.get(key),
      set: async (
        key: string,
        value: unknown,
        options?: { ifVersion?: number },
      ) => {
        const isSet = options?.ifVersion !== 0 || !store.has(key)
        if (isSet) store.set(key, structuredClone(value))

        return { isSet, version: 1 }
      },
      delete: async (key: string) => {
        store.delete(key)
      },
      keys: async () => [...store.keys()],
    },
    state: {
      get: async ({ key }: { key: string }) => ({
        value: state.get(key),
        version: 0,
      }),
      set: async ({ key }: { key: string }, value: unknown) => {
        state.set(key, value)

        return { isSet: true, version: 0 }
      },
    },
    session: { root: async () => '/work' },
    vcs: { detect: async () => null },
  } as unknown as EngineInterface
}
