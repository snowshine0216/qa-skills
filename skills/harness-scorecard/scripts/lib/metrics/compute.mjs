// Orchestrates metric computation over ledger rows: filters, quarantine scope, breakdown,
// invariants. Pure: rows, receipts and options in → results out.
import { CATALOG, catalogEntry } from './catalog.mjs'
import { METRIC_FUNCTIONS } from './index.mjs'
import { rowPredicate } from './filters.mjs'
import { sourceStatus } from './sources.mjs'
import { applyInvariants, checkInvariants } from './invariants.mjs'
import { weekStart } from './week.mjs'

const quarantineFor = (entry, sources) =>
  [...entry.requiredSources, ...entry.optionalSources].reduce((sum, id) => sum + (sources.get(id)?.quarantined ?? 0), 0)

const contextFor = (id, { receipts = [], filter = {}, asOf, includeUnits = false, extraPredicate = null }) => {
  const sources = sourceStatus(receipts)
  const base = rowPredicate(filter)
  return {
    sources, asOf, includeUnits,
    quarantinedInScope: quarantineFor(catalogEntry(id), sources),
    unitFilter: extraPredicate ? (row) => base(row) && extraPredicate(row) : base,
  }
}

export const computeOne = (id, rows, options = {}) => METRIC_FUNCTIONS[id](rows, contextFor(id, options))

export const computeAll = (rows, options = {}) => {
  const results = CATALOG.map((entry) => computeOne(entry.id, rows, options))
  const violations = checkInvariants({ results, rows, receipts: options.receipts ?? [] })
  return { results: applyInvariants(results, violations), violations }
}

const dimValue = (row, dim) => (dim === 'week' ? weekStart(row.date) : row[dim]) ?? '—'

const sizeOf = (result) => (result.kind === 'count' ? result.count ?? 0 : result.kind === 'ratio' ? result.runs ?? 0 : result.n ?? 0)

// Settled runs behind a result: n for a rate, the settled population for a cost ratio.
const settledOf = (result) => (result.kind === 'ratio' ? result.settled ?? 0 : sizeOf(result))

// A model group with fewer settled runs than this is shown but marked too few (spec §5.2).
export const TOO_FEW_RUNS = 5
const withTooFew = (dim) => (group) => (dim === 'model' ? { ...group, tooFew: settledOf(group.result) < TOO_FEW_RUNS } : group)

// One result per dimension value, recomputed on that subset; weeks oldest first, else largest first.
// `mixed` and missing (—) models are their own groups.
export const breakdown = (id, rows, { dim, ...options }) => {
  const all = computeOne(id, rows, { ...options, includeUnits: true })
  const keys = [...new Set((all.units ?? []).map((u) => dimValue(u.row, dim)))]
  const groups = keys.map((key) => ({ key, result: computeOne(id, rows, { ...options, extraPredicate: (row) => dimValue(row, dim) === key }) }))
  return groups.sort((a, b) => (dim === 'week' ? a.key.localeCompare(b.key) : sizeOf(b.result) - sizeOf(a.result) || a.key.localeCompare(b.key)))
    .map(withTooFew(dim))
}
