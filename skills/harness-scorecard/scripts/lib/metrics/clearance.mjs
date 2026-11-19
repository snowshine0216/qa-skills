// Clearance settlement (SPEC-scorecard-areview §2, SPEC-outcomes "Clearance attribution" and
// "Suspended calls"). Pure. A clearance lane row names the call it is about by row id (Grok or
// areview); only a test-changed-only clearance observed on or after the call counts. It settles a
// POSSIBLE PROD call as false and a SCRIPT call as correct (clearanceSettles), and suspends an IMAGE
// or ENV call: neither open nor settled until a hand verdict or owner answer settles it. Nothing is
// stored for the suspension; it is worked out here from the event and the call's class.
import { clearanceSettles } from '../../../../../lib/qa-review/index.mjs'

const TEST_ONLY = 'test-changed-only'
const CLASS_OF_TRIAGE = Object.freeze({ 'possible-prod': 'POSSIBLE PROD', script: 'SCRIPT', image: 'IMAGE', env: 'ENV' })
export const SUSPENDABLE_TRIAGE = Object.freeze(['image', 'env'])

const later = (a, b) => (String(b.facts.observedAt) > String(a.facts.observedAt) ? b : a)

/** clearance rows → Map callRowId → the latest clearance row on that call. */
export const clearanceIndex = (rows) => rows.filter((r) => r.lane === 'clearance' && typeof r.facts?.callRowId === 'string')
  .reduce((m, r) => new Map(m).set(r.facts.callRowId, m.has(r.facts.callRowId) ? later(m.get(r.facts.callRowId), r) : r), new Map())

/** The test-changed-only clearance on `row`, observed on or after its review date, or null. */
export const testOnlyClearance = (row, index) => {
  const c = index.clearanceByCall?.get(row.id) ?? null
  return c && c.facts.attribution === TEST_ONLY && c.date >= row.date ? c : null
}

/** 'false-prod-call' | 'correct-call' | null: what a test-changed-only clearance on the call settles. */
export const clearanceVerdict = (row, index) =>
  (testOnlyClearance(row, index) ? clearanceSettles(TEST_ONLY, CLASS_OF_TRIAGE[row.facts.triage]) : null)

/** The clearance that suspends `row` (an IMAGE or ENV call), or null. Settling sources come first. */
export const suspendingClearance = (row, index) =>
  (SUSPENDABLE_TRIAGE.includes(row.facts.triage) ? testOnlyClearance(row, index) : null)

/** The clearance on `row` observed on or after it whose value.baseline says updated (T22b), or null. */
export const baselineUpdatedClearance = (row, index) => {
  const c = index.clearanceByCall?.get(row.id) ?? null
  return c && c.date >= row.date && c.facts.baseline?.updated === true ? c : null
}

/** What --trace shows for a clearance: the event, its commit range and the product versions. */
export const clearanceTrace = (c) => ({
  by: 'clearance', ref: c.source.ref, observedAt: c.facts.observedAt, attribution: c.facts.attribution,
  commits: `${c.facts.failCommit ?? '?'}..${c.facts.passCommit ?? '?'}`, productVersion: c.facts.productVersion ?? null,
  failRun: c.facts.failRun ?? null, passRun: c.facts.passRun ?? null,
})

/** --trace for "baseline updated and green": the clearance plus the Spectre baseline shots. */
export const baselineTrace = (c) => ({ ...clearanceTrace(c), by: 'baseline', baseline: c.facts.baseline.shots })
