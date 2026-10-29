import { partitionSnapshot } from './snapshotFilter.mjs'
import { computeRetrievalMetrics } from './retrievalMetrics.mjs'
import { MUTATION_GUARDS } from './mutationGuards.mjs'

const tokenize = (value) => new Set(String(value || '').toLowerCase().match(/[a-z0-9]+/g) || [])

const overlap = (left, right) => [...left].filter((term) => right.has(term)).length

const fixtureRow = (record, fixture) => ({
  status: 'approved',
  available_at: '2026-08-01T00:00:00.000Z',
  knowledge_snapshot_id: record.knowledge_snapshot_id,
  source_snapshot_id: record.source_snapshot_id,
  feature_keys: [],
  lineage_keys: [],
  facets: {},
  projection_valid: true,
  applies: true,
  ...fixture,
})

const scoreRow = (row, queryTerms) => {
  const matched = [...queryTerms].filter((term) => tokenize(row.search_text).has(term))
  return { ...row, score: matched.length * 10 + Number(row.boost || 0), matched_terms: matched }
}

const passesFacets = (row, required = {}) => Object.entries(required).every(([field, values]) => {
  const actual = new Set(row.facets?.[field] || [])
  return values.every((value) => actual.has(value))
})

const gateFailures = (record, metrics, selectedRows, trace) => {
  const gates = record.gates || {}
  const failures = [
    [metrics.recall >= (gates.recall ?? 1), `recall:${metrics.recall}`],
    [metrics.precision >= (gates.precision ?? 0), `precision:${metrics.precision}`],
    [metrics.ndcg >= (gates.ndcg ?? 0), `ndcg:${metrics.ndcg}`],
    [metrics.negative_hits.length === 0, `negative_hits:${metrics.negative_hits.join(',')}`],
    [!record.expected_empty || selectedRows.length === 0, `expected_empty:selected=${selectedRows.length}`],
    [!record.exact_rank1 || selectedRows[0]?.artifact_id === record.exact_rank1, `rank1:${selectedRows[0]?.artifact_id || 'none'}`],
    [passesFacets({ facets: Object.fromEntries(Object.keys(record.assert_selected_facets || {}).map((field) => [field, [...new Set(selectedRows.flatMap((row) => row.facets?.[field] || []))]])) }, record.assert_selected_facets), 'selected_facets_missing'],
    [(record.expected_projection_errors ?? 0) === trace.rejected.filter(({ reason }) => reason === 'invalid_projection').length, 'projection_error_count'],
  ]
  return failures.filter(([valid]) => !valid).map(([, message]) => message)
}

export function runRetrievalCase(record, mutations = {}) {
  const context = {
    as_of: record.as_of,
    knowledge_snapshot_id: record.knowledge_snapshot_id,
    feature_id: record.feature_id,
    excluded_keys: record.excluded_keys || [],
    required_facets: record.required_facets || {},
  }
  const partition = partitionSnapshot((record.fixtures || []).map((fixture) => fixtureRow(record, fixture)), context, mutations)
  const queryTerms = tokenize(record.query)
  const minOverlap = (mutations.disabled || []).includes(MUTATION_GUARDS.overlap) ? 0 : (record.min_overlap ?? 1)
  const ranked = partition.eligible
    .map((row) => scoreRow(row, queryTerms))
    .filter(({ matched_terms: terms }) => terms.length >= minOverlap)
    .sort((left, right) => right.score - left.score || left.artifact_id.localeCompare(right.artifact_id))
  const belowOverlap = partition.eligible
    .filter((row) => !ranked.some(({ artifact_id: artifactId }) => artifactId === row.artifact_id))
    .map((row) => ({ ...row, reason: 'below_min_overlap' }))
  const selectedRows = ranked.slice(0, record.limit || 5)
  const selected = selectedRows.map(({ artifact_id: artifactId }) => artifactId)
  const metrics = computeRetrievalMetrics(selected, record.positives, record.negatives, record.limit || 5)
  const trace = { eligible: ranked, rejected: [...partition.rejected, ...belowOverlap] }
  const failures = gateFailures(record, metrics, selectedRows, trace)
  return { case_id: record.case_id, passed: failures.length === 0, failures, selected, metrics, trace }
}
