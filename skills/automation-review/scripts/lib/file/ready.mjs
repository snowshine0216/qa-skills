// Session C's work list (SPEC-actions F4 "Ready"), pure: the cases whose ticket state is approved, across
// the profile's runs reviewed 0..FILE_READY_DAYS days before today, newest run first. A TC approved on
// several runs (a later run carries the same open call) is listed once, and only when the newest run carrying it
// says approved; then the newest run that holds its hand evidence (hand/<slug>/REPRO.md), else the newest. The I/O
// (file/readyIo.mjs) only calls this when the profile's handoff.jira is configured.
import { OPEN_CALL_MAX_DAYS } from '../outcomes/openCalls.mjs'
import { daysBetween } from '../rules/dates.mjs'

export const FILE_READY_DAYS = OPEN_CALL_MAX_DAYS

const inWindow = (reviewDate, today) => {
  const days = daysBetween(reviewDate, today)
  return days !== null && days >= 0 && days <= FILE_READY_DAYS
}

const entryOf = (run, kase) => ({ runId: run.runId, runDir: run.runDir, caseId: kase.caseId, tcId: kase.tcId, evidence: kase.indicators.evidence ?? null })

// The newest run that carries the TC decides (results are read by caseKey across the window, so it knows every
// earlier attempt); among the approved runs the newest with hand evidence is the one filed from, else the newest.
const decided = (runs) => {
  const byKey = Map.groupBy(runs.flatMap((r) => r.cases.map((c) => ({ run: r, kase: c }))), (x) => x.kase.caseKey)
  return [...byKey.values()].filter((list) => list[0].kase.indicators?.ticket?.state === 'approved')
}

const pick = (list) => {
  const approved = list.filter((x) => x.kase.indicators?.ticket?.state === 'approved').map((x) => entryOf(x.run, x.kase))
  return approved.find((e) => e.evidence !== null) ?? approved[0]
}

/** runs: [{ runId, runDir, reviewDate, cases }] newest first, each case with its action `indicators`. */
export const fileReadyOf = (runs, today) => {
  const order = (e) => runs.findIndex((r) => r.runId === e.runId)
  return decided(runs.filter((r) => inWindow(r.reviewDate, today))).map(pick).toSorted((a, b) => order(a) - order(b))
}
