import type {
  AgentSpawnInput,
  AgentSpawnResult,
  EngineInterface,
} from 'claude-code'

import type { Critique, Finding, Judging, Line } from '../../types'
import { fingerprint, isRecord, keepRecord, readLine } from './keep'
import { critiqueKey, placeOf } from './place'

const JUDGING = { plugin: 'factory', key: 'judging' } as const

const CRITIC = 'factory:design-critic'

/** What Claude is sent for one; its turn is known by it. */
export const RUN_CRITIQUE =
  'Run a critique of the design: have factory:design-critic judge it, and keep what it answers for the studio.'

/** What a critique scores, in the order it is told in. */
export const AREAS: readonly Finding['area'][] = [
  'hierarchy',
  'spacing',
  'type',
  'colour',
  'consistency',
  'accessibility',
  'flow',
]

export const MOST_FINDINGS = 10

export const isArea = (value: unknown): value is Finding['area'] =>
  (AREAS as readonly unknown[]).includes(value)

/** The most characters kept of one finding: all projects share the store. */
const LONGEST = 1000

/**
 * How long after what should have brought it nothing may come of a critique: a
 * critic that went on beside the chat reports in a turn that begins by itself.
 */
const COMES_WITHIN_MS = 60_000

function cut(text: string): string {
  const all = Array.from(text)

  return all.length > LONGEST ? `${all.slice(0, LONGEST - 1).join('')}…` : text
}

/** The critique as it was kept, or undefined for what is none. */
function critiqueFrom(value: unknown): Critique | undefined {
  if (!isRecord(value) || !isRecord(value.scores)) return undefined

  const { scores, findings, systemVersion, print, at } = value
  const isWhole =
    AREAS.every(area => [1, 2, 3, 4, 5].includes(scores[area] as number)) &&
    Array.isArray(findings) &&
    findings.every(
      each =>
        isRecord(each) &&
        isArea(each.area) &&
        typeof each.text === 'string' &&
        (each.title === undefined || typeof each.title === 'string') &&
        (each.part === undefined || typeof each.part === 'string') &&
        (each.screen === undefined || typeof each.screen === 'string'),
    ) &&
    typeof systemVersion === 'number' &&
    (print === undefined || typeof print === 'string') &&
    (at === undefined || typeof at === 'number')

  return isWhole ? (value as unknown as Critique) : undefined
}

/** The last critique of the project's design, whichever session had it run. */
export async function critiqueOf(
  $: EngineInterface,
  home: string,
): Promise<Critique | undefined> {
  return critiqueFrom(
    await $.store.get(critiqueKey(home)).catch(() => undefined),
  )
}

/** Keeps a critique with the line, for it to outlive the session. */
export async function putCritique(
  $: EngineInterface,
  home: string,
  { findings, ...critique }: Critique,
): Promise<void> {
  await keepRecord($, home, () =>
    $.store.set(critiqueKey(home), {
      ...critique,
      findings: findings
        .slice(0, MOST_FINDINGS)
        .map(({ text, ...finding }) => ({ ...finding, text: cut(text) })),
    }),
  )
  $.ui.invalidate('ui.render')
}

/** Forgets what was made of a design that is no more, or is to be again. */
export async function forgetCritique(
  $: EngineInterface,
  home: string,
): Promise<void> {
  await $.store.delete(critiqueKey(home))
  // One still on its way is of that design too.
  await change($, now => now && { ...now, is: 'void' })
}

/** Changes the note of the critique that runs; undefined leaves it. */
async function change(
  $: EngineInterface,
  to: (now: Judging | null) => Judging | null | undefined,
): Promise<void> {
  for (;;) {
    const { value, version } = await $.state.get(JUDGING)
    const next = to(value ?? null)

    if (next === undefined || next === (value ?? null)) return

    const { isSet } = await $.state.set(JUDGING, next, { ifVersion: version })

    if (isSet) return
  }
}

const isRunning = (now: Judging | null | undefined): now is Judging =>
  now != null && now.is !== 'void' && now.is !== 'over'

/**
 * The same, once nothing runs any more: its print is for what comes late. Of
 * one that never began nothing comes.
 */
const over = ({ id, is, turn, print, systemVersion }: Judging): Judging | null =>
  is === 'asked'
    ? null
    : {
        id,
        is: 'over',
        turn,
        systemVersion,
        ...(print !== undefined && { print }),
      }

/** The critique that is asked for or runs; undefined where none does. */
export async function judgingNow(
  $: EngineInterface,
): Promise<Judging | undefined> {
  const { value } = await $.state.get(JUDGING)

  return isRunning(value) ? value : undefined
}

async function turnNow($: EngineInterface) {
  const { value } = await $.state.get({ plugin: 'factory', key: 'turn' })

  return value ?? { count: 0, isRunning: false }
}

/** The design as it is judged: one at work gets its number once it is ready. */
async function judged(
  $: EngineInterface,
  home: string,
  { status, systemVersion }: Line,
): Promise<Pick<Critique, 'print' | 'systemVersion'>> {
  const print = await fingerprint($, home, 'design').catch(() => undefined)

  return {
    ...(print !== undefined && { print }),
    systemVersion:
      status.design === 'working' ? systemVersion + 1 : systemVersion,
  }
}

/** Notes that the person asks for one; `id` is that of what is asked. */
export async function noteJudgeAsked(
  $: EngineInterface,
  home: string,
  line: Line,
  id: string,
): Promise<void> {
  const of = await judged($, home, line)
  const { count } = await turnNow($)

  await change($, () => ({ ...of, id, is: 'asked', turn: count }))
}

