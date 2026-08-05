import {
  definitionDigest,
  normalizeEvaluationCaseDefinition,
  RETRIEVAL_SUITES,
} from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs'
import { draftSeriesId } from './evaluationDraftModel.mjs'

const SHA256 = /^sha256:[a-f0-9]{64}$/
const DRAFT_ID = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,127}$/
const V2_COMMON_KEYS = Object.freeze([
  'schema_version', 'definition_schema_version', 'draft_id', 'kind', 'case_id',
  'target_suite', 'definition', 'definition_digest', 'enabled', 'application_state',
  'completeness', 'replay_eligibility', 'actor', 'created_at', 'series_id',
])
const LEGACY_DERIVED_KEYS = Object.freeze([
  'definition_schema_version', 'kind', 'target_suite', 'definition', 'definition_digest',
  'completeness', 'replay_eligibility', 'series_id', 'base_case_id', 'base_case_digest',
  'supersedes_draft_id', 'legacy_source_draft_id', 'rehydration', 'is_latest',
])

const invalid = message => { throw new Error(`Persisted evaluation draft is invalid: ${message}`) }
const assertKeys = (record, keys) => {
  if (JSON.stringify(Object.keys(record).toSorted()) !== JSON.stringify(keys.toSorted())) {
    invalid('envelope keys do not match schema v2')
  }
}
const assertText = (value, field) => {
  if (typeof value !== 'string' || !value.trim()) invalid(`${field} must be a non-empty string`)
}
const canonicalTimestamp = value => {
  try { return typeof value === 'string' && new Date(value).toISOString() === value } catch { return false }
}
const sanitizeLegacy = record => Object.fromEntries(
  Object.entries(record).filter(([key]) => !LEGACY_DERIVED_KEYS.includes(key)),
)

const validateLegacy = (record, fileDraftId) => {
  if (!DRAFT_ID.test(record.draft_id ?? '') || record.draft_id !== fileDraftId) invalid('legacy filename must equal draft_id')
  assertText(record.case_id, 'legacy case_id')
  if (!RETRIEVAL_SUITES.includes(record.suite)) invalid('legacy suite is unsupported')
  if (record.enabled !== false) invalid('legacy draft must not be enabled')
  if (record.application_state !== undefined && record.application_state !== 'not-enabled') {
    invalid('legacy application_state must be not-enabled')
  }
  if (!canonicalTimestamp(record.created_at)) invalid('legacy created_at must be canonical ISO-8601')
  return sanitizeLegacy(record)
}

const validateDefinition = (record) => {
  let definition
  try { definition = normalizeEvaluationCaseDefinition(record.target_suite, record.definition) } catch (error) {
    invalid(`definition is invalid: ${error.message}`)
  }
  if (definition.case_id !== record.case_id) invalid('case_id does not match definition.case_id')
  if (record.definition_digest !== definitionDigest(definition)) invalid('definition_digest does not match definition')
}

const validateV2 = (record, fileDraftId) => {
  const editKeys = record.kind === 'edit' ? ['base_case_id', 'base_case_digest'] : []
  const optionalKeys = [
    ...(record.supersedes_draft_id === undefined ? [] : ['supersedes_draft_id']),
    ...(record.legacy_source_draft_id === undefined ? [] : ['legacy_source_draft_id']),
  ]
  assertKeys(record, [...V2_COMMON_KEYS, ...editKeys, ...optionalKeys])
  if (record.definition_schema_version !== 1) invalid('definition_schema_version must equal 1')
  if (!DRAFT_ID.test(record.draft_id ?? '') || record.draft_id !== fileDraftId) invalid('filename must equal draft_id')
  if (!['edit', 'new'].includes(record.kind)) invalid('kind must be edit or new')
  if (!RETRIEVAL_SUITES.includes(record.target_suite)) invalid('target_suite is unsupported')
  assertText(record.case_id, 'case_id')
  assertText(record.actor, 'actor')
  if (!canonicalTimestamp(record.created_at)) invalid('created_at must be canonical ISO-8601')
  validateDefinition(record)
  if (record.enabled !== false || record.application_state !== 'not-enabled' || record.completeness !== 'complete') {
    invalid('schema-v2 drafts must remain complete and not enabled')
  }
  if (JSON.stringify(record.replay_eligibility) !== JSON.stringify({ eligible: true, refusal: null })) {
    invalid('replay_eligibility is invalid')
  }
  if (record.kind === 'edit' && (record.base_case_id !== record.case_id || !SHA256.test(record.base_case_digest ?? ''))) {
    invalid('edit base identity is invalid')
  }
  if (record.supersedes_draft_id !== undefined && !DRAFT_ID.test(record.supersedes_draft_id)) invalid('supersedes_draft_id is invalid')
  if (record.legacy_source_draft_id !== undefined
    && (record.legacy_source_draft_id !== record.supersedes_draft_id || !DRAFT_ID.test(record.legacy_source_draft_id))) {
    invalid('legacy_source_draft_id must equal supersedes_draft_id')
  }
  if (record.series_id !== draftSeriesId(record)) invalid('series_id does not match immutable identity')
  return record
}

