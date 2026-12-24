import type { EngineInterface } from 'claude-code'

import { readLine } from '../line/keep'
import { placeOf } from '../line/place'

const REFUSAL = 'Only the person moves the factory line. Ask them to type it.'

/** `/factory approve` and the like, however its words are quoted. */
const MOVE = /\/factory[\s"'\\]+(?:approve|accept|back|end)\b/i

/** What types or runs a command in a session of its own. */
const SESSION = /^(?:.*[\\/])?(?:claude|claude-code|tmux|screen)(?:\.exe)?$/i

const ASSIGNMENT = /^\w+=/

/** What may stand between a runner and its command. */
const NOT_COMMAND = /^(?:-.*|\w+=.*|[\d.]+[smhd]?|[A-Z_][A-Z\d_]*)$/

/** What runs the command after it, or the text it is given. */
const RUNNER =
  /^(?:.*\/)?(?:env|sudo|exec|eval|command|nohup|setsid|nice|time|timeout|xargs|script|npx|bunx|(?:ba|z|da)?sh|pwsh|start-process|if|then|do|else|while|until|!)$/i

const WORD =
  /(\\[\s\S]|'[^']*'|"(?:\\[\s\S]|[^"\\])*"|[^\s;&|(){}`"'\\]+)|([;&|(){}`\n])|\s/g

/** Bodies of here-documents, which are text and not commands. */
const HEREDOC = /<<-?\s*(['"]?)([\w-]+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\n|$)/g

/** Whether a command starts one of `SESSION`, quoted text left aside. */
function startsSession(command: string): boolean {
  let words: string[] = []
  let word = ''
  const commands = [words]
  const endWord = () => {
    if (word !== '') words.push(word)
    word = ''
  }

  for (const [, part, end] of command.replace(HEREDOC, '$3').matchAll(WORD)) {
    if (part !== undefined) {
      word += part
      continue
    }

    endWord()
    if (end !== undefined) commands.push((words = []))
  }
  endWord()

  return commands.some(
    each => isSession(each) || each.some(text => runsInside(text)),
  )
}

const unquoted = (text: string) => text.replace(/^(["'])([\s\S]*)\1$/, '$2')

/** Whether the command of these words is one of `SESSION`. */
function isSession(words: string[], isRun = false): boolean {
  const at = words.findIndex(word => !(isRun ? NOT_COMMAND : ASSIGNMENT).test(word))
  const word = words[at]

  if (word === undefined || word.startsWith('#')) return false

  const inner = unquoted(word)

  if (SESSION.test(inner)) return true
  if (RUNNER.test(inner)) return isSession(words.slice(at + 1), true)

  return isRun && inner !== word && startsSession(inner)
}

/** `$(…)` runs in double quotes too. */
const runsInside = (text: string) => {
  const at = text.indexOf('$(')

  return text.includes('"') && at >= 0 && startsSession(text.slice(at + 2))
}

/**
 * Whether a command would have another session move the line: it starts
 * claude, tmux or screen and names a move. A guard against drifting into it,
 * not a wall: a script, an alias or a move spelled in pieces gets by.
 */
export const movesTheLine = (command: string): boolean =>
  MOVE.test(command) && startsSession(command)

/** Why a shell command is refused, which is for this alone. */
export async function refusedCommand(
  $: EngineInterface,
  command: string,
): Promise<string | undefined> {
  if (!movesTheLine(command)) return undefined

  try {
    const { kind } = await readLine($, await placeOf($))

    return kind === 'none' ? undefined : REFUSAL
  } catch {
    return REFUSAL
  }
}
