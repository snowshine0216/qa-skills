import {
  definitionDigest,
  normalizeEvaluationCaseDefinition,
  RETRIEVAL_SUITES,
} from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs'
import { EvaluationError } from './evaluationErrors.mjs'

const EDIT_KEYS = Object.freeze([
  'kind', 'base_case_id', 'expected_base_digest', 'supersedes_draft_id', 'definition', 'actor',
])
const NEW_KEYS = Object.freeze([
  'kind', 'target_suite', 'supersedes_draft_id', 'definition', 'actor',
])
const SHA256 = /^sha256:[a-f0-9]{64}$/

const invalid = (message, details = {}) => {
  throw new EvaluationError('INVALID_EVALUATION_INPUT', message, { statusCode: 400, details })
}

const requiredText = (value, field) => {
  if (typeof value !== 'string' || !value.trim()) invalid(`Evaluation draft requires ${field}`, { field })
  return value.trim()
}

const assertExactKeys = (input, allowed) => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid('Evaluation draft body must be an object')
  const unknown = Object.keys(input).find(key => !allowed.includes(key))
  if (unknown) invalid(`Unknown evaluation draft field: ${unknown}`, { field: unknown })
}

const optionalDraftId = value => value === undefined
  ? undefined
  : requiredText(value, 'supersedes_draft_id')

const normalizeDefinition = (suite, value) => {
  try { return normalizeEvaluationCaseDefinition(suite, value) } catch (error) {
    invalid('Evaluation draft definition is invalid', { reason: error.message })
  }
}

const editInput = (input, governed) => {
  assertExactKeys(input, EDIT_KEYS)
  const baseCaseId = requiredText(input.base_case_id, 'base_case_id')
  const expectedBaseDigest = requiredText(input.expected_base_digest, 'expected_base_digest')
  if (!SHA256.test(expectedBaseDigest)) invalid('Evaluation draft expected_base_digest must be a SHA-256 digest', {
    field: 'expected_base_digest',
  })
  if (!governed) {
    throw new EvaluationError('EVALUATION_CASE_NOT_FOUND', `Unknown evaluation case "${baseCaseId}"`, {
      statusCode: 404, details: { case_id: baseCaseId },
    })
  }
  if (expectedBaseDigest !== governed.definition_digest) {
    throw new EvaluationError('GOVERNED_BASE_STALE', `Governed evaluation case "${baseCaseId}" has changed`, {
      statusCode: 409,
      details: { case_id: baseCaseId, expected_digest: expectedBaseDigest, current_digest: governed.definition_digest },
    })
  }
  const definition = normalizeDefinition(governed.suite, input.definition)
  if (definition.case_id !== baseCaseId) invalid('An edit cannot rename its governed case', {
    base_case_id: baseCaseId, definition_case_id: definition.case_id,
  })
  return Object.freeze({
    kind: 'edit', base_case_id: baseCaseId, base_case_digest: governed.definition_digest,
    target_suite: governed.suite, supersedes_draft_id: optionalDraftId(input.supersedes_draft_id),
    definition, actor: requiredText(input.actor, 'actor'),
  })
}

const newInput = (input) => {
  assertExactKeys(input, NEW_KEYS)
  const targetSuite = requiredText(input.target_suite, 'target_suite')
  if (!RETRIEVAL_SUITES.includes(targetSuite)) invalid('Evaluation draft target_suite is unsupported', { target_suite: targetSuite })
  return Object.freeze({
    kind: 'new', target_suite: targetSuite,
    supersedes_draft_id: optionalDraftId(input.supersedes_draft_id),
    definition: normalizeDefinition(targetSuite, input.definition),
    actor: requiredText(input.actor, 'actor'),
  })
}

export const normalizeDraftSaveInput = (input, governed) => {
  if (input?.kind === 'edit') return editInput(input, governed)
  if (input?.kind === 'new') return newInput(input)
  invalid('Evaluation draft kind must be edit or new', { field: 'kind' })
}

export const draftSeriesId = value => value.kind === 'edit'
  ? `edit:${value.target_suite}:${value.base_case_id}`
  : `new:${value.target_suite}:${value.definition.case_id}`

