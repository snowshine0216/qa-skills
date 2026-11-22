// Pure joins between lanes, keyed by TC id and Jira key, plus the shared unit builder.
import { genuineness } from './genuineness.mjs'
import { clearanceIndex } from './clearance.mjs'
import { AREVIEW_ORIGIN, originOf } from '../ledger/origin.mjs'

const LATE_DEFECT_WINDOW_DAYS = 30
const NEARBY_HAND_DAYS = 7
const CONCLUSIVE_HANDS = ['product', 'hand-pass']
const DAY_MS = 86400000

// corrected (SPEC-data-accuracy §4.4): with hitOf, only when the hit on the row before
// corrections (row.base; undefined = left out) differs from this hit. Without hitOf, any answer.
// reason (SPEC-data-accuracy §4.5): { code, text } from the metric's own table, else null.
// detail (SPEC-unit-details §2.6): what the unit is when it is a part of the row (a contract TC).
const answered = (row) => (row.corrections?.length ?? 0) > 0
const outcomeChanged = (row, hit, hitOf) => (typeof hitOf === 'function' ? hitOf(row.base ?? row) !== hit : true)
export const unit = (row, hit, hitOf, reason = null, detail = null) => ({
  row, hit, corrected: answered(row) && outcomeChanged(row, hit, hitOf), reason, ...(detail ? { detail } : {}),
})

// settlement (SPEC-scorecard-areview §2): what settled the unit, shown by --trace (a clearance, an
// inherited hand verdict, a suspending clearance). Units without one keep their shape.
export const withSettlement = (u, settlement) => (settlement ? { ...u, settlement } : u)

// An automation-review hand verdict copied from the sibling representative settles like the call's
// own; --trace flags it. null for the call's own verdict (and every Grok row).
export const inheritedHand = (row) => (row.facts.inherited === true ? { by: 'hand', inherited: true, verdict: row.facts.handVerdict ?? null } : null)

export const byLane = (rows, lane) => rows.filter((r) => r.lane === lane)

export const daysAfter = (from, to) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS

// One index built per metric call: tc → fix rows, tc → conclusive hand rows, tc → defect rows,
// key → defect row, call row id → clearance row.
export const indexRows = (rows) => {
  const defects = byLane(rows, 'defect')
  return {
    fixesByTc: groupBy(byLane(rows, 'fix'), (r) => [r.facts.tc]),
    handsByTc: groupBy(byLane(rows, 'pipeline-tc').filter((r) => CONCLUSIVE_HANDS.includes(r.facts.hand)), (r) => [r.facts.tc]),
    defectsByTc: groupBy(defects, (r) => r.facts.tcs ?? []),
    defectByKey: new Map(defects.map((d) => [d.facts.key, d])),
    clearanceByCall: clearanceIndex(rows),
  }
}

const groupBy = (rows, keysOf) =>
  rows.reduce((map, row) => keysOf(row).filter(Boolean).reduce((m, key) => new Map(m).set(key, [...(m.get(key) ?? []), row]), map), new Map())

// The bounce itself must come on or after the triage (bouncedAt), not just the episode start.
const fixBounced = (row, index) =>
  (index.fixesByTc.get(row.facts.tc) ?? []).some((f) => f.facts.bounced && (f.facts.bouncedAt ?? f.date) >= row.date)

const lateRealDefect = (row, index) =>
  (index.defectsByTc.get(row.facts.tc) ?? []).some((d) => {
    const days = daysAfter(row.date, d.date)
    return days >= 0 && days <= LATE_DEFECT_WINDOW_DAYS && genuineness(d) === 'real'
  })

// The review page was later revised by hand (facts.finalTriage differs from the first call).
// The owner's rule: a later hand revision proves the first call was a false classification.
// Only Grok review pages carry one: the step is dropped for automation-review rows (SPEC-verify-areview-cost §4.2).
const pageClass = (row) => (originOf(row) === AREVIEW_ORIGIN ? null : row.facts.finalTriage ?? null)
export const revisedToProd = (row) => pageClass(row) === 'possible-prod' && row.facts.triage !== 'possible-prod'
export const revisedFromProd = (row) =>
  row.facts.triage === 'possible-prod' && Boolean(pageClass(row)) && pageClass(row) !== 'possible-prod'

// The call names a known product issue: the hand report skipped it as known (SKIPPED_KNOWN), or
// the review page was later revised to KNOWN. Counts as a correct prod call (owner 2026-11-16).
export const knownIssue = (row) => row.facts.known === true || pageClass(row) === 'known'

// The row with a conclusive hand verdict ('product' | 'hand-pass') for the same TC from another review
// day at most 7 days before or after the call, nearest first, the later one on a tie; else null
// (owner 2026-11-16).
export const nearbyHandRow = (row, index) => {
  const distance = (other) => Math.abs(daysAfter(row.date, other.date))
  const near = (index.handsByTc.get(row.facts.tc) ?? []).filter((other) => other.id !== row.id && distance(other) <= NEARBY_HAND_DAYS)
  const [nearest] = [...near].sort((a, b) => distance(a) - distance(b) || b.date.localeCompare(a.date))
  return nearest ?? null
}

// That row's normalized verdict, or null.
export const nearbyHandVerdict = (row, index) => nearbyHandRow(row, index)?.facts.hand ?? null

// Why a pipeline TC counts as a proven product issue, or null. Owner corrections win.
export const productEvidence = (row, index) => {
  if (row.verdictOverride) return row.verdictOverride === 'real' ? 'override' : null
  if (row.facts.hand === 'product') return 'hand'
  if (revisedToProd(row)) return 'page-revision'
  if (fixBounced(row, index)) return 'fix-bounce'
  if (lateRealDefect(row, index)) return 'late-defect'
  return null
}

// A script fix for this TC, started on or after the call, merged and green 14 days: the failure
// was a script problem, so a possible-prod call that day was false (owner 2026-11-15).
export const scriptFixHeld = (row, index) =>
  (index.fixesByTc.get(row.facts.tc) ?? []).some((f) => f.date >= row.date && !f.facts.bounced && f.facts.outcome === 'green')

// The defect filed for a pipeline TC: by a Jira key the TC mentions, else by TC id.
export const defectForTc = (row, index) =>
  (row.facts.jiraKeys ?? []).map((key) => index.defectByKey.get(key)).find(Boolean) ?? (index.defectsByTc.get(row.facts.tc) ?? [])[0] ?? null
