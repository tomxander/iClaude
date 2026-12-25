import type { EngineInterface } from 'claude-code'

import { readLine } from '../line/keep'
import { isApprovable } from '../line/moves'
import { placeOf } from '../line/place'

const REFUSAL =
  'Only the person moves the factory line: ask them to type it. If this command only mentions such a command, run that part on its own.'

const NO_KEYS =
  'Only the person approves, by typing or by a button in the factory pane, so no keys can be sent to a terminal while the line waits for the brief or the design. Run the command itself, or ask the person to type it.'

/** `/factory approve` and the like, however its words are quoted. */
const MOVE = /\/factory[\s"'\\]+(?:approve|accept|back|end)\b/i

/** What types or runs a command in a session of its own. */
const SESSION = /^(?:.*[\\/])?(?:claude(?:-code)?(?:@[^\s/]+)?|tmux|screen)(?:\.exe)?$/i

const ASSIGNMENT = /^\w+=/

/** What may stand between a runner and its command. */
const NOT_COMMAND = /^(?:-.*|\w+=.*|[\d.]+[smhd]?|[A-Z_][A-Z\d_]*)$/

/** An option that may take the word after it, as `sudo -u me`. */
const TAKES_VALUE = /^-(?:[aCdEghkILnpPRsTuU]|-(?:user|group|chdir|package|signal))$/

/** What runs the command after it, or the text it is given. */
const RUNNER =
  /^(?:.*\/)?(?:env|sudo|exec|eval|command|nohup|setsid|nice|time|timeout|xargs|stdbuf|script|npx|bunx|npm|pnpm|yarn|bun|dlx|x|(?:ba|z|da)?sh|pwsh|start-process|if|then|do|else|while|until|!)$/i

/** A part of a word, an operator with the space after it, or a separator. */
const WORD =
  /(\\[\s\S]|'[^']*'|"(?:\\[\s\S]|[^"\\])*"|[^\s;&|(){}`"'\\<>]+)|(&?[<>]+[&|]?[^\S\n]*)|([;&|(){}`\n])|\s/g

/** Bodies of here-documents, which are text and not commands. */
const HEREDOC = /<<-?\s*(['"]?)([\w-]+)\1((?:\\\r?\n|[^\n])*)\n[\s\S]*?\n\s*\2(?=\n|$)/g

/** The command without here-documents, its continued lines made one. */
const joined = (command: string, tool: string) =>
  tool === 'PowerShell'
    ? // There a backslash ends a path, and a backtick continues the line.
      command.replace(/`\r?\n/g, ' ').replace(/\\(?=\r?\n)/g, '/')
    : command.replace(HEREDOC, '$3').replace(/\\\r?\n/g, '')

/** Whether what is started, by its name and the words after it, is meant. */
type IsMeant = (name: string, args: string[]) => boolean

/**
 * Whether a command starts one of `SESSION` that is meant, quoted text left
 * aside.
 */
function startsSession(command: string, isMeant: IsMeant = () => true): boolean {
  let words: string[] = []
  let word = ''
  let isTarget = false
  const commands = [words]
  const endWord = () => {
    // Where a redirect goes to is no part of the command.
    if (word !== '' && !isTarget) words.push(word)
    if (word !== '') isTarget = false
    word = ''
  }

  for (const [, part, redirect, end] of command.matchAll(WORD)) {
    if (part !== undefined) {
      word += part
      continue
    }

    // The number in `2>` belongs to the redirect.
    if (redirect !== undefined && /^\d$/.test(word)) word = ''
    endWord()
    isTarget = redirect !== undefined || (isTarget && end === undefined)
    if (end !== undefined) commands.push((words = []))
  }
  endWord()

  return commands.some(
    each =>
      isSession(each, isMeant) || each.some(text => runsInside(text, isMeant)),
  )
}

const unquoted = (text: string) => text.replace(/^(["'])([\s\S]*)\1$/, '$2')

/** Whether the command of these words is one of `SESSION`, run by another too. */
function isSession(words: string[], isMeant: IsMeant): boolean {
  let isRun = false
  let isValue = false

  for (const [at, word] of words.entries()) {
    const inner = unquoted(word)

    if (word.startsWith('#')) return false
    if (SESSION.test(inner)) return isMeant(inner, words.slice(at + 1))

    if (RUNNER.test(inner)) {
      isRun = true
      isValue = false
    } else if (!isRun) {
      if (!ASSIGNMENT.test(word)) return false
    } else {
      if (inner !== word && startsSession(inner, isMeant)) return true
      if (!isValue && !NOT_COMMAND.test(word)) return false

      isValue = !isValue && TAKES_VALUE.test(word)
    }
  }

  return false
}

/** `$(…)` runs in double quotes too. */
const runsInside = (text: string, isMeant: IsMeant) => {
  const at = text.indexOf('$(')

  return text.includes('"') && at >= 0 && startsSession(text.slice(at + 2), isMeant)
}

/**
 * Whether a command would have another session move the line: it starts
 * claude, tmux or screen and names a move. A guard against drifting into it,
 * not a wall: a script, an alias or a move spelled in pieces gets by.
 */
export const movesTheLine = (command: string, tool = 'Bash'): boolean =>
  MOVE.test(command) && startsSession(joined(command, tool))

/** The options of tmux itself that take the word after them. */
const TMUX_VALUE = /^-[2CDlNuUvV]*[cfLST]$/

/** What `word` is short for: tmux takes any start that only one command has. */
const isShortFor = (whole: string, least: string, word: string) =>
  word.startsWith(least) && whole.startsWith(word)

const isTmuxTyping = (word: string) =>
  word === 'send' ||
  word === 'pasteb' ||
  isShortFor('send-keys', 'send-k', word) ||
  isShortFor('paste-buffer', 'pa', word)

/** The commands of one tmux call, which `\;` parts. */
function isTypedByTmux(args: string[]): boolean {
  let isCommand = true
  let isValue = false

  for (const arg of args) {
    if (isCommand && isValue) {
      isValue = false
    } else if (isCommand && arg.startsWith('-')) {
      isValue = TMUX_VALUE.test(arg)
    } else if (isCommand) {
      if (isTmuxTyping(arg)) return true

      isCommand = false
    }

    if (arg.endsWith(';')) isCommand = true
  }

  return false
}

/** `screen -X` takes one command, for a session that is running. */
const isTypedByScreen = (args: string[]) => {
  const at = args.findIndex(arg => /^-\w*X$/.test(arg))

  return at >= 0 && ['stuff', 'paste', 'process'].includes(args[at + 1] ?? '')
}

/** Whether this is tmux or screen typing into a session that is running. */
const isTyping: IsMeant = (name, words) => {
  const end = words.findIndex(word => word.startsWith('#'))
  const args = words
    .slice(0, end < 0 ? words.length : end)
    .map(word => word.replace(/["'\\]/g, ''))

  return /tmux(?:\.exe)?$/i.test(name)
    ? isTypedByTmux(args)
    : /screen(?:\.exe)?$/i.test(name) && isTypedByScreen(args)
}

/**
 * Whether a command sends keys to a terminal, where the factory's pane may be
 * open: a press of its button names no move. No wall either.
 */
export const sendsKeys = (command: string, tool = 'Bash'): boolean =>
  startsSession(joined(command, tool), isTyping)

/** Why a shell command is refused, which is for these two alone. */
export async function refusedCommand(
  $: EngineInterface,
  command: string,
  tool: string,
): Promise<string | undefined> {
  const isMove = movesTheLine(command, tool)

  if (!isMove && !sendsKeys(command, tool)) return undefined

  const refusal = isMove ? REFUSAL : NO_KEYS

  try {
    const kept = await readLine($, await placeOf($))

    if (kept.kind === 'none') return undefined

    // Past Design no button moves the line.
    return isMove || kept.kind === 'damaged' || isApprovable(kept.line.station)
      ? refusal
      : undefined
  } catch {
    return refusal
  }
}
