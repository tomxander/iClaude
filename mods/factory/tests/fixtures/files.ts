import type { EngineInterface, FsEntry, On } from 'claude-code'

type Answer<T> = { value: T } | { deny: string }

const missing = (path: string) => ({
  deny: `no such file ${path} failed: ENOENT`,
})

/**
 * `$.fs` over the named files (absolute path to text); a folder is there while
 * a file is under it. Writes and removals change `files` itself.
 */
function memoryFs(files: Record<string, string>) {
  const under = (path: string) =>
    Object.keys(files).filter(name => name.startsWith(`${path}/`))
  const isThere = (path: string) => path in files || under(path).length > 0

  return {
    read: (path: string): Answer<string> => {
      const text = files[path]

      return text === undefined ? missing(path) : { value: text }
    },
    write: (path: string, text: string): Answer<undefined> => {
      files[path] = text

      return { value: undefined }
    },
    list: (path: string): Answer<FsEntry[]> => {
      if (!isThere(path)) return missing(path)

      const names = new Set(
        under(path).map(name => name.slice(path.length + 1).split('/')[0]!),
      )

      return {
        value: [...names].map(name => {
          const text = files[`${path}/${name}`]

          return {
            name,
            kind: text === undefined ? 'dir' : 'file',
            size: text?.length ?? 0,
            mtimeMs: 0,
            isLink: false,
          }
        }),
      }
    },
    exists: (path: string): Answer<boolean> => ({ value: isThere(path) }),
    stat: (path: string): Answer<{
      kind: 'file' | 'dir'
      size: number
      mtimeMs: number
      isLink: boolean
    }> =>
      isThere(path)
        ? {
            value: {
              kind: path in files ? 'file' : 'dir',
              size: files[path]?.length ?? 0,
              mtimeMs: 0,
              isLink: false,
            },
          }
        : missing(path),
    remove: (path: string): Answer<undefined> => {
      if (!(path in files)) return missing(path)

      delete files[path]

      return { value: undefined }
    },
  }
}

/** Answers the plugin's `$.fs` calls from memory. */
export function filesIn(on: On, files: Record<string, string>) {
  const fs = memoryFs(files)

  on('fs.read', (_$, e) => fs.read(e.path))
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
 * A `$` over the same memory, holding `fs` and `store` alone, for calling a
 * module's functions directly: a test cannot make the plugin's calls itself.
 */
export function engineOver(
  files: Record<string, string>,
  store: Map<string, unknown> = new Map(),
): EngineInterface {
  const fs = memoryFs(files)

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
      set: async (key: string, value: unknown) => {
        store.set(key, structuredClone(value))
      },
      delete: async (key: string) => {
        store.delete(key)
      },
    },
  } as unknown as EngineInterface
}
