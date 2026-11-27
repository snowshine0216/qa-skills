// New feature test → by feature: cost per skill per feature (SPEC-unit-details §2.8), from task-metric records
// (SPEC-records-only, T39). Pure. The records are the New feature test Spend's own (metrics/taskTotals.mjs: the
// function's descriptors in taskCost.mjs, inside the filter), each read once with the cost it pays. A record's
// features are dims.mjs featuresOf: a shared_session record over runs of two features shows its full cost in
// both, counted as shared. The All features row (key null) counts each record once, so its total equals the
// function's Spend. A record with no known cost lowers k, never adds 0.
import { featuresOf } from '../metrics/dims.mjs'
import { rowPredicate } from '../metrics/filters.mjs'
import { FUNCTION_TASK_SOURCES, taskShares } from '../metrics/taskCost.mjs'

export const COST_COLUMNS = Object.freeze(['qa-test-plan', 'qa-test-run', 'qa-wdio-author'])

const cents6 = (x) => Math.round(x * 1e6) / 1e6
const isKnown = (share) => share.costUsd !== null
const onSeveral = (share) => featuresOf(share.row).length > 1

const cell = (shares, sharedCounts) => {
  const paid = shares.filter(isKnown)
  return {
    usd: paid.length ? cents6(paid.reduce((sum, s) => sum + s.costUsd, 0)) : null,
    k: paid.length, n: shares.length, shared: sharedCounts ? shares.filter(onSeveral).length : 0,
  }
}

const nftShares = (rows, filter) => FUNCTION_TASK_SOURCES['new-feature-test'].flatMap((source) => taskShares(source, rows, rowPredicate(filter)))

// key: a feature key, or null for the All features row.
export const featureCost = (rows, key, options) => {
  const all = nftShares(rows, options.filter)
  const shares = key === null ? all : all.filter((s) => featuresOf(s.row).includes(key))
  const perFeature = key !== null
  return {
    skills: Object.fromEntries(COST_COLUMNS.map((skill) => [skill, cell(shares.filter((s) => s.row.facts.skill === skill), perFeature)])),
    total: cell(shares, perFeature),
  }
}
