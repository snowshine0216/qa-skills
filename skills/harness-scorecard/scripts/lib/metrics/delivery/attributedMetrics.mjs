// regression.after-delivery (R2) and customer.by-feature (SPEC-feature-delivery §5, §5.3, §11, T6). Pure.
//   R2: units are the release's features after the dimension filters. A delivered feature (first Done or
//   Validated set) is a hit with ≥ 1 attributed Regression = Yes defect created after its delivery, else a
//   miss; not delivered = pending; unreadable transitions or a Rejected feature (L1) = left out. k / n with the Wilson interval;
//   byFeature = attributed regressions per delivered feature; every hit lists its defects with the method.
//   customer.by-feature: units are the release's customer defects (attributed.mjs). A unit is mapped (hit,
//   detail { featureKey, method }) or not mapped (miss, with its reason). count = k = mapped, n = units,
//   notMapped = n − k, byFeature per feature (0 included), byMethod. Under a dimension filter only the
//   units mapped to a feature still shown remain (a not-mapped defect belongs to no feature).
import { catalogEntry } from '../catalog.mjs'
import { OUTSIDE, splitLeftOut } from '../unitReasons.mjs'
import { customerAttributions, r2Regressions } from './attributed.mjs'
import { base, isCounted, releaseScope, scopeState } from './deliveryResult.mjs'
import { isRejected } from './spans.mjs'

const R2 = 'regression.after-delivery'
const CUSTOMER = 'customer.by-feature'
const METHODS = Object.freeze(['causation', 'jira', 'blame'])

const day = (instant) => String(instant).slice(0, 10)
const unit = (row, hit, code, text, detail = null) => ({ row, hit, corrected: false, detail, reason: { code, text } })
const regressionWord = (n) => `${n} regression${n === 1 ? '' : 's'}`

// row: a delivery-feature row; regressions: its attributed R2 defects.
export const r2Unit = (row, regressions) => {
  const f = row.facts
  if (!Array.isArray(f.transitions)) return unit(row, OUTSIDE, 'unreadable', `feature transitions unreadable (${f.transitionsReason ?? 'not read'})`)
  if (isRejected(f)) return unit(row, OUTSIDE, 'rejected', 'rejected, not delivered') // L1: never pending forever
  if (!f.firstDoneOrValidated) return unit(row, null, 'not-delivered', 'not delivered yet')
  const done = day(f.firstDoneOrValidated)
  if (!regressions.length) return unit(row, false, 'no-regression', `delivered ${done}, no attributed regression after delivery`)
  const list = regressions.map((a) => `${a.key} (${a.method}: ${a.basis})`).join(', ')
  return unit(row, true, 'regression', `${regressionWord(regressions.length)} after delivery ${done}: ${list}`, { regressions: regressions.map(({ key, method }) => ({ key, method })) })
}

const r2Metric = (rows, ctx) => {
  const scope = releaseScope(rows, ctx)
  const byFeature = r2Regressions(rows, scope.release)
  const classified = splitLeftOut(scope.rows.map((r) => r2Unit(r, byFeature.get(r.facts.key) ?? [])))
  const result = base(catalogEntry(R2), classified, ctx)
  const state = scopeState(scope, ctx.sources, result.n ?? 0)
  const settled = classified.units.filter((u) => u.hit !== null)
  const counts = Object.fromEntries(settled.map((u) => [u.row.facts.key, u.detail?.regressions.length ?? 0]))
  const numbers = isCounted(state)
    ? { regressions: Object.values(counts).reduce((sum, n) => sum + n, 0), byFeature: counts }
    : { value: null, ci: null, regressions: null, byFeature: null }
  return { ...result, ...state, ...numbers, release: scope.release }
}

export const customerUnit = ({ defect, attribution: a }) => (a.featureKey
  ? unit(defect.row, true, a.method, `${defect.key} → ${a.featureKey} · ${a.method}: ${a.reason}`, { featureKey: a.featureKey, method: a.method })
  : unit(defect.row, false, 'not-mapped', `${defect.key} not mapped: ${a.reason}`, { featureKey: null, method: null }))

const customerNumbers = (units, features) => {
  const mapped = units.filter((u) => u.hit)
  const per = (pick, keys) => Object.fromEntries(keys.map((key) => [key, mapped.filter((u) => pick(u) === key).length]))
  return {
    count: mapped.length, k: mapped.length, n: units.length, notMapped: units.length - mapped.length, pending: 0, value: null,
    byFeature: per((u) => u.detail.featureKey, features), byMethod: per((u) => u.detail.method, METHODS),
  }
}

const customerMetric = (rows, ctx) => {
  const scope = releaseScope(rows, ctx)
  const shown = new Set(scope.rows.map((r) => r.facts.key))
  const narrowed = scope.rows.length < scope.total
  const units = customerAttributions(rows, scope.release).map(customerUnit)
    .filter((u) => (narrowed ? shown.has(u.detail.featureKey) : true))
  const result = base(catalogEntry(CUSTOMER), { units, leftOut: [] }, ctx)
  const state = scopeState(scope, ctx.sources, units.length)
  const numbers = isCounted(state) ? customerNumbers(units, [...shown]) : { count: null, notMapped: null, byFeature: null, byMethod: null }
  return { ...result, ...state, ...numbers, release: scope.release }
}

export const ATTRIBUTED_METRICS = Object.freeze({ [R2]: r2Metric, [CUSTOMER]: customerMetric })
