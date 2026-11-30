// The wdio_author_run attempts (SPEC-author-metrics "Attempts") — PURE.
// One attempt per stamped session window on the run, in time order: kind `run` for the first, `resume`
// after. Its outcome is the halt reason when the session's last stage event is a phase_halt, else the
// stage of that last event (`stopped` with none). Each attempt prices its session's clipped usage with
// costRow; a session without usage (no transcript, another runtime) costs null (`unavailable`). It carries the
// session's thinking_effort when known (SPEC-nft-tab-layout L5). Trace
// activity outside every session window is counted (unstampedCount); with no session at all that
// activity becomes one `unstamped` attempt of unknown cost.
import { costRow } from '../../../../../lib/run-trace/usage/usageCost.mjs'
import { LLM_RATE_AUTHORITY } from '../../../../../lib/run-trace/metrics/rateAuthority.mjs'
import { withThinkingEffort } from '../../../../../lib/task-metrics/thinkingEffort.mjs'
import { haltNameOf, isHaltRecord } from './halts.mjs'

const STOPPED = 'stopped'

const ms = (iso) => Date.parse(iso)
const seconds = (from, to) => Math.max(0, Math.round((ms(to) - ms(from)) / 1000))
const tokenTotal = (t) => t.input + t.output + t.cacheRead + t.cacheCreation
const isStageEvent = (r) => typeof r?.ts === 'string' && (r.kind === 'stage' || isHaltRecord(r))

/** usage ({ main, subagents }) → every priced entry. */
export const allEntries = (usage) => [...(usage.main ?? []), ...(usage.subagents ?? []).flatMap((s) => s.usage ?? [])]

/** entries → the model with the most tokens, or null. */
export const topModelOf = (entries, rates = LLM_RATE_AUTHORITY) => Object.entries(costRow(entries, rates).byModel)
  .sort((a, b) => tokenTotal(b[1].tokens) - tokenTotal(a[1].tokens))[0]?.[0] ?? null

const eventOutcome = (r) => (isHaltRecord(r) ? haltNameOf(r) : r.stage)

/** trace records, optional window → the outcome of the last stage event in it. */
export const outcomeOf = (records, window = null) => {
  const inside = (r) => !window || (ms(window.startedAt) <= ms(r.ts) && ms(r.ts) <= ms(window.endedAt))
  const last = records.filter((r) => isStageEvent(r) && inside(r)).at(-1)
  return last ? eventOutcome(last) : STOPPED
}

// The model that used the most tokens in the window, else the session's own model (a window with no usage).
const sessionModelOf = (usage, rates) => topModelOf(usage.main ?? [], rates) ?? topModelOf(allEntries(usage), rates) ?? usage.sessionModel ?? null

const attemptOf = (records, rates) => (session, i) => {
  const usd = session.usage ? costRow(allEntries(session.usage), rates).usd : null
  return withThinkingEffort({
    n: i + 1, kind: i === 0 ? 'run' : 'resume', started_at: session.startedAt, ended_at: session.endedAt,
    outcome: outcomeOf(records, session), model: (session.usage && sessionModelOf(session.usage, rates)) ?? 'unknown',
    elapsed_seconds: seconds(session.startedAt, session.endedAt), llm_cost_usd: usd, cost_source: usd === null ? 'unavailable' : 'transcript',
  }, session.usage?.thinkingEffort)
}

const tracedTimes = (records) => records.map((r) => r?.ts).filter((ts) => typeof ts === 'string' && Number.isFinite(ms(ts)))

const unstampedAttempt = (records) => {
  const times = tracedTimes(records).map(ms)
  if (times.length === 0) return []
  const [from, to] = [new Date(Math.min(...times)).toISOString(), new Date(Math.max(...times)).toISOString()]
  return [{
    n: 1, kind: 'unstamped', started_at: from, ended_at: to, outcome: outcomeOf(records), model: 'unknown',
    elapsed_seconds: seconds(from, to), llm_cost_usd: null, cost_source: 'unavailable',
  }]
}

/** → how many trace records no session window [startedAt, endedAt] holds. */
export const unstampedCount = (sessions, records) => tracedTimes(records)
  .filter((ts) => !sessions.some((s) => ms(s.startedAt) <= ms(ts) && ms(ts) <= ms(s.endedAt))).length

/** sessions ([{ startedAt, endedAt, usage }] in time order), trace records → attempts. */
export const authorAttemptsOf = ({ sessions, traceRecords, rates = LLM_RATE_AUTHORITY }) => {
  const records = Array.isArray(traceRecords) ? traceRecords : []
  return sessions.length > 0 ? sessions.map(attemptOf(records, rates)) : unstampedAttempt(records)
}
