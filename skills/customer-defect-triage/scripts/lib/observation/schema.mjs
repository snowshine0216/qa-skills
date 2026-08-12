import { isAbsolute } from 'node:path'
import { canonicalJson } from '../canonical-json.mjs'
import { sha256 } from '../sha256.mjs'

export const OBSERVATION_RESULT_SCHEMA_ID = 'customer-defect-triage/observation-result/v1'
export const OBSERVATION_SANITIZER_VERSION = 'customer-defect-triage/observation-sanitizer/v1'
export const OBSERVATION_OUTCOMES = Object.freeze([
  'confirmed', 'not_reproduced', 'environment_blocked', 'information_requested',
  'information_provided', 'root_cause_identified', 'workaround_identified',
  'ownership_recommended', 'unknown',
])
export const OBSERVATION_AUTHOR_KINDS = Object.freeze(['human', 'automation', 'integration', 'unknown'])
export const OBSERVATION_SOURCE_KINDS = Object.freeze(['jira_comment', 'jira_description'])
export const OBSERVATION_TERMINAL_DISPOSITIONS = Object.freeze(['completed', 'human_review_required'])

const DOCUMENT_KEYS = Object.freeze([
  'schemaVersion', 'runId', 'modelCallId', 'issueFingerprint', 'issueKey', 'lifecycleGeneration',
  'sanitizedInputHash', 'promptHash', 'outputSchemaHash', 'versionBundleId', 'manifestHash', 'resultPath',
  'requestedProvider', 'requestedModel', 'requestedReasoning', 'observedProvider', 'observedModel',
  'terminalDisposition', 'observations', 'unresolvedQuestions',
])
const OBSERVATION_KEYS = Object.freeze([
  'evidenceId', 'authorKind', 'sourceKind', 'createdAt', 'environment', 'outcome', 'confidence', 'excerpt',
])
const CONTENT_LABELS = 'reasoning|body|description|avatar|display[_\\s-]*name|customer[_\\s-]*identity'
const SECRET_LABELS = 'authorization|set[_\\s-]*cookie|cookie|api[_\\s-]*key|token|password|secret|credential|session[_\\s-]*ids?'
const LABELS = `${CONTENT_LABELS}|${SECRET_LABELS}`
const EXPLICIT_LABEL = new RegExp(String.raw`\b(?:${LABELS})\b[ \t]*[:=]`, 'i')
const LINE_PREFIX = /^(?:[ \t]*(?:(?:-\s*\[[ xX]\]|#{1,6}|>+|\d+[.)]|[-+*]|[–—•‣◦⁃])[ \t]*)*)/
const BARE_CONTENT_LABEL = new RegExp(String.raw`^(?:${CONTENT_LABELS})\b[ \t]+.+$`, 'i')
const BARE_SECRET_LABEL = new RegExp(String.raw`^(?:${SECRET_LABELS})\b[ \t]+.+$`, 'i')
const CONTENT_STATUS = /^(?:body (?:was )?(?:empty|missing)|description (?:was )?not provided|avatar failed to load)[.!?]?$/i
const SECRET_STATUS = new RegExp(String.raw`^(?:(?:password reset|token refresh)(?: (?:was|is))? (?:completed|succeeded|failed|requested)|api[_\s-]*key rotation(?: (?:was|is))? (?:completed|succeeded|failed|requested)|(?:the )?(?:password|token|api[_\s-]*key|session[_\s-]*ids?) (?:was|is) (?:missing|empty|redacted|unavailable|not provided))[.!?]?$`, 'i')
const SECRET_ASSIGNMENT = new RegExp(String.raw`\b(?:the[ \t]+)?(?:password|token|api[_\s-]*key|session[_\s-]*ids?)[ \t]+(?:was|is)[ \t]+\S+`, 'i')
const ANYWHERE_FORBIDDEN = /(?:\b(?:raw[_\s-]*(?:jira|customer)|chain[_\s-]*of[_\s-]*thought)\b|\bbearer\s+\S+|\?[^#\s]*\b(?:key|api[_\s-]*key|token|password|secret|session[_\s-]*ids?)=[^#\s]+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b(?:inc|sn)\d{5,}\b)/i

export const deepFreeze = (value) => Array.isArray(value) ? Object.freeze(value.map(deepFreeze)) :
  value && typeof value === 'object' ? Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, deepFreeze(item)]))) : value

export const hasExactKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))

const nonEmpty = (value) => typeof value === 'string' && value.length > 0
const hash = (value) => /^[a-f0-9]{64}$/.test(value ?? '')
export const isValidCreatedAt = (value) => value === null || (nonEmpty(value) && !Number.isNaN(Date.parse(value)))
const normalizeLine = (line) => line.replace(LINE_PREFIX, '')
const forbiddenTextLine = (line) => {
  const normalized = normalizeLine(line)
  return BARE_CONTENT_LABEL.test(normalized) && !CONTENT_STATUS.test(normalized) ||
    BARE_SECRET_LABEL.test(normalized) && !SECRET_STATUS.test(normalized) ||
    SECRET_ASSIGNMENT.test(normalized) && !SECRET_STATUS.test(normalized)
}
const forbiddenText = (value) => EXPLICIT_LABEL.test(value) || ANYWHERE_FORBIDDEN.test(value) || value.split(/\r?\n/).some(forbiddenTextLine)
export const containsForbiddenObservationText = (value) => typeof value === 'string' ? forbiddenText(value) :
  Array.isArray(value) ? value.some(containsForbiddenObservationText) : value && typeof value === 'object' ? Object.values(value).some(containsForbiddenObservationText) : false
const hasForbiddenObservationFreeText = ({ evidenceId, environment, excerpt }) =>
  containsForbiddenObservationText({ evidenceId, environment, excerpt })