const legacyRefusal = draftId => Object.freeze({
  eligible: false,
  refusal: Object.freeze({
    code: 'LEGACY_INCOMPLETE_DRAFT',
    message: `Evaluation draft "${draftId}" does not contain a complete executable definition`,
    retryable: false,
    details: Object.freeze({ draft_id: draftId, required_schema_version: 2 }),
  }),
})

export const describeDraftRecord = (record, governedCases) => {
  if (record.schema_version !== 1) return record
  const governed = governedCases.find(item => item.case_id === record.case_id && item.suite === record.suite)
  const identity = governed
    ? { kind: 'edit', base_case_id: governed.case_id, target_suite: governed.suite }
    : { kind: 'new', target_suite: record.suite }
  const rehydration = governed
    ? Object.freeze({
        available: true, base_case_id: governed.case_id,
        base_case_digest: governed.definition_digest, target_suite: governed.suite,
      })
    : Object.freeze({ available: false, required: 'complete-schema-v1-definition' })
  return Object.freeze({
    ...record, ...identity, completeness: 'legacy-incomplete',
    replay_eligibility: legacyRefusal(record.draft_id), rehydration,
    series_id: governed
      ? `edit:${governed.suite}:${governed.case_id}`
      : `new:${record.suite}:${record.case_id}`,
  })
}

const staleSupersession = (input, latestDraftId = null) => {
  throw new EvaluationError('DRAFT_SUPERSESSION_STALE', 'Evaluation draft successor does not name the latest revision', {
    statusCode: 409,
    details: { supersedes_draft_id: input.supersedes_draft_id ?? null, latest_draft_id: latestDraftId },
  })
}

const revisionOrder = (left, right) => `${left.created_at ?? ''}\u0000${left.draft_id}`
  .localeCompare(`${right.created_at ?? ''}\u0000${right.draft_id}`)

export const latestDraftInSeries = (records, seriesId) => {
  const series = records.filter(record => record.series_id === seriesId)
  const supersededIds = new Set(series.map(record => record.supersedes_draft_id).filter(Boolean))
  const v2 = series.filter(record => record.schema_version === 2)
  const candidates = v2.length ? v2 : series
  return candidates.filter(record => !supersededIds.has(record.draft_id)).toSorted(revisionOrder).at(-1)
}

export const assertDraftTransition = (input, records) => {
  const seriesId = draftSeriesId(input)
  const latest = latestDraftInSeries(records, seriesId)
  if (!input.supersedes_draft_id) {
    if (latest) staleSupersession(input, latest.draft_id)
    return Object.freeze({ legacySourceDraftId: undefined })
  }
  const predecessor = records.find(record => record.draft_id === input.supersedes_draft_id)
  if (!predecessor || predecessor.series_id !== seriesId || predecessor.draft_id !== latest?.draft_id) {
    staleSupersession(input, latest?.draft_id ?? null)
  }
  return Object.freeze({ legacySourceDraftId: predecessor.schema_version === 1 ? predecessor.draft_id : undefined })
}

export const createDraftRevision = ({ input, draftId, createdAt, legacySourceDraftId }) => Object.freeze({
  schema_version: 2,
  definition_schema_version: 1,
  draft_id: draftId,
  kind: input.kind,
  case_id: input.definition.case_id,
  ...(input.supersedes_draft_id ? { supersedes_draft_id: input.supersedes_draft_id } : {}),
  ...(input.base_case_id ? { base_case_id: input.base_case_id, base_case_digest: input.base_case_digest } : {}),
  target_suite: input.target_suite,
  definition: input.definition,
  definition_digest: definitionDigest(input.definition),
  enabled: false,
  application_state: 'not-enabled',
  completeness: 'complete',
  replay_eligibility: Object.freeze({ eligible: true, refusal: null }),
  ...(legacySourceDraftId ? { legacy_source_draft_id: legacySourceDraftId } : {}),
  actor: input.actor,
  created_at: createdAt,
  series_id: draftSeriesId(input),
})
