// One defect-verify run's usage, and its split over attempt windows. Pure.
// A run's record prices ONE usage set, so its attempts and its steps (runSteps.mjs) sum to the same
// total: a single run's usage is the session clipped to the run's stamp window (singleRunUsage); a
// batch run's is its own share (runShare.mjs runShareUsage). Run usage is
//   { main: entries, mainActive: intervals | null, mainRequests: requests | null, sessionRequests: requests | null,
//     subagents: [{ id, usage, active: intervals | null, requests: requests | null, stage: step | null }] }
// or { reason } when it cannot be measured. Requests are api-request { ts, model, effort } (apiRequests.mjs);
// null when the session log carried none. sessionRequests: every main request of the session up to the run end
// (sessionRequestsUntil), so a step can name the model and effort in force; it never prices anything.
import { costSessionUsage } from '../../../../../lib/task-metrics/cost.mjs'
import { mostUsed } from '../../../../../lib/run-trace/usage/apiRequests.mjs'

const timeOf = (item) => Date.parse(item.ts)
const listOrNull = (v) => (Array.isArray(v) ? v : null)
/** A subagent's DEFECT_VERIFY_STAGE marker (sessionLogs.mjs), or null. */
export const stageOrNull = (v) => (typeof v === 'string' && v ? v : null)

/** The attempt window (ISO startedAt/endedAt) holding t; before the first is 0, after the last is the last. */
export const attemptIndexOf = (t, windows) => {
  const i = windows.findIndex((w) => t >= Date.parse(w.startedAt) && t < Date.parse(w.endedAt))
  if (i >= 0) return i
  return windows.length && t < Date.parse(windows[0].startedAt) ? 0 : Math.max(0, windows.length - 1)
}

const keepOrNull = (list, keep) => (list ? list.filter(keep) : null)

/** session, run end (ms) → the session's main requests at or before it, or null when the log carried none. */
export const sessionRequestsUntil = (session, endMs) => keepOrNull(listOrNull(session.main?.requests), (r) => timeOf(r) <= endMs)

const within = (from, to) => (item) => timeOf(item) >= from && timeOf(item) <= to

/** session: loadSessionUsage(); from/to: the run's stamp window (ISO, bounds included). → run usage. */
export const singleRunUsage = ({ session, from, to }) => {
  if (!session?.sessionId) return { reason: 'NO_SESSION' }
  if (!session.main?.measured) return { reason: session.main?.reason ?? 'NOT_MEASURED' }
  const keep = within(Date.parse(from), Date.parse(to))
  return {
    main: session.main.usage.filter(keep),
    mainActive: keepOrNull(listOrNull(session.main.active), keep),
    mainRequests: keepOrNull(listOrNull(session.main.requests), keep),
    sessionRequests: sessionRequestsUntil(session, Date.parse(to)),
    subagents: (session.subagents ?? []).map((s, n) => ({
      id: `run-subagent-${n + 1}`, usage: (s.usage ?? []).filter(keep), active: keepOrNull(listOrNull(s.active), keep),
      requests: keepOrNull(listOrNull(s.requests), keep), stage: stageOrNull(s.stage),
    })),
  }
}

const unavailable = (reason) => ({ transcriptFound: false, reason })

/** run usage, attempt windows → one costSession-shaped result per window; every entry lands in one attempt. */
export const attemptCostsOf = ({ run, windows, rates }) => {
  if (run.reason) return windows.map(() => unavailable(run.reason))
  return windows.map((_, i) => {
    const keep = (entry) => attemptIndexOf(timeOf(entry), windows) === i
    const usage = { main: run.main.filter(keep), subagents: run.subagents.map((s) => ({ id: s.id, usage: s.usage.filter(keep) })) }
    return { transcriptFound: true, ...costSessionUsage(usage, rates ? { rates } : {}) }
  })
}

/** run usage → the most-used effort of all its requests (main and subagents), or null when unknown. Never guessed. */
export const runEffortLevelOf = (run) => {
  if (run.reason) return null
  const requests = [...(run.mainRequests ?? []), ...run.subagents.flatMap((s) => s.requests ?? [])]
  return mostUsed(requests.map((r) => r.effort))
}