export const OBSERVATION_RESULT_SCHEMA = deepFreeze({
  id: OBSERVATION_RESULT_SCHEMA_ID,
  document: {
    exactKeys: true, keys: DOCUMENT_KEYS, issueFingerprint: 'sha-256', lifecycleGeneration: 'positive-safe-integer',
    hashes: ['sanitizedInputHash', 'promptHash', 'outputSchemaHash', 'versionBundleId', 'manifestHash'],
    resultPath: 'absolute-path', requestedIdentity: 'non-empty-strings', observedIdentity: 'non-empty-strings',
    terminalDisposition: OBSERVATION_TERMINAL_DISPOSITIONS,
  },
  observation: {
    exactKeys: true, keys: OBSERVATION_KEYS, authorKinds: OBSERVATION_AUTHOR_KINDS,
    sourceKinds: OBSERVATION_SOURCE_KINDS, outcomes: OBSERVATION_OUTCOMES, createdAt: 'iso-8601-or-null',
    confidence: 'finite-0..1', excerptMaxLength: 240,
  },
  unresolvedQuestions: { element: 'sanitized-non-empty-string', maxLength: 240 },
  sanitizer: {
    version: OBSERVATION_SANITIZER_VERSION, freeText: 'context-aware-forbidden-labels-and-secret-patterns',
    contentLabels: CONTENT_LABELS, secretLabels: SECRET_LABELS, explicitLabelPattern: EXPLICIT_LABEL.source,
    linePrefixPattern: LINE_PREFIX.source, bareContentLabelPattern: BARE_CONTENT_LABEL.source,
    bareSecretLabelPattern: BARE_SECRET_LABEL.source, contentStatusPattern: CONTENT_STATUS.source,
    secretStatusPattern: SECRET_STATUS.source, secretAssignmentPattern: SECRET_ASSIGNMENT.source,
    anywherePattern: ANYWHERE_FORBIDDEN.source, patternFlags: { labels: 'i', keywords: 'i', url: 'i', anywhere: 'i' },
  },
})
export const OBSERVATION_RESULT_SCHEMA_HASH = sha256(canonicalJson(OBSERVATION_RESULT_SCHEMA))

const validObservation = (value) => hasExactKeys(value, OBSERVATION_KEYS) &&
  nonEmpty(value.evidenceId) && OBSERVATION_AUTHOR_KINDS.includes(value.authorKind) &&
  OBSERVATION_SOURCE_KINDS.includes(value.sourceKind) && isValidCreatedAt(value.createdAt) &&
  nonEmpty(value.environment) && OBSERVATION_OUTCOMES.includes(value.outcome) &&
  typeof value.confidence === 'number' && Number.isFinite(value.confidence) && value.confidence >= 0 && value.confidence <= 1 &&
  nonEmpty(value.excerpt) && value.excerpt.length <= 240 && !hasForbiddenObservationFreeText(value)

export const validateObservationList = (observations) => !Array.isArray(observations) || !observations.every(validObservation) ?
  { ok: false, errors: ['INVALID_OBSERVATION_LIST'] } : { ok: true, errors: [], value: deepFreeze(observations) }

const bindingErrors = (document, { evidenceIds: _evidenceIds, ...expected } = {}) => Object.entries(expected).flatMap(([key, value]) =>
  document[key] === value ? [] : [`BINDING_MISMATCH:${key}`])

const evidenceErrors = (observations, expectedEvidenceIds) => {
  if (expectedEvidenceIds === undefined) return []
  if (!Array.isArray(expectedEvidenceIds) || expectedEvidenceIds.some((id) => !nonEmpty(id)) || new Set(expectedEvidenceIds).size !== expectedEvidenceIds.length) {
    return ['INVALID_EXPECTED_EVIDENCE_IDS']
  }
  const actual = new Set(observations.map(({ evidenceId }) => evidenceId))
  const expected = new Set(expectedEvidenceIds)
  return actual.size === expected.size && [...actual].every((id) => expected.has(id)) ? [] : ['EVIDENCE_ID_SET_MISMATCH']
}

const validBatchBinding = (document) => {
  const strings = [document.runId, document.modelCallId, document.issueKey, document.requestedProvider, document.requestedModel,
    document.requestedReasoning, document.observedProvider, document.observedModel]
  return strings.every(nonEmpty) && hash(document.issueFingerprint) && Number.isSafeInteger(document.lifecycleGeneration) && document.lifecycleGeneration > 0 &&
    [document.sanitizedInputHash, document.promptHash, document.outputSchemaHash, document.versionBundleId, document.manifestHash].every(hash) &&
    isAbsolute(document.resultPath) && OBSERVATION_TERMINAL_DISPOSITIONS.includes(document.terminalDisposition)
}

export const validateObservationBatch = (document, expected = {}) => {
  if (!hasExactKeys(document, DOCUMENT_KEYS)) return { ok: false, errors: ['INVALID_DOCUMENT_KEYS'] }
  if (document.schemaVersion !== OBSERVATION_RESULT_SCHEMA_ID) return { ok: false, errors: ['INVALID_SCHEMA_VERSION'] }
  if (!validBatchBinding(document)) return { ok: false, errors: ['INVALID_BINDING_FIELDS'] }
  if (!validateObservationList(document.observations).ok || !Array.isArray(document.unresolvedQuestions) ||
    !document.unresolvedQuestions.every((question) => nonEmpty(question) && question.length <= 240 && !containsForbiddenObservationText(question))) {
    return { ok: false, errors: ['INVALID_OBSERVATION_BATCH'] }
  }
  const errors = [...bindingErrors(document, expected), ...evidenceErrors(document.observations, expected.evidenceIds)]
  return errors.length ? { ok: false, errors } : { ok: true, errors: [], value: deepFreeze(document) }
}
