import { canonicalJson } from './canonical-json.mjs'
import { sha256 } from './sha256.mjs'
import { isAbsolute } from 'node:path'

export const OBSERVATION_RESULT_SCHEMA_ID = 'customer-defect-triage/observation-result/v1'

export const OBSERVATION_OUTCOMES = Object.freeze([
  'confirmed', 'not_reproduced', 'environment_blocked', 'information_requested',
  'information_provided', 'root_cause_identified', 'workaround_identified',
  'ownership_recommended', 'unknown',
])

const DOCUMENT_KEYS = Object.freeze([
  'schemaVersion', 'runId', 'modelCallId', 'issueFingerprint', 'issueKey',
  'lifecycleGeneration', 'sanitizedInputHash', 'promptHash', 'outputSchemaHash',
  'versionBundleId', 'manifestHash', 'resultPath', 'requestedProvider', 'requestedModel',
  'requestedReasoning', 'observedProvider', 'observedModel', 'terminalDisposition',
  'observations', 'unresolvedQuestions',
])

const OBSERVATION_KEYS = Object.freeze([
  'evidenceId', 'authorKind', 'sourceKind', 'createdAt', 'environment', 'outcome', 'confidence', 'excerpt',
])
const AUTHOR_KINDS = Object.freeze(['human', 'automation', 'integration', 'unknown'])
const SOURCE_KINDS = Object.freeze(['jira_comment', 'jira_description'])
const TERMINAL_DISPOSITIONS = Object.freeze(['completed', 'human_review_required'])
const FORBIDDEN_TEXT = /(?:authorization\s*:|bearer\s+\S+|cookie\s*:|(?:api[_-]?)?token\s*[=:]|password\s*[=:]|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b(?:inc|sn)\d{5,}\b)/i

export const OBSERVATION_RESULT_SCHEMA = Object.freeze({
  id: OBSERVATION_RESULT_SCHEMA_ID,
  documentKeys: DOCUMENT_KEYS,
  observationKeys: OBSERVATION_KEYS,
  authorKinds: AUTHOR_KINDS,
  sourceKinds: SOURCE_KINDS,
  terminalDispositions: TERMINAL_DISPOSITIONS,
  outcomes: OBSERVATION_OUTCOMES,
  createdAt: 'iso-8601-or-null', confidence: '0..1', excerptMaxLength: 240,
})

export const OBSERVATION_RESULT_SCHEMA_HASH = sha256(canonicalJson(OBSERVATION_RESULT_SCHEMA))

const hasExactKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))

const nonEmpty = (value) => typeof value === 'string' && value.length > 0

const hash = (value) => /^[a-f0-9]{64}$/.test(value ?? '')
const validCreatedAt = (value) => value === null || (nonEmpty(value) && !Number.isNaN(Date.parse(value)))
const hasForbiddenText = (value) => Object.values(value).some((item) => typeof item === 'string' && FORBIDDEN_TEXT.test(item))
const containsForbiddenText = (value) => typeof value === 'string' ? FORBIDDEN_TEXT.test(value) :
  Array.isArray(value) ? value.some(containsForbiddenText) : value && typeof value === 'object' ? Object.values(value).some(containsForbiddenText) : false

const validObservation = (value) => hasExactKeys(value, OBSERVATION_KEYS) &&
  nonEmpty(value.evidenceId) && AUTHOR_KINDS.includes(value.authorKind) && SOURCE_KINDS.includes(value.sourceKind) && validCreatedAt(value.createdAt) &&
  nonEmpty(value.environment) && OBSERVATION_OUTCOMES.includes(value.outcome) &&
  typeof value.confidence === 'number' && Number.isFinite(value.confidence) &&
  value.confidence >= 0 && value.confidence <= 1 && nonEmpty(value.excerpt) &&
  value.excerpt.length <= 240 && !hasForbiddenText(value)

const bindingErrors = (document, { evidenceIds: _evidenceIds, ...expected } = {}) => Object.entries(expected).flatMap(([key, value]) =>
  document[key] === value ? [] : [`BINDING_MISMATCH:${key}`])

const evidenceErrors = (observations, expectedEvidenceIds) => {
  if (!expectedEvidenceIds) return []
  const allowed = new Set(expectedEvidenceIds)
  return observations.every(({ evidenceId }) => allowed.has(evidenceId)) ? [] : ['EVIDENCE_ID_MISMATCH']
}

export const validateObservationBatch = (document, expected = {}) => {
  if (!hasExactKeys(document, DOCUMENT_KEYS)) return { ok: false, errors: ['INVALID_DOCUMENT_KEYS'] }
  if (document.schemaVersion !== OBSERVATION_RESULT_SCHEMA_ID) return { ok: false, errors: ['INVALID_SCHEMA_VERSION'] }
  const scalarValues = [
    document.runId, document.modelCallId, document.issueFingerprint, document.issueKey,
    document.requestedProvider, document.requestedModel, document.requestedReasoning,
    document.observedProvider, document.observedModel,
  ]
  if (!scalarValues.every(nonEmpty) || !Number.isSafeInteger(document.lifecycleGeneration) || document.lifecycleGeneration < 1 ||
    ![document.sanitizedInputHash, document.promptHash, document.outputSchemaHash, document.versionBundleId, document.manifestHash].every(hash) ||
    !isAbsolute(document.resultPath) || !TERMINAL_DISPOSITIONS.includes(document.terminalDisposition) || containsForbiddenText(document)) {
    return { ok: false, errors: ['INVALID_BINDING_FIELDS'] }
  }
  if (!Array.isArray(document.observations) || !Array.isArray(document.unresolvedQuestions) ||
    !document.observations.every(validObservation) || !document.unresolvedQuestions.every((question) => nonEmpty(question) && question.length <= 240 && !FORBIDDEN_TEXT.test(question))) {
    return { ok: false, errors: ['INVALID_OBSERVATION_BATCH'] }
  }
  const errors = [...bindingErrors(document, expected), ...evidenceErrors(document.observations, expected.evidenceIds)]
  return errors.length ? { ok: false, errors } : { ok: true, errors: [], value: document }
}
