// Session D's work list (SPEC-actions F5 "Candidates"), pure: the cases whose fix state is approved, across
// the profile's runs reviewed 0..FIX_READY_DAYS days before today, oldest approval first, at most maxPerRun.
// A TC carried by several runs of the window is listed once, only when the newest run carrying it says approved:
// the run whose case the owner approved, else the newest approved one. The I/O (fix/readyIo.mjs) only calls this for a
// profile whose handoff.fix.mode is approved-draft.
import { latestApproval } from '../actions/match.mjs'
import { OPEN_CALL_MAX_DAYS } from '../outcomes/openCalls.mjs'
import { daysBetween } from '../rules/dates.mjs'

export const FIX_READY_DAYS = OPEN_CALL_MAX_DAYS

const inWindow = (reviewDate, today) => {
  const days = daysBetween(reviewDate, today)
  return days !== null && days >= 0 && days <= FIX_READY_DAYS
}

const entryOf = (run, c) => {
  const approval = latestApproval(run.approvals ?? [], c, 'fix')
  return {
    approvedOn: approval?.caseId ?? null,
    entry: { runId: run.runId, runDir: run.runDir, caseId: c.caseId, tcId: c.tcId, job: c.job, approvedAt: approval?.approvedAt ?? null },
  }
}

const approved = (c) => c.indicators?.fix?.state === 'approved'

// The newest run carrying the TC decides (it reads every earlier attempt by caseKey); then the run the owner
// approved on, else the newest approved one.
const onePerTc = (runs) => {
  const byKey = Map.groupBy(runs.flatMap((r) => r.cases.map((c) => ({ run: r, kase: c }))), (x) => x.kase.caseKey)
  return [...byKey.values()].filter((list) => approved(list[0].kase)).map((list) => {
    const options = list.filter((x) => approved(x.kase)).map((x) => entryOf(x.run, x.kase))
    return (options.find((o) => o.approvedOn === o.entry.caseId) ?? options[0]).entry
  })
}

const byApproval = (a, b) => String(a.approvedAt ?? '').localeCompare(String(b.approvedAt ?? ''))

/** runs: [{ runId, runDir, reviewDate, cases, approvals }] newest first, each case with its action `indicators`. */
export const fixReadyOf = (runs, today, maxPerRun) => onePerTc(runs.filter((r) => inWindow(r.reviewDate, today)))
  .toSorted(byApproval).slice(0, maxPerRun)
