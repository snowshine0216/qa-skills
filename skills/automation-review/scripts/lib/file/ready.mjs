// Session C's work list (SPEC-actions F4 "Ready"), pure: the cases whose ticket state is approved, across
// the profile's runs reviewed 0..FILE_READY_DAYS days before today, newest run first. A TC approved on
// several runs (a later run carries the same open call) is listed once, and only when the newest run carrying it
// says approved; then the newest run that holds its hand evidence (hand/<slug>/REPRO.md), else the newest. The I/O
// (file/readyIo.mjs) only calls this when the profile's handoff.jira is configured.
// fileHeldOf (Checkpoint F O1): a TC an older run says approved while the newest run carrying it says not-needed,
// pending-hand or awaiting-approval (a reclassification, not an attempt) is not ready but listed, never dropped silently.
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

const inWindowRuns = (runs, today) => runs.filter((r) => inWindow(r.reviewDate, today))
const byRunOrder = (runs) => (a, b) => runs.findIndex((r) => r.runId === a.runId) - runs.findIndex((r) => r.runId === b.runId)

/** runs: [{ runId, runDir, reviewDate, cases }] newest first, each case with its action `indicators`. */
export const fileReadyOf = (runs, today) => decided(inWindowRuns(runs, today)).map(pick).toSorted(byRunOrder(runs))

const RECLASSIFIED = Object.freeze(['not-needed', 'pending-hand', 'awaiting-approval'])
const ticketState = (x) => x.kase.indicators?.ticket?.state

const heldEntry = (list) => {
  const approved = list.find((x) => ticketState(x) === 'approved')
  if (!approved || !RECLASSIFIED.includes(ticketState(list[0]))) return null
  const { run, kase } = approved
  return { caseId: kase.caseId, tcId: kase.tcId, runId: run.runId, newestRunId: list[0].run.runId, newestState: ticketState(list[0]) }
}

/** The approved filings the newest run holds back: [{ caseId, tcId, runId, newestRunId, newestState }], run order. */
export const fileHeldOf = (runs, today) => {
  const byKey = Map.groupBy(inWindowRuns(runs, today).flatMap((r) => r.cases.map((c) => ({ run: r, kase: c }))), (x) => x.kase.caseKey)
  return [...byKey.values()].map(heldEntry).filter(Boolean).toSorted(byRunOrder(runs))
}
