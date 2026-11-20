// Session D's work list (SPEC-actions F5 "Candidates"), pure: the cases whose fix state is approved, across
// the profile's runs reviewed 0..FIX_READY_DAYS days before today, oldest approval first, at most maxPerRun.
// A TC approved on several runs of the window (a later run carries the same open call) is listed once: the
// run whose case the owner approved, else the newest. The I/O (fix/readyIo.mjs) only calls this for a
// profile whose handoff.fix.mode is approved-draft.
import { latestApproval } from '../actions/match.mjs'
import { OPEN_CALL_MAX_DAYS } from '../outcomes/openCalls.mjs'
import { daysBetween } from '../rules/dates.mjs'

export const FIX_READY_DAYS = OPEN_CALL_MAX_DAYS

const inWindow = (reviewDate, today) => {
  const days = daysBetween(reviewDate, today)
  return days !== null && days >= 0 && days <= FIX_READY_DAYS
}

const candidatesOf = (run) => run.cases.filter((c) => c.indicators?.fix?.state === 'approved').map((c) => {
  const approval = latestApproval(run.approvals ?? [], c, 'fix')
  return {
    caseKey: c.caseKey, approvedOn: approval?.caseId ?? null,
    entry: { runId: run.runId, runDir: run.runDir, caseId: c.caseId, tcId: c.tcId, job: c.job, approvedAt: approval?.approvedAt ?? null },
  }
})

const onePerTc = (candidates) => [...Map.groupBy(candidates, (c) => c.caseKey).values()]
  .map((list) => list.find((c) => c.approvedOn === c.entry.caseId) ?? list[0])

const byApproval = (a, b) => String(a.approvedAt ?? '').localeCompare(String(b.approvedAt ?? ''))

/** runs: [{ runId, runDir, reviewDate, cases, approvals }] newest first, each case with its action `indicators`. */
export const fixReadyOf = (runs, today, maxPerRun) => onePerTc(runs.filter((r) => inWindow(r.reviewDate, today)).flatMap(candidatesOf))
  .map((c) => c.entry).toSorted(byApproval).slice(0, maxPerRun)
