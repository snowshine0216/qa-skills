// Session C's work list (SPEC-actions F4 "Ready"), pure: the cases whose ticket state is approved, across
// the profile's runs reviewed 0..FILE_READY_DAYS days before today, newest run first. A TC approved on
// several runs (a later run carries the same open call) is listed once: the newest run that holds its hand
// evidence (hand/<slug>/REPRO.md, what `run.sh file` files from), else the newest. The I/O
// (file/readyIo.mjs) only calls this when the profile's handoff.jira is configured.
import { OPEN_CALL_MAX_DAYS } from '../outcomes/openCalls.mjs'
import { daysBetween } from '../rules/dates.mjs'

export const FILE_READY_DAYS = OPEN_CALL_MAX_DAYS

const inWindow = (reviewDate, today) => {
  const days = daysBetween(reviewDate, today)
  return days !== null && days >= 0 && days <= FILE_READY_DAYS
}

const entryOf = (run, kase) => ({ runId: run.runId, runDir: run.runDir, caseId: kase.caseId, tcId: kase.tcId, evidence: kase.indicators.evidence ?? null })

const chosen = (candidates) => {
  const byKey = Map.groupBy(candidates, (c) => c.caseKey)
  return new Set([...byKey.values()].map((list) => list.find((c) => c.entry.evidence !== null) ?? list[0]))
}

/** runs: [{ runId, runDir, reviewDate, cases }] newest first, each case with its action `indicators`. */
export const fileReadyOf = (runs, today) => {
  const candidates = runs.filter((r) => inWindow(r.reviewDate, today))
    .flatMap((r) => r.cases.filter((c) => c.indicators?.ticket?.state === 'approved').map((c) => ({ caseKey: c.caseKey, entry: entryOf(r, c) })))
  const keep = chosen(candidates)
  return candidates.filter((c) => keep.has(c)).map((c) => c.entry)
}
