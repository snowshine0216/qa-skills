// Pure joins between lanes, keyed by TC id and Jira key, plus the shared unit builder.
import { genuineness } from './genuineness.mjs'

const LATE_DEFECT_WINDOW_DAYS = 30
const DAY_MS = 86400000

export const unit = (row, hit) => ({ row, hit, corrected: (row.corrections?.length ?? 0) > 0 })

export const byLane = (rows, lane) => rows.filter((r) => r.lane === lane)

export const daysAfter = (from, to) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS

// One index built per metric call: tc → fix rows, tc → defect rows, key → defect row.
export const indexRows = (rows) => {
  const defects = byLane(rows, 'defect')
  return {
    fixesByTc: groupBy(byLane(rows, 'fix'), (r) => [r.facts.tc]),
    defectsByTc: groupBy(defects, (r) => r.facts.tcs ?? []),
    defectByKey: new Map(defects.map((d) => [d.facts.key, d])),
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
export const revisedToProd = (row) => row.facts.finalTriage === 'possible-prod' && row.facts.triage !== 'possible-prod'
export const revisedFromProd = (row) =>
  row.facts.triage === 'possible-prod' && Boolean(row.facts.finalTriage) && row.facts.finalTriage !== 'possible-prod'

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
