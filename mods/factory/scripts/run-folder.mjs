// The folder a run keeps its Chrome's profile in, and those of runs that were
// killed before they could take theirs away.

import { mkdtempSync, writeFileSync } from 'node:fs'
import { lstat, readFile, readdir, readlink, rm } from 'node:fs/promises'
import { hostname, tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'

const PREFIX = 'factory-chrome-'
const NAME = /^factory-chrome-[A-Za-z0-9]{6}$/
const OWNER = 'owner.json'

export const profileIn = folder => join(folder, 'profile')

/** Makes a folder for this run, at once: no signal comes in between. */
export const makeFolder = () => mkdtempSync(join(tmpdir(), PREFIX))

/** Notes who holds the folder: this script, and its Chrome once it runs. */
export const noteOwner = (folder, chrome) =>
  writeFileSync(
    join(folder, OWNER),
    JSON.stringify({
      host: hostname(),
      pids: [process.pid, ...(chrome ? [chrome] : [])],
    }),
  )

const remove = folder =>
  rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })

/**
 * Takes a run's folder away, with the one Chrome makes for its socket in the
 * temporary folder and leaves behind when it is ended the hard way.
 */
export async function removeFolder(folder) {
  const socket = await readlink(join(profileIn(folder), 'SingletonSocket')).catch(
    () => undefined,
  )
  const home = socket && dirname(socket)

  if (
    home &&
    dirname(home) === tmpdir() &&
    /^(org\.chromium\.Chromium|com\.google\.Chrome|\.org\.chromium\.Chromium|\.com\.google\.Chrome)\.\w+$/.test(
      basename(home),
    )
  ) {
    await remove(home)
  }
  await remove(folder)
}

async function isRunning(pid) {
  try {
    process.kill(pid, 0)

    // One that has ended may keep its number until its parent asks for it.
    const state = await readFile(`/proc/${pid}/stat`, 'utf8').catch(() => '')

    return !/\) [ZX] /.test(state)
  } catch (error) {
    // Of someone else, and so running.
    return error.code !== 'ESRCH'
  }
}

/** Whether a folder is one of ours, on this machine, that no process holds. */
async function isLeft(folder) {
  const found = await lstat(folder)
  const isOwn = !process.getuid || found.uid === process.getuid()

  if (!found.isDirectory() || !isOwn) return false

  const { host, pids } = JSON.parse(await readFile(join(folder, OWNER), 'utf8'))

  const isTold =
    host === hostname() &&
    Array.isArray(pids) &&
    pids.length > 0 &&
    pids.every(pid => Number.isInteger(pid) && pid > 0)

  return isTold && !(await Promise.all(pids.map(isRunning))).includes(true)
}

/** Takes away the folders of earlier runs that were killed. */
export async function sweep() {
  const names = await readdir(tmpdir()).catch(() => [])

  await Promise.all(
    names
      .filter(name => NAME.test(name))
      .map(async name => {
        const folder = join(tmpdir(), name)

        // One that does not say whose it is stays.
        if (await isLeft(folder).catch(() => false)) {
          await removeFolder(folder).catch(() => undefined)
        }
      }),
  )
}
