// Orchestrates metric computation over ledger rows: filters, quarantine scope, breakdown,
// invariants. Pure: rows, receipts and options in → results out.
import { CATALOG, catalogEntry } from './catalog.mjs'
import { canonicalMetricId } from './functions.mjs'
import { METRIC_FUNCTIONS } from './index.mjs'
import { rowPredicate } from './filters.mjs'
import { sourceStatus } from './sources.mjs'
import { applyInvariants, checkInvariants } from './invariants.mjs'
import { dimValues } from './dims.mjs'
import { KNOWN_PIPELINES } from './pipelineViews.mjs'

const quarantineFor = (entry, sources) =>
  [...entry.requiredSources, ...entry.optionalSources].reduce((sum, id) => sum + (sources.get(id)?.quarantined ?? 0), 0)

const withExtra = (base, extraPredicate) => (extraPredicate ? (row) => base(row) && extraPredicate(row) : base)
const withoutSpan = ({ from, to, ...dims }) => dims

// codebook: the signed escape codebook or null (escape.by-code is unavailable without one).
// release / releaseFilter: Feature delivery results are per release, and the page's time span never
// narrows them (SPEC-feature-delivery §6); releaseFilter keeps the dimension filters only.
// trackedReleases: the tracked releases (L2: the default release is a tracked one), or null.
const contextFor = (id, { receipts = [], filter = {}, asOf, includeUnits = false, extraPredicate = null, codebook = null, release, trackedReleases = null, limit = null }) => {
  const sources = sourceStatus(receipts)
  return {
    sources, asOf, includeUnits, codebook, release, trackedReleases, filter, limit,
    quarantinedInScope: quarantineFor(catalogEntry(id), sources),
    unitFilter: withExtra(rowPredicate(filter), extraPredicate),
    releaseFilter: withExtra(rowPredicate(withoutSpan(filter)), extraPredicate),
  }
}

// An old function id in a total's metric id (cost.total:rtt-verify) computes its new one (functions.mjs).
export const computeOne = (id, rows, options = {}) => METRIC_FUNCTIONS[canonicalMetricId(id)](rows, contextFor(id, options))

export const computeAll = (rows, options = {}) => {
  const results = CATALOG.map((entry) => computeOne(entry.id, rows, options))
  const violations = checkInvariants({ results, rows, receipts: options.receipts ?? [] })
  return { results: applyInvariants(results, violations), violations }
}


const sizeOf = (result) => (result.kind === 'count' ? result.count ?? 0 : result.kind === 'ratio' ? result.runs ?? 0 : result.n ?? 0)

// Settled runs behind a result: n for a rate, the settled population for a cost ratio.
const settledOf = (result) => (result.kind === 'ratio' ? result.settled ?? 0 : sizeOf(result))

// A model group with fewer settled runs than this is shown but marked too few (spec §5.2).
export const TOO_FEW_RUNS = 5
const withTooFew = (dim) => (group) => (dim === 'model' ? { ...group, tooFew: settledOf(group.result) < TOO_FEW_RUNS } : group)

// One result per dimension value, recomputed on that subset; weeks oldest first, else largest first.
// `mixed` and missing (—) models are their own groups; a row with two features is in both groups.
export const breakdown = (id, rows, { dim, ...options }) => {
  const all = computeOne(id, rows, { ...options, includeUnits: true })
  const seen = (all.units ?? []).flatMap((u) => dimValues(u.row, dim))
  // Every known pipeline is a group of a pipeline breakdown, empty ones included (SPEC criterion 6).
  const known = dim === 'pipeline' && catalogEntry(id).dims.includes('pipeline') ? KNOWN_PIPELINES : []
  const keys = [...new Set([...known, ...seen])]
  const groups = keys.map((key) => ({ key, result: computeOne(id, rows, { ...options, extraPredicate: (row) => dimValues(row, dim).includes(key) }) }))
  return groups.sort((a, b) => (dim === 'week' ? a.key.localeCompare(b.key) : sizeOf(b.result) - sizeOf(a.result) || a.key.localeCompare(b.key)))
    .map(withTooFew(dim))
}
