// A delivery-defect row as a unit of rework.count and regression.during-test (R1) (SPEC-feature-delivery
// §5, §13 answer 2). Pure. Shared by the metrics and the feature table (ui/deliveryFeatures.mjs), so the
// table's per-feature numbers are the metrics' own. A unit is { row, hit, corrected, reason }:
// hit true / false / null (pending) / OUTSIDE (left out), reason = { code, text }.
import { OUTSIDE } from '../unitReasons.mjs'
import { isRejected } from './spans.mjs'

export const DEFECT_LANE = 'delivery-defect'

const day = (instant) => String(instant).slice(0, 10)
const JOINED = Object.freeze({ link: 'linked', parent: 'by parent' })
const reason = (code, text) => ({ code, text })
const unit = (row, hit, code, text) => ({ row, hit, corrected: false, reason: reason(code, text) })

// The release's defect rows whose feature is one of `features` (the release's rows after the filters).
export const scopedDefects = (rows, release, features) => {
  const keys = new Set(features.map((f) => f.facts?.key))
  return rows.filter((r) => r.lane === DEFECT_LANE && r.facts?.release === release && keys.has(r.facts?.featureKey))
}

const byKey = (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true })

// M3: a defect joined to two features has a row (and a unit) per feature. Release totals count each
// defect key once: the unit of its first feature by key (their facts come from the same issue). byFeature
// keeps every unit. Input order is kept.
export const onePerDefect = (units) => {
  const first = new Map([...units].sort((a, b) => byKey(a.row.facts.featureKey, b.row.facts.featureKey)).reverse().map((u) => [u.row.facts.key, u]))
  return units.filter((u) => first.get(u.row.facts.key) === u)
}

// rework.count: Done is rework; no resolution is pending; any other resolution is left out.
export const reworkUnit = (row) => {
  const f = row.facts
  const how = JOINED[f.joinedBy] ?? f.joinedBy
  if (f.resolution === 'Done') return unit(row, true, 'rework', `${f.key} Done ${f.resolutiondate ? day(f.resolutiondate) : 'date unknown'} · ${how}`)
  if (!f.resolution) return unit(row, null, 'unresolved', `${f.key} unresolved (${f.status ?? 'status unknown'}) · ${how}`)
  return unit(row, OUTSIDE, 'not-rework', `resolved ${f.resolution}: not rework`)
}

const isYes = (value) => /^\s*yes\s*$/i.test(value)

// When the defect stands against its feature's delivery: → { before: boolean, text } or a left-out reason.
const againstDelivery = (f, feature) => {
  if (!Array.isArray(feature?.transitions)) return { leftOut: reason('unreadable', `feature transitions unreadable (${feature?.transitionsReason ?? 'not read'})`) }
  if (isRejected(feature)) return { leftOut: reason('rejected', 'rejected, not delivered') } // L1
  const done = feature.firstDoneOrValidated
  if (!done) return { text: `created ${day(f.created)}, feature not delivered yet` }
  if (Date.parse(f.created) >= Date.parse(done)) return { leftOut: reason('after-delivery', 'created after delivery: see R2') }
  return { text: `created ${day(f.created)}, before delivery ${day(done)}` }
}

// R1: a defect created before its feature's first Done/Validated (or the feature not delivered yet),
// with the Regression field set; a hit when it is Yes. feature: the feature row's facts.
export const r1Unit = (row, feature) => {
  const f = row.facts
  const when = againstDelivery(f, feature)
  if (when.leftOut) return { row, hit: OUTSIDE, corrected: false, reason: when.leftOut }
  if (!f.regression) return unit(row, OUTSIDE, 'regression-unset', 'Regression not set')
  const yes = isYes(f.regression)
  return unit(row, yes, yes ? 'regression' : 'not-regression', `${f.key} Regression ${f.regression.trim()} · ${when.text}`)
}
