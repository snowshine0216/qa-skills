// rework.count and regression.during-test (R1) (SPEC-feature-delivery §5, §13 answer 2). Pure. Units are
// the delivery-defect rows of the release's features after the dimension filters (kind, AI tested,
// project and feature apply to the defect's feature). State from the release receipt (deliveryResult.mjs).
//   rework.count: count = defects resolved Done (k = n = count), pending = unresolved, byFeature =
//   Done defects per feature (0 included); other resolutions are left out. With features but no
//   defect the count is 0.
//   R1: k / n with the Wilson interval; units per defectUnits.r1Unit.
//   M3: totals and units count each defect key once (defectUnits.onePerDefect); byFeature counts it in
//   every feature it joined.
import { catalogEntry } from '../catalog.mjs'
import { splitLeftOut } from '../unitReasons.mjs'
import { base, isCounted, releaseScope, scopeState } from './deliveryResult.mjs'
import { onePerDefect, r1Unit, reworkUnit, scopedDefects } from './defectUnits.mjs'

const REWORK = 'rework.count'
const R1 = 'regression.during-test'

const defectsOf = (rows, ctx) => {
  const scope = releaseScope(rows, ctx)
  return { scope, defects: scopedDefects(rows, scope.release, scope.rows) }
}

const perFeature = (features, hits) => Object.fromEntries(features.map((r) => [r.facts.key, hits.filter((u) => u.row.facts.featureKey === r.facts.key).length]))

const reworkMetric = (rows, ctx) => {
  const { scope, defects } = defectsOf(rows, ctx)
  const all = defects.map(reworkUnit)
  const classified = splitLeftOut(onePerDefect(all))
  const state = scopeState(scope, ctx.sources, scope.rows.length)
  const hits = classified.units.filter((u) => u.hit === true)
  const counted = isCounted(state)
  return {
    ...base(catalogEntry(REWORK), classified, ctx), ...state,
    count: counted ? hits.length : null, k: hits.length, n: hits.length, pending: classified.units.length - hits.length, value: null,
    byFeature: counted ? perFeature(scope.rows, all.filter((u) => u.hit === true)) : null, release: scope.release,
  }
}

const r1Metric = (rows, ctx) => {
  const { scope, defects } = defectsOf(rows, ctx)
  const features = new Map(scope.rows.map((r) => [r.facts.key, r.facts]))
  const classified = splitLeftOut(onePerDefect(defects.map((row) => r1Unit(row, features.get(row.facts.featureKey)))))
  const result = base(catalogEntry(R1), classified, ctx)
  const state = scopeState(scope, ctx.sources, result.n ?? 0)
  const numbers = isCounted(state) ? {} : { value: null, ci: null }
  return { ...result, ...state, ...numbers, release: scope.release }
}

export const DEFECT_METRICS = Object.freeze({ [REWORK]: reworkMetric, [R1]: r1Metric })
