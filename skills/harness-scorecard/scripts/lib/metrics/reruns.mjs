// Same-day re-runs of an automation-review pipeline (issue #1307). Pure.
// automation-review writes a re-run of the same pipeline and day to a sibling `-N` folder, so its run id is
// `<pipeline>:<day>-N` (reporteditor:2026-11-21-2). For the per-case metrics a re-run is a retry of its base run:
// the records of one job × TC in a base run and its re-runs are one case (a TC can run in several jobs), and the re-run attempts are numbered after
// the base attempts. Spend and the records table still keep every record (the money was spent).
const RERUN = /^(.+:\d{4}-\d{2}-\d{2})-(\d+)$/

/** runId → the base run id of a `-N` re-run, else null. */
export const rerunOf = (runId) => (typeof runId === 'string' ? RERUN.exec(runId)?.[1] ?? null : null)

const rerunNumber = (runId) => Number(RERUN.exec(runId ?? '')?.[2] ?? 0)

/** A record's case key: base run × job × TC; a record with no TC is a case of its own. */
export const caseKey = ({ id, runId, job, tcId }) => (tcId ? `${rerunOf(runId) ?? runId}|${job ?? ''}|${tcId}` : id)

const byRun = (a, b) => rerunNumber(a.facts.runId) - rerunNumber(b.facts.runId)

// records of one case, base run first → their attempts numbered across the case, each with its record id.
const caseAttempts = (records) => records.reduce(({ offset, attempts }, r) => ({
  offset: offset + r.facts.attempts.length,
  attempts: [...attempts, ...r.facts.attempts.map((a, i) => ({ ...a, n: offset + i + 1, rowId: r.id }))],
}), { offset: 0, attempts: [] }).attempts

/** task-metric triage rows → cases { records, attempts } (attempts renumbered across the base run and its re-runs). */
export const triageCases = (rows) => [...Map.groupBy(rows, (r) => caseKey({ id: r.id, job: r.job, runId: r.facts.runId, tcId: r.facts.tcId })).values()]
  .map((list) => {
    const records = [...list].sort(byRun)
    return { records, attempts: caseAttempts(records) }
  })
