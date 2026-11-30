// The stamped sessions of one wdio_fix_run round: attempts and steps (SPEC-fixjobs-metrics) — PURE.
// sessions: [{ sessionId, runtime, startedAt, endedAt, usage }], usage null (no transcript) or
// { main, active, subagents: [{ task, usage, active }] } already clipped to the stamp window (the qa-test-run
// shape). A session overlapping the round is one attempt over the overlap; it keeps only the usage entries
// and active intervals inside the round's (start, end] (rounds.mjs inRound), so no entry is counted twice.
// A Claude transcript or a Codex rollout is priced (writeIo reads both, in the same shape); any other runtime is
// cost unavailable, its usage, when it reported any, kept for tokens only. An unpriced model is unavailable, never $0. Steps are lib/task-metrics stepsOf over the round's stage
// windows; usage outside every stage is the `(between steps)` step.
import { costRow } from '../../../../../lib/run-trace/usage/usageCost.mjs'
import { stepsOf } from '../../../../../lib/task-metrics/ownCost.mjs'
import { withThinkingEffort } from '../../../../../lib/task-metrics/thinkingEffort.mjs'
import { inRound } from './rounds.mjs'

const PRICED_RUNTIMES = Object.freeze(['claude', 'codex'])
const ms = (iso) => Date.parse(iso)
const later = (a, b) => (ms(a) >= ms(b) ? a : b)
const earlier = (a, b) => (ms(a) <= ms(b) ? a : b)
const tokenTotal = (t) => t.input + t.output + t.cacheRead + t.cacheCreation

const listIn = (round, list) => (Array.isArray(list) ? list.filter((item) => inRound(round, item.ts)) : null)

const usageIn = (round, usage) => ({
  main: listIn(round, usage.main) ?? [],
  active: listIn(round, usage.active),
  subagents: (usage.subagents ?? []).map((s) => ({ usage: listIn(round, s.usage) ?? [], active: listIn(round, s.active) ?? [] })),
})

const allEntries = (usage) => [...usage.main, ...usage.subagents.flatMap((s) => s.usage)]

const windowOf = (round, session, recordedAt) => {
  const endedAt = session.endedAt ?? recordedAt
  return {
    startedAt: round.start === null ? session.startedAt : later(session.startedAt, round.start),
    endedAt: round.end === null ? endedAt : earlier(endedAt, round.end),
  }
}

const sliceOf = ({ round, recordedAt, rates }) => (session) => {
  const window = windowOf(round, session, recordedAt)
  const usage = session.usage ? usageIn(round, session.usage) : null
  const priced = PRICED_RUNTIMES.includes(session.runtime) && usage !== null
  return {
    window, usage, usd: priced ? costRow(allEntries(usage), rates).usd : null,
    effort: session.usage?.thinkingEffort ?? null, sessionModel: session.usage?.sessionModel ?? null,
  }
}

// A session overlaps the round when their windows meet; a zero-length meeting counts only with usage in it.
const meets = (slice) => ms(slice.window.startedAt) < ms(slice.window.endedAt)
  || (ms(slice.window.startedAt) === ms(slice.window.endedAt) && (slice.usage ? allEntries(slice.usage).length > 0 : false))

/** round, sessions, recordedAt, rates → the round's slices [{ window, usage, usd, effort }] in session order. */
export const slicesIn = ({ round, sessions, recordedAt, rates }) => sessions.map(sliceOf({ round, recordedAt, rates })).filter(meets)

/** The model with the most tokens in the slices' main threads (else any thread), else the session's own model, or 'unknown'. */
export const modelOf = (slices, rates) => {
  const usages = slices.map((s) => s.usage).filter(Boolean)
  const top = (entries) => Object.entries(costRow(entries, rates).byModel)
    .sort((a, b) => tokenTotal(b[1].tokens) - tokenTotal(a[1].tokens))[0]?.[0] ?? null
  return top(usages.flatMap((u) => u.main)) ?? top(usages.flatMap(allEntries))
    ?? slices.map((s) => s.sessionModel).find(Boolean) ?? 'unknown'
}

const seconds = (from, to) => Math.max(0, Math.round((ms(to) - ms(from)) / 1000))

/** slice, n, outcome, rates → a session attempt; its cost is null unless the slice is priced; thinking_effort when known. */
export const sliceAttempt = ({ slice, n, outcome, rates }) => withThinkingEffort({
  n, kind: 'session', started_at: slice.window.startedAt, ended_at: slice.window.endedAt, outcome,
  model: modelOf([slice], rates), elapsed_seconds: seconds(slice.window.startedAt, slice.window.endedAt),
  llm_cost_usd: slice.usd, cost_source: slice.usd === null ? 'unavailable' : 'transcript',
}, slice.effort)

const mergedUsage = (usages) => {
  const subagents = usages.flatMap((u) => u.subagents)
  const usage = { main: usages.flatMap((u) => u.main), subagents: subagents.map((s) => ({ stage: null, usage: s.usage })) }
  const timed = usages.length > 0 && usages.every((u) => u.active !== null)
  return { usage, active: timed ? { main: usages.flatMap((u) => u.active), subagents: subagents.map((s) => s.active) } : undefined }
}

/** slices, stage windows (stageWindows.mjs), available → steps; costs null when unavailable, tokens null when a session is unmeasured. */
export const stepsIn = ({ slices, stageWindows, available, rates }) => {
  const usages = slices.map((s) => s.usage).filter(Boolean)
  const partial = slices.length === 0 || usages.length < slices.length
  const steps = stepsOf({ ...mergedUsage(usages), stageWindows, rates })
  return steps.map((s) => ({
    ...s, llm_cost_usd: available ? s.llm_cost_usd : null, ...(partial ? { tokens: null, ai_seconds: null } : {}),
  }))
}