export const validatePersistedDraftRecord = (record, fileDraftId) => {
  if (!record || typeof record !== 'object' || Array.isArray(record)) invalid('record must be an object')
  if (record.schema_version === 1) return validateLegacy(record, fileDraftId)
  if (record.schema_version === 2) return validateV2(record, fileDraftId)
  invalid('schema_version is unsupported')
}

const validateEdges = (records, byId) => {
  const childCounts = new Map()
  records.filter(record => record.schema_version === 2 && record.supersedes_draft_id).forEach((record) => {
    const predecessor = byId.get(record.supersedes_draft_id)
    if (!predecessor) invalid(`missing predecessor ${record.supersedes_draft_id}`)
    if (predecessor.series_id !== record.series_id) invalid('predecessor belongs to a different series')
    if (record.created_at < predecessor.created_at) invalid('successor created_at precedes its predecessor')
    if (predecessor.schema_version === 1 && record.legacy_source_draft_id !== predecessor.draft_id) {
      invalid('schema-v2 bridge must identify its legacy predecessor')
    }
    if (predecessor.schema_version === 2 && record.legacy_source_draft_id !== undefined) {
      invalid('schema-v2 successor cannot identify a legacy source')
    }
    childCounts.set(predecessor.draft_id, (childCounts.get(predecessor.draft_id) ?? 0) + 1)
  })
  if ([...childCounts.values()].some(count => count > 1)) invalid('supersession graph contains a fork')
  return childCounts
}

const revisionOrder = (left, right) => `${left.created_at}\u0000${left.draft_id}`
  .localeCompare(`${right.created_at}\u0000${right.draft_id}`)

const validateLegacyBridge = (records, byId, seriesId) => {
  const series = records.filter(record => record.series_id === seriesId)
  const legacy = series.filter(record => record.schema_version === 1).toSorted(revisionOrder)
  const v2 = series.filter(record => record.schema_version === 2)
  if (!legacy.length || !v2.length) return
  const roots = v2.filter(record => byId.get(record.supersedes_draft_id)?.schema_version !== 2)
  const latestLegacy = legacy.at(-1)
  if (roots.length !== 1 || roots[0].supersedes_draft_id !== latestLegacy.draft_id) {
    invalid('first schema-v2 revision must supersede the latest legacy revision')
  }
}

const validateCycles = (records, byId) => {
  const visited = new Set(), active = new Set()
  const visit = (record) => {
    if (active.has(record.draft_id)) invalid('supersession graph contains a cycle')
    if (visited.has(record.draft_id)) return
    active.add(record.draft_id)
    const predecessor = record.supersedes_draft_id ? byId.get(record.supersedes_draft_id) : null
    if (predecessor) visit(predecessor)
    active.delete(record.draft_id)
    visited.add(record.draft_id)
  }
  records.forEach(visit)
}

export const validateDraftGraph = (records) => {
  if (new Set(records.map(record => record.draft_id)).size !== records.length) invalid('draft_id values must be unique')
  const byId = new Map(records.map(record => [record.draft_id, record]))
  const childCounts = validateEdges(records, byId)
  validateCycles(records, byId)
  const seriesIds = [...new Set(records.filter(record => record.schema_version === 2).map(record => record.series_id))]
  seriesIds.forEach((seriesId) => {
    validateLegacyBridge(records, byId, seriesId)
    const tips = records.filter(record => record.schema_version === 2
      && record.series_id === seriesId && !childCounts.has(record.draft_id))
    if (tips.length !== 1) invalid('schema-v2 series must have exactly one latest revision')
  })
  return records
}
