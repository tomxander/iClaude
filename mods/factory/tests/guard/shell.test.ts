import { describe, expect, test } from 'claude-code/testing'

import { movesTheLine } from '../../hooks/guard/shell'
import { atBuild, atDesign, designReady } from '../fixtures/lines'
import { atTable } from '../fixtures/person'

const REFUSAL =
  'Only the person moves the factory line: ask them to type it. If this command only mentions such a command, run that part on its own.'

const MOVES = [
  'claude -p "/factory approve"',
  "claude -p '/factory  back brief' </dev/null",
  'env -u CLAUDE_CODE_CHILD_SESSION -u CLAUDECODE claude -p "/factory approve"',
  'cd /work && FOO=1 timeout 60 /usr/local/bin/claude -p "/factory end"',
  'echo "/factory approve" | claude -p',
  'tmux send-keys -t one "/factory approve" Enter',
  "tmux send-keys -t one '/factory' ' accept' Enter",
  'screen -S one -X stuff "/factory approve\n"',
  "bash -c 'claude -p \"/factory approve\"'",
  'out=$(claude -p "/factory approve")',
  'echo "$(claude -p \'/factory approve\')"',
  'npx @anthropic-ai/claude-code -p "/factory approve"',
  'if true; then claude -p "/factory approve"; fi',
  'P="/factory approve"\nclaude -p "$P"',
  'cd /work && \\\nclaude -p "/factory approve"',
  'env -u CLAUDE_CODE_CHILD_SESSION -u CLAUDECODE \\\n  claude -p "/factory approve"',
  'timeout 60 \\\r\nclaude -p "/factory approve"',
  'sleep 2 && \\\ntmux send-keys -t one "/factory approve" Enter',
  "cat <<'E' > a.txt && \\\nclaude -p '/factory approve'\ntext\nE",
  'out=`date`\nclaude -p "/factory approve"',
  'npx -y @anthropic-ai/claude-code@latest -p "/factory approve"',
  'npx @anthropic-ai/claude-code@2.1.358 -p "/factory approve"',
  'npm exec claude -- -p "/factory approve"',
  'pnpm dlx @anthropic-ai/claude-code -p "/factory approve"',
  'yarn dlx @anthropic-ai/claude-code -p "/factory approve"',
  'bun x claude -p "/factory approve"',
  'env -C /work claude -p "/factory approve"',
  'sudo -u me claude -p "/factory approve"',
  'sudo -n claude -p "/factory approve"',
  'stdbuf -oL claude -p "/factory approve"',
  '</dev/null claude -p "/factory approve"',
  '2>&1 >out.txt claude -p "/factory approve"',
]

const POWERSHELL = [
  'cd C:\\work; `\nclaude -p "/factory approve"',
  'cd C:\\\nclaude -p "/factory approve"',
  'Start-Process claude -ArgumentList "/factory approve"',
]

const MENTIONS = [
  'grep -rn "/factory approve" .',
  'grep -rn "claude -p \'/factory approve\'" docs',
  'git commit -m "claude: ask for /factory approve"',
  'git commit -m "say it; claude /factory approve"',
  "git commit -F - <<'E'\nclaude no longer runs\nclaude -p \"/factory approve\"\nE",
  'echo "type /factory approve in claude"',
  'cat claude.md # claude /factory approve',
  'ls tmux; echo /factory end',
  'claude --version',
  'claude -p "/factory status"',
  'claude -p "/factory a tip calculator"',
  'tmux ls',
  'npm install claude-code # then /factory approve',
  'echo "/factory approve" > claude',
  'echo "/factory approve" \\\n  claude',
  'grep -rl "/factory approve" . | xargs grep claude',
  'if grep -q claude a.md; then echo "/factory approve"; fi',
]

describe('a command that would move the line for the person', () => {
  for (const command of MOVES) {
    test(`is known: ${command}`, () => {
      expect(movesTheLine(command)).toBe(true)
    })
  }

  for (const command of MENTIONS) {
    test(`is not a mention: ${command}`, () => {
      expect(movesTheLine(command)).toBe(false)
    })
  }

  for (const command of POWERSHELL) {
    test(`is known in PowerShell: ${command}`, () => {
      expect(movesTheLine(command, 'PowerShell')).toBe(true)
    })
  }

  test('is refused while there is a line, in every shell tool', async ($, on) => {
    const { ran } = await atTable(on, designReady())

    const command = MOVES[0]!
    const answers = [
      await $.tool.call({ tool: 'Bash', command }),
      await $.tool.call({ tool: 'PowerShell', command }),
      await $.tool.call({
        tool: 'Monitor',
        command,
        description: 'wait',
        timeout_ms: 1000,
      }),
    ]
    expect(answers.map(({ deny }) => deny)).toEqual([REFUSAL, REFUSAL, REFUSAL])
    expect(ran).toEqual([])
    for (const command of MENTIONS) {
      expect((await $.tool.call({ tool: 'Bash', command })).deny).toBeUndefined()
    }
  })

  test('keys are not sent to a terminal while a button could approve', async ($, on) => {
    const { ran } = await atTable(on, designReady())
    const typing = [
      'tmux send-keys -t main C-x Tab Tab Enter',
      'sleep 1 && tmux send -t main Enter',
      'tmux paste-buffer -t main',
      "screen -S main -X stuff $'\\n'",
      'tmux send-k Enter',
      "tmux 'send-keys' Enter",
      'tmux -L one -f /dev/null paste-b',
      'tmux selectp -t 1 \\; send Enter',
      'screen -X paste .',
      'sudo tmux pasteb',
    ]

    for (const command of typing) {
      expect((await $.tool.call({ tool: 'Bash', command })).deny).toMatch(
        /Only the person approves.*no keys/,
      )
    }
    expect(ran).toEqual([])

    for (const command of [
      'tmux ls',
      'tmux new-session -d "node send.js"',
      'echo "tmux send-keys"',
      'git send-email x.patch',
      'claude -p "write a page that can send a message"',
      'tmux kill-server; git commit -m "add send button"',
      'tmux new-session -d -s send',
      'tmux rename-window stuff',
      'screen -S stuff -d -m npm test',
      'tmux ls # then send',
    ]) {
      expect((await $.tool.call({ tool: 'Bash', command })).deny).toBeUndefined()
    }
  })

  test('from Build on keys may be sent', async ($, on) => {
    await atTable(on, atBuild())
    const command = 'tmux send-keys -t dev "npm test" Enter'

    expect((await $.tool.call({ tool: 'Bash', command })).deny).toBeUndefined()
  })

  test('without a line it is nobody’s business', async ($, on) => {
    await atTable(on)

    expect(
      (await $.tool.call({ tool: 'Bash', command: MOVES[0]! })).result,
    ).toBe('ran')
  })

  test('where the line can’t be read it is refused', async ($, on) => {
    await atTable(on, atDesign(), { isLocked: () => true })

    expect(
      (await $.tool.call({ tool: 'Bash', command: MOVES[0]! })).deny,
    ).toBe(REFUSAL)
  })
})
