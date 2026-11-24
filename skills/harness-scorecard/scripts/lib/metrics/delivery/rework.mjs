// rework.time and rework.by-fixer (SPEC-feature-delivery §5, §5.1). Pure. Units are the delivery-defect
// rows of the release's features after the dimension filters, with each defect's PRs (prUnits.mjs).
//   rework.time: days created → latest merged PR (else the Jira resolution date, said so); median and
//   p75 like lead time; unresolved = pending; other resolutions left out.
//   rework.by-fixer: count = Done defects; byClass = [{ code, label, count }] in §5.1 order (0 included),
//   so the page shows shares; unresolved = pending; other resolutions left out.
//   M3: both count each defect key once (defectUnits.onePerDefect).
import { catalogEntry } from '../catalog.mjs'
import { splitLeftOut } from '../unitReasons.mjs'
import { base, durationResult, isCounted, releaseScope, scopeState } from './deliveryResult.mjs'
import { onePerDefect, scopedDefects } from './defectUnits.mjs'
import { FIXER_CLASSES, fixerUnit, prsByKey, reworkTimeUnit } from './prUnits.mjs'

const TIME = 'rework.time'
const FIXER = 'rework.by-fixer'

const classified = (rows, ctx, unitOf) => {
  const scope = releaseScope(rows, ctx)
  const prsOf = prsByKey(rows, scope.release)
  const defects = scopedDefects(rows, scope.release, scope.rows)
  return { scope, classified: splitLeftOut(onePerDefect(defects.map((row) => unitOf(row, prsOf(row.facts.key))))) }
}

const reworkTimeMetric = (rows, ctx) => {
  const { scope, classified: units } = classified(rows, ctx, reworkTimeUnit)
  return durationResult(catalogEntry(TIME), units, ctx, scope)
}

export const classCounts = (hits) => FIXER_CLASSES.map((c) => ({ ...c, count: hits.filter((u) => u.detail?.fixer === c.code).length }))

const byFixerMetric = (rows, ctx) => {
  const { scope, classified: units } = classified(rows, ctx, fixerUnit)
  const state = scopeState(scope, ctx.sources, scope.rows.length)
  const hits = units.units.filter((u) => u.hit === true)
  const counted = isCounted(state)
  return {
    ...base(catalogEntry(FIXER), units, ctx), ...state,
    count: counted ? hits.length : null, k: hits.length, n: hits.length, pending: units.units.length - hits.length, value: null,
    byClass: counted ? classCounts(hits) : null, release: scope.release,
  }
}

export const REWORK_METRICS = Object.freeze({ [TIME]: reworkTimeMetric, [FIXER]: byFixerMetric })
