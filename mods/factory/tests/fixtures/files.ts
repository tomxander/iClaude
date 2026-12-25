import type { EngineInterface, FsEntry, FsStat, On } from 'claude-code'

import { stir } from './still'

type Answer<T> = { value: T } | { deny: string }

export type Files = Record<string, string | Uint8Array>

/** What a disk has besides its files' content. */
export type Disk = {
  /** Path of a symbolic link to where it leads. */
  links?: Record<string, string>
  /** When a file was last changed; 0 where not named. */
  mtimes?: Record<string, number>
  /** What happens to a copy or a move: it fails, or a copy is cut short. */
  fails?: 'copy' | 'rename' | 'half'
  /** Whether the file or folder can't be read now. */
  isDown?: (path: string) => boolean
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
function memoryFs(files: Files, { links = {}, mtimes = {}, fails, isDown }: Disk = {}) {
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
      if (isDown?.(path)) return { deny: 'EIO: the disk does not answer' }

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
    copy: (from: string, to: string): Answer<undefined> => {
      const content = files[from]

      if (content === undefined) return missing(from)
      if (fails === 'copy') return { deny: 'the disk is full' }

      files[to] = fails === 'half' ? 'half' : content

      return { value: undefined }
    },
    rename: (from: string, to: string): Answer<undefined> => {
      const content = files[from]

      if (content === undefined) return missing(from)
      if (fails === 'rename') return { deny: 'the disk is full' }

      files[to] = content
      delete files[from]

      return { value: undefined }
    },
  }
}

/** Answers the plugin's `$.fs` calls from memory. */
export function filesIn(
  on: On,
  files: Files,
  disk?: Disk,
  /** Gets the path of each file read as text. */
  reads: string[] = [],
) {
  const fs = memoryFs(files, disk)

  on('fs.read', (_$, e) => {
    stir()
    if (e.as !== 'bytes') reads.push(e.path)

    return fs.read(e.path, e)
  })
  on('fs.write', (_$, e) => {
    stir()

    return fs.write(e.path, e.text)
  })
  on('fs.list', (_$, e) => {
    stir()

    return fs.list(e.path)
  })
  on('fs.exists', (_$, e) => fs.exists(e.path))
  on('fs.stat', (_$, e) => {
    stir()

    return fs.stat(e.path)
  })
  on('fs.remove', (_$, e) => fs.remove(e.path))
  on('fs.copy', (_$, e) => fs.copy(e.from, e.to))
  on('fs.rename', (_$, e) => {
    stir()

    return fs.rename(e.from, e.to)
  })
}

const call =
  <A extends unknown[], T>(answer: (...args: A) => Answer<T>) =>
  async (...args: A): Promise<T> => {
    const answered = answer(...args)
    if ('deny' in answered) throw new Error(answered.deny)

    return answered.value
  }

type Condition = { ifVersion?: number }

/** Values by key, each at a version that every write moves. */
export function versioned(values: Map<string, unknown>, versions = new Map<string, number>()) {
  const versionOf = (key: string) =>
    values.has(key) ? (versions.get(key) ?? 1) : 0

  return {
    read: (key: string) => ({ value: values.get(key), version: versionOf(key) }),
    write: (key: string, value: unknown, { ifVersion }: Condition = {}) => {
      const isSet = ifVersion === undefined || ifVersion === versionOf(key)

      if (isSet) {
        versions.set(key, (versions.get(key) ?? 1) + 1)
        values.set(key, structuredClone(value))
      }

      return { isSet, version: versionOf(key) }
    },
  }
}

const storeVersions = new WeakMap<object, Map<string, number>>()

/** Where a session is: its root, and the copies git knows by their main. */
export type Seat = {
  root?: string
  id?: string
  git?: Record<string, string>
}

/** What git says of `path`: the nearest copy holding it, or null. */
export function copyOf(git: Record<string, string>, path: string) {
  const [root] = Object.keys(git)
    .filter(top => `${path}/`.startsWith(`${top}/`))
    .sort((a, b) => b.length - a.length)

  return root === undefined
    ? null
    : {
        vcs: 'git',
        root,
        mainRoot: git[root]!,
        revision: null,
        branch: null,
        defaultBranch: null,
        remote: null,
      }
}

/**
 * A `$` over the same memory, holding `fs`, `store`, `state` and a session
 * alone, for calling a module's functions directly: a test cannot make the
 * plugin's calls itself. Two over one store are two sessions, or one resumed
 * where their ids are the same. `seat` may be changed as the test goes.
 */
export function engineOver(
  files: Files,
  store: Map<string, unknown> = new Map(),
  disk?: Disk,
  seat: Seat = {},
): EngineInterface {
  const fs = memoryFs(files, disk)
  const state = versioned(new Map())
  const versions = storeVersions.get(store) ?? new Map<string, number>()
  storeVersions.set(store, versions)
  const kept = versioned(store, versions)

  return {
    fs: {
      read: call(fs.read),
      write: call(fs.write),
      list: call(fs.list),
      exists: call(fs.exists),
      stat: call(fs.stat),
      remove: call(fs.remove),
      copy: call(fs.copy),
      rename: call(fs.rename),
    },
    store: {
      get: async (key: string, options?: { isVersioned: true }) =>
        options ? kept.read(key) : kept.read(key).value,
      set: async (key: string, value: unknown, options?: Condition) =>
        kept.write(key, value, options),
      delete: async (key: string) => {
        store.delete(key)
      },
      keys: async () => [...store.keys()],
    },
    state: {
      get: async ({ key }: { key: string }) => state.read(key),
      set: async (
        { key }: { key: string },
        value: unknown,
        options?: Condition,
      ) => state.write(key, value, options),
    },
    session: {
      root: async () => seat.root ?? '/work',
      id: async () => seat.id ?? 's1',
    },
    vcs: {
      detect: async ({ path }: { path: string }) => copyOf(seat.git ?? {}, path),
    },
  } as unknown as EngineInterface
}
