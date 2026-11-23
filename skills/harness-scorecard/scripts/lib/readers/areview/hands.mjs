// Local hand results → the row each one belongs to (SPEC-scorecard-areview §1). Pure.
// A final HandResult covers its own call and, inherited, every sibling call it names. Per row the
// call's own verdict wins over an inherited one; then the latest `when`; then the later run of the
// day (run number: `<date>-2` beats `<date>`); then the later file ref.
import { parseCaseKey, parseRunId, runIdOfCaseId } from '../../../../../../lib/qa-review/index.mjs'
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'

/** The scorecard row id of an areview call (pipeline-tc:areview:<profile>:<reviewDate>:<job>:<tcId>), or null. */
export const areviewRowIdOf = (profile, reviewDate, job, tcId) => {
  try {
    return rowId('pipeline-tc', 'areview', profile, reviewDate, job, tcId)
  } catch {
    return null
  }
}

/** The row id of a caseId, or null when it is not a well-formed caseId. */
export const rowIdOfCaseId = (caseId) => {
  const run = runIdOfCaseId(caseId)
  const parsed = run ? parseRunId(run) : null
  const key = parsed ? parseCaseKey(caseId.slice(run.length + 1)) : null
  return key ? areviewRowIdOf(parsed.profile, parsed.reviewDate, key.job, key.tcId) : null
}

// A file ref never orders runs: `2026-11-21/` sorts after `2026-11-21-2/`, so the run number does.
const runNumber = (t) => parseRunId(t.runId)?.n ?? 0

const better = (a, b) => {
  if (a.inherited !== b.inherited) return a.inherited ? b : a
  if (a.record.when !== b.record.when) return a.record.when > b.record.when ? a : b
  if (runNumber(a) !== runNumber(b)) return runNumber(a) > runNumber(b) ? a : b
  return a.ref >= b.ref ? a : b
}

// by: who recorded it ('hand-check' = the executor's hand file); runId: the run whose hand check it is.
const targetsOf = (hand, runId) => [
  { caseId: hand.record.caseId, inherited: false },
  ...hand.record.siblings.map((caseId) => ({ caseId, inherited: true })),
].map((t) => ({ ...t, record: hand.record, ref: hand.ref, rowId: rowIdOfCaseId(t.caseId), by: 'hand-check', runId }))

/** runs (with hands read) → Map rowId → { record, inherited, ref, caseId, by, runId } */
export const handIndex = (runs) =>
  runs.flatMap((run) => (run.hands ?? []).filter((h) => h.record).flatMap((h) => targetsOf(h, run.runId))).filter((t) => t.rowId !== null)
    .reduce((map, t) => {
      const held = map.get(t.rowId)
      return new Map(map).set(t.rowId, held ? better(held, t) : t)
    }, new Map())

/** Every summary call of the rendered runs → [{ rowId, caseKey, reviewDate }] (the calls a verdict can name). */
export const callsOf = (runs) => runs.filter((run) => run.summary?.summary).flatMap((run) => run.summary.summary.cases
  .map((e) => ({ rowId: areviewRowIdOf(run.profile, run.run.reviewDate, e.job, e.tcId), caseKey: e.caseId.slice(run.runId.length + 1), reviewDate: run.run.reviewDate })))
  .filter((c) => c.rowId !== null)
