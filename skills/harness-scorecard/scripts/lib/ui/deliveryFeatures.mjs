// Feature delivery → the feature table (SPEC-feature-delivery §6): one row per feature of a release,
// with the same spans and loop-backs as the metrics (metrics/delivery/spans.mjs). Pure. A span that is
// not measured is null, and `why` says why (pending or left out), never an estimate.
// T3: defects (joined), rework (Done) and R1 { k, n } per feature, from the metrics' own unit rules
// (metrics/delivery/defectUnits.mjs). Counts only: the defects themselves come from /api/rows.
// T4: median rework days, the fixer split (non-zero classes) and wasted MOSS PRs { k, n } per feature, from
// the same unit rules as rework.time, rework.by-fixer and moss.wasted (metrics/delivery/prUnits.mjs).
// T6: R2 regressions and customer defects per feature, from the metrics' own attributions (attributed.mjs).
import { quantile } from '../metrics/turnaround.mjs'
import { customerCounts, r2Regressions } from '../metrics/delivery/attributed.mjs'
import { DEFECT_LANE, r1Unit, reworkUnit } from '../metrics/delivery/defectUnits.mjs'
import { fixerUnit, PR_LANE, prsByKey, reworkTimeUnit, wastedUnit } from '../metrics/delivery/prUnits.mjs'
import { classCounts } from '../metrics/delivery/rework.mjs'
import { isRejected, LEAD, STAGES, loopBacks, spanOf } from '../metrics/delivery/spans.mjs'

const day = (instant) => (typeof instant === 'string' ? instant.slice(0, 10) : null)
const SPANS = Object.freeze([LEAD, ...STAGES])

const spanFields = (facts) => {
  const spans = SPANS.map((s) => [s.id, spanOf(facts, s)])
  return {
    ...Object.fromEntries(spans.map(([id, s]) => [id, s.status === 'measured' ? s.days : null])),
    why: Object.fromEntries(spans.map(([id, s]) => [id, s.reason.text])),
  }
}

const defectFields = (facts, defects) => {
  const r1 = defects.map((d) => r1Unit(d, facts)).filter((u) => u.hit === true || u.hit === false)
  return {
    defects: defects.length,
    rework: defects.filter((d) => reworkUnit(d).hit === true).length,
    r1: { k: r1.filter((u) => u.hit).length, n: r1.length },
  }
}

const median = (values) => quantile([...values].sort((a, b) => a - b), 0.5)

// prsOf: defect key → its PR facts; mossRowsOf: defect key → its MOSS delivery-pr rows.
const prFields = (defects, { prsOf, mossRowsOf }) => {
  const times = defects.map((d) => reworkTimeUnit(d, prsOf(d.facts.key))).filter((u) => u.hit === true)
  const fixers = defects.map((d) => fixerUnit(d, prsOf(d.facts.key))).filter((u) => u.hit === true)
  const byKey = new Map(defects.map((d) => [d.facts.key, d.facts]))
  const wasted = [...byKey.keys()].flatMap((key) => mossRowsOf(key).map((r) => wastedUnit(r, byKey.get(key)))).filter((u) => u.hit !== null)
  return {
    reworkDays: median(times.map((u) => u.days)),
    fixers: classCounts(fixers).filter((c) => c.count > 0),
    wasted: { k: wasted.filter((u) => u.hit).length, n: wasted.length },
  }
}

// T6: attributed R2 regressions (null until delivered; L1: null for a Rejected feature) and customer defects per feature.
const attributedFields = (facts, { r2, customers }) => ({
  r2: facts.firstDoneOrValidated && !isRejected(facts) ? (r2.get(facts.key) ?? []).length : null,
  customers: customers.get(facts.key) ?? 0,
})

const featureLine = (defectsOf, prs, attributed) => (row) => {
  const f = row.facts
  return {
    key: f.key, summary: f.summary ?? null, kind: f.kind ?? null, status: f.status ?? null, project: row.project ?? null,
    aiTested: Boolean(f.aiTested), qaOwner: f.qaOwner ?? null, assignee: f.assignee ?? null,
    inProgress: day(f.firstInProgress), done: day(f.firstDoneOrValidated),
    ...spanFields(f),
    loopBacks: Array.isArray(f.transitions) ? loopBacks(f.transitions).length : null,
    ...defectFields(f, defectsOf(f.key)),
    ...prFields(defectsOf(f.key), prs),
    ...attributedFields(f, attributed),
  }
}

const byKey = (a, b) => a.key.localeCompare(b.key, 'en', { numeric: true })

// The release's defect rows by feature key.
const defectsByFeature = (rows, release) => {
  const grouped = Map.groupBy(rows.filter((r) => r.lane === DEFECT_LANE && r.facts?.release === release), (r) => r.facts.featureKey)
  return (key) => grouped.get(key) ?? []
}

// The release's MOSS delivery-pr rows by defect key.
const mossRowsByKey = (rows, release) => {
  const grouped = Map.groupBy(rows.filter((r) => r.lane === PR_LANE && r.facts?.release === release && r.facts.authorClass === 'moss'), (r) => r.facts.key)
  return (key) => grouped.get(key) ?? []
}

// rows: ledger rows; keep: (row) → boolean (the dimension filters).
export const deliveryFeatures = (rows, release, keep = () => true) => {
  const prs = { prsOf: prsByKey(rows, release), mossRowsOf: mossRowsByKey(rows, release) }
  const attributed = { r2: r2Regressions(rows, release), customers: customerCounts(rows, release) }
  return rows
    .filter((r) => r.lane === 'delivery-feature' && r.facts?.release === release && keep(r))
    .map(featureLine(defectsByFeature(rows, release), prs, attributed))
    .sort(byKey)
}
