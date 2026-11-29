// A defect-verify run's share of a session that several run folders stamp (batch mode). Pure.
// The double-count fix (docs/2026-11-26-pipeline-scope/SPEC-verify-metrics.md V2): a batch run is
// priced on the main-thread usage inside its own step windows plus the subagents whose task names its
// run folder, never on the whole session window. Each main-thread entry belongs to at most one run:
// the run whose containing window opened last; an entry outside every run window is the batch's rest.
import { stepsFromTrace } from '../../../../../lib/run-trace/usage/traceSteps.mjs'
import { partitionByWindows } from '../../../../../lib/task-metrics/ownCost.mjs'
import { attemptCostsOf, attemptIndexOf, sessionRequestsUntil, stageOrNull } from './runUsage.mjs'

export { attemptIndexOf }

// Batch overhead is recorded in the first run's trace but belongs to no run.
export const BATCH_STAGE = 'batch-dispatch'
export const NO_TRACE = 'SHARED_SESSION_NO_TRACE'

/** trace records → [{ start, end }] in ms; an open step runs to nowMs. */
export const stepWindowsOf = (records, nowMs) => stepsFromTrace(records)
  .filter((s) => s.name !== BATCH_STAGE)
  .map((s) => ({ start: Date.parse(s.openedAt), end: s.closedAt === null ? nowMs : Date.parse(s.closedAt) }))

/** entries, runs [{ id, windows }] → { byRun: { [id]: entries }, rest: entries }. Every entry lands once
 * (lib/task-metrics/ownCost.mjs partitionByWindows: the containing window that opened last wins). */
export const partitionMain = (entries, runs) => {
  const { byOwner, rest } = partitionByWindows(entries, runs)
  return { byRun: byOwner, rest }
}

const listOrNull = (v) => (Array.isArray(v) ? v : null)

/**
 * session: loadSessionUsage() for this run; runs: every batch run's { id, windows } → this run's own share
 * as run usage (runUsage.mjs): the main entries (active intervals, api requests) it owns plus the subagents that name it,
 * and the session's main requests up to its last step end (sessionRequests: the model and effort in force).
 */
export const runShareUsage = ({ session, selfId, runs }) => {
  if (!session?.main?.measured) return { reason: session?.main?.reason ?? 'NOT_MEASURED' }
  const self = runs.find((r) => r.id === selfId)
  if (!self || self.windows.length === 0) return { reason: NO_TRACE }
  const own = (list) => (list ? partitionMain(list, runs).byRun[selfId] : null)
  return {
    main: partitionMain(session.main.usage, runs).byRun[selfId],
    mainActive: own(listOrNull(session.main.active)),
    mainRequests: own(listOrNull(session.main.requests)),
    sessionRequests: sessionRequestsUntil(session, Math.max(...self.windows.map((w) => w.end))),
    subagents: session.subagents.filter((s) => s.namesThisRun)
      .map((s, n) => ({ id: `run-subagent-${n + 1}`, usage: s.usage, active: listOrNull(s.active), requests: listOrNull(s.requests), stage: stageOrNull(s.stage) })),
  }
}

/** The run share split over this run's attempt windows → one costSession-shaped result per window. */
export const runShareCosts = ({ session, selfId, runs, windows, rates }) =>
  attemptCostsOf({ run: runShareUsage({ session, selfId, runs }), windows, rates })