/** Notes that the prompt for it was taken, and that it will not begin. */
export async function noteJudgeTaken(
  $: EngineInterface,
  id: string,
): Promise<void> {
  await change($, now =>
    now?.id === id && now.is === 'asked' ? { ...now, isTaken: true } : undefined,
  )
}

export async function noteJudgeDropped(
  $: EngineInterface,
  id: string,
): Promise<void> {
  await change($, now => (now?.id === id && !now.agent ? null : undefined))
}

/**
 * Sees whether the turn that begins with `text` is the one it was asked for in;
 * `isAgain` where that was dropped, and the person typed it now. Any other turn
 * is no concern of a critique.
 */
export async function noteJudgeTurn(
  $: EngineInterface,
  text: string,
  isAgain: boolean,
): Promise<void> {
  const { count } = await turnNow($)

  if (isAgain) {
    const { home } = await placeOf($)
    const kept = await readLine($, await placeOf($))

    if (kept.kind !== 'line' || kept.line.station === 'brief') return

    await noteJudgeAsked($, home, kept.line, crypto.randomUUID())
  }

  if (!isAgain && !text.includes(RUN_CRITIQUE)) return

  await change($, now =>
    now?.is === 'asked' ? { ...now, is: 'begun', turn: count } : undefined,
  )
}

/**
 * Lets an agent start, and where it is the critic notes what it judges: the
 * design as it is now, whoever asked for it and whatever is changed meanwhile.
 */
export async function withCritic(
  $: EngineInterface,
  { subagentType, background }: AgentSpawnInput,
  start: () => Promise<AgentSpawnResult>,
): Promise<AgentSpawnResult> {
  if (subagentType !== CRITIC) return start()

  const of = await readLine($, await placeOf($))
    .then(async kept =>
      kept.kind === 'line' && kept.line.station !== 'brief'
        ? judged($, (await placeOf($)).home, kept.line)
        : undefined,
    )
    .catch(() => undefined)
  const started = await start()
  const { agentId } = started

  if (of && agentId !== undefined) {
    const { count } = await turnNow($)

    await change($, now => ({
      ...of,
      id: isRunning(now) ? now.id : agentId,
      is: 'begun',
      turn: count,
      agent: agentId,
      ...(background && { isBeside: true }),
    })).catch(() => undefined)
  }

  return started
}

/** Notes that an agent is through: the critic's words are Claude's to pass on. */
export async function noteCriticOver(
  $: EngineInterface,
  agentId: string,
): Promise<void> {
  const { count, isRunning } = await turnNow($)

  await change($, now => {
    if (now?.agent !== agentId) return undefined

    const { agent: _, isBeside, ...rest } = now

    // One beside the chat is told of in a turn that begins after it.
    return { ...rest, turn: isBeside || !isRunning ? count + 1 : count }
  })
  await lookForCritique($)
}

/** Settles it at the end of its own turn, whatever came of it there. */
export async function noteJudgeTurnOver($: EngineInterface): Promise<void> {
  const { count } = await turnNow($)

  await change($, now =>
    isRunning(now) && now.is !== 'asked' && !now.agent && count >= now.turn
      ? over(now)
      : undefined,
  )
  await lookForCritique($)
}

/** Whether the critic still runs, for Claude Code to know best. */
async function isCriticRunning(
  $: EngineInterface,
  agentId: string | undefined,
): Promise<boolean> {
  if (agentId === undefined) return false

  const agents = await $.agent.list().catch(() => undefined)

  return (
    agents === undefined ||
    agents.some(({ id, status }) => id === agentId && status === 'running')
  )
}

/**
 * Looks, a good while after, whether something still comes of it: a prompt that
 * waited can be dropped without a word, and a critic stopped by hand.
 */
async function lookForCritique($: EngineInterface): Promise<void> {
  const { value } = await $.state.get(JUDGING)

  if (!isRunning(value)) return

  $.clock.after(COMES_WITHIN_MS, () => {
    void settle($, value.id).catch(() => undefined)
  })
}

async function settle($: EngineInterface, id: string): Promise<void> {
  const { value } = await $.state.get(JUDGING)
  const { isRunning: isTurn } = await turnNow($)

  if (!isRunning(value) || value.id !== id || isTurn) return
  // Not answered yet: its own answer tells what became of it.
  if (value.is === 'asked' && !value.isTaken) return
  if (await isCriticRunning($, value.agent)) return

  await change($, now => (now?.id === id ? over(now) : undefined))
}

/** As a session begins: only a critic that runs is left of an earlier one. */
export async function noteJudgeStart($: EngineInterface): Promise<void> {
  const { value } = await $.state.get(JUDGING)

  if (isRunning(value) && !(await isCriticRunning($, value.agent))) {
    await change($, now => (now?.id === value.id ? over(now) : undefined))
  }
}

/**
 * What a critique handed in now is of; undefined where it is of a line that is
 * over. One that comes late is of the design that was judged all the same, and
 * one that nothing is known of is of the design as it is.
 */
export async function takeJudged(
  $: EngineInterface,
  home: string,
  line: Line,
): Promise<Pick<Critique, 'print' | 'systemVersion'> | undefined> {
  const { value } = await $.state.get(JUDGING)

  await change($, () => null)

  if (value?.is === 'void') return undefined
  if (!value) return judged($, home, line)

  const { print, systemVersion } = value

  return { ...(print !== undefined && { print }), systemVersion }
}
