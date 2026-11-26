// A defect-verify run's share of a session that several run folders stamp (batch mode). Pure.
// The double-count fix (docs/2026-11-26-pipeline-scope/SPEC-verify-metrics.md V2): a batch run is
// priced on the main-thread usage inside its own step windows plus the subagents whose task names its
// run folder, never on the whole session window. Each main-thread entry belongs to at most one run:
// the run whose containing window opened last; an entry outside every run window is the batch's rest.
import { stepsFromTrace } from '../../../../../lib/run-trace/usage/traceSteps.mjs'
import { costSessionUsage } from '../../../../../lib/task-metrics/cost.mjs'

// Batch overhead is recorded in the first run's trace but belongs to no run.
export const BATCH_STAGE = 'batch-dispatch'
export const NO_TRACE = 'SHARED_SESSION_NO_TRACE'

const timeOf = (entry) => Date.parse(entry.ts)

/** trace records → [{ start, end }] in ms; an open step runs to nowMs. */
export const stepWindowsOf = (records, nowMs) => stepsFromTrace(records)
  .filter((s) => s.name !== BATCH_STAGE)
  .map((s) => ({ start: Date.parse(s.openedAt), end: s.closedAt === null ? nowMs : Date.parse(s.closedAt) }))

const latestContaining = (t, windows) => windows
  .filter((w) => t >= w.start && t <= w.end)
  .reduce((best, w) => (best === null || w.start > best ? w.start : best), null)

// The id of the run that owns time t, or null.
const ownerOf = (t, runs) => runs
  .map((run) => ({ id: run.id, start: latestContaining(t, run.windows) }))
  .filter((c) => c.start !== null)
  .reduce((best, c) => (best === null || c.start > best.start ? c : best), null)?.id ?? null

/** entries, runs [{ id, windows }] → { byRun: { [id]: entries }, rest: entries }. Every entry lands once. */
export const partitionMain = (entries, runs) => {
  const empty = { byRun: Object.fromEntries(runs.map((r) => [r.id, []])), rest: [] }
  return entries.reduce((acc, entry) => {
    const id = ownerOf(timeOf(entry), runs)
    if (id === null) return { ...acc, rest: [...acc.rest, entry] }
    return { ...acc, byRun: { ...acc.byRun, [id]: [...acc.byRun[id], entry] } }
  }, empty)
}

/** The attempt window (ISO startedAt/endedAt) holding t; before the first is 0, after the last is the last. */
export const attemptIndexOf = (t, windows) => {
  const i = windows.findIndex((w) => t >= Date.parse(w.startedAt) && t < Date.parse(w.endedAt))
  if (i >= 0) return i
  return windows.length && t < Date.parse(windows[0].startedAt) ? 0 : Math.max(0, windows.length - 1)
}

const inAttempt = (i, windows) => (entry) => attemptIndexOf(timeOf(entry), windows) === i

const unavailable = (reason) => ({ transcriptFound: false, reason })

/**
 * session: loadSessionUsage() for this run; runs: every batch run's { id, windows }; windows: this run's
 * attempt windows. → one costSession-shaped result per attempt window.
 */
export const runShareCosts = ({ session, selfId, runs, windows, rates }) => {
  if (!session?.main?.measured) return windows.map(() => unavailable(session?.main?.reason ?? 'NOT_MEASURED'))
  const self = runs.find((r) => r.id === selfId)
  if (!self || self.windows.length === 0) return windows.map(() => unavailable(NO_TRACE))
  const mine = partitionMain(session.main.usage, runs).byRun[selfId]
  const subagents = session.subagents.filter((s) => s.namesThisRun).map((s, n) => ({ id: `run-subagent-${n + 1}`, usage: s.usage }))
  return windows.map((_, i) => {
    const keep = inAttempt(i, windows)
    const usage = { main: mine.filter(keep), subagents: subagents.map((s) => ({ ...s, usage: s.usage.filter(keep) })) }
    return { transcriptFound: true, ...costSessionUsage(usage, rates ? { rates } : {}) }
  })
}
