import type { EngineInterface, RenderSurface } from 'claude-code'

import { activeIn } from '../checks/active'
import { areOwn } from '../line/design-acts'
import { isChildSession } from '../line/command'

/**
 * What opens a file as the person's own click on it would. None on Windows,
 * where nobody has tried one yet.
 */
async function openerOf($: EngineInterface): Promise<string | undefined> {
  const { sysname, release } = await $.session.machine()

  if (/^Darwin/.test(sysname)) return 'open'

  const hasScreen =
    ((await $.env.get('DISPLAY')) ?? (await $.env.get('WAYLAND_DISPLAY'))) !==
    undefined

  // Windows' own browser can't open a path of the Linux in it.
  return /^Linux/.test(sysname) && hasScreen && !/microsoft/i.test(release)
    ? 'xdg-open'
    : undefined
}

/**
 * Whether the person sits at the machine the files are on, as far as can be
 * told: one surface, not looked at from elsewhere. What does not settle it
 * reads as no.
 */
export async function isAtMachine(
  $: EngineInterface,
  surface: RenderSurface,
): Promise<boolean> {
  try {
    const surfaces = await $.session.surfaces()
    const { isHosted, isWorkspaceRemote } = await $.session.info()

    if (
      isHosted ||
      isWorkspaceRemote ||
      surfaces.length !== 1 ||
      surfaces[0] !== surface ||
      (surface !== 'terminal' && surface !== 'desktop')
    ) {
      return false
    }

    const signs = [
      await $.env.get('SSH_CONNECTION'),
      await $.env.get('SSH_TTY'),
      await $.env.get('CLAUDE_CODE_REMOTE'),
    ]

    return signs.every(sign => sign === undefined)
  } catch {
    return false
  }
}

/** Whether a press can open a file in the person's own browser. */
export async function canOpen(
  $: EngineInterface,
  surface: RenderSurface,
): Promise<boolean> {
  return (
    (await isAtMachine($, surface)) &&
    !(await isChildSession($)) &&
    (await openerOf($).catch(() => undefined)) !== undefined
  )
}

/**
 * Opens a mockup in the browser, for the person's press alone. `path` is from
 * `.factory/`, and only a file that is in the design itself is opened, and
 * only one that is a still page as it is now: their browser would run its code.
 */
export async function openFile(
  $: EngineInterface,
  home: string,
  path: string,
): Promise<void> {
  const opener = await openerOf($)

  if (
    opener === undefined ||
    !/^design\/(screens|variants)\/[a-z0-9-]+\.html$/.test(path) ||
    !(await areOwn($, home, [path]))
  ) {
    return
  }

  const file = `${home}/.factory/${path}`

  if (activeIn(await $.fs.read(file)).length > 0) return

  // The path stands beside the button for where nothing comes of it.
  await $.process.run([opener, file], { timeoutMs: 10_000 }).catch(() => undefined)
}
