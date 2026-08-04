const trimmed = (value) => String(value ?? '').trim()
const nonEmpty = (value) => typeof value === 'string' && trimmed(value) !== ''
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
import { validateRequiredField } from './executionEvidenceFieldSchema.mjs'

export const MANUAL_SCOPE_TYPES = Object.freeze(['mobile', 'workstation', 'api', 'general'])
export const MANUAL_GATE_RESULTS = Object.freeze(['pass', 'fail', 'blocked'])

export const hasLegacyEvidenceSchema = (value) => nonEmpty(value)

const requiredStringFailure = (value, path) => (nonEmpty(value) ? [] : [`${path} is required`])

function validateHeader(schema) {
  const versionFailures = nonEmpty(schema.evidence_schema_version)
    && !/^3\.\d+\.\d+$/.test(trimmed(schema.evidence_schema_version))
    ? ['evidence_schema.evidence_schema_version must match 3.x.y']
    : requiredStringFailure(schema.evidence_schema_version, 'evidence_schema.evidence_schema_version')
  const scopeFailures = MANUAL_SCOPE_TYPES.includes(trimmed(schema.scope))
    ? []
    : [`evidence_schema.scope must be one of ${MANUAL_SCOPE_TYPES.join('/')}`]
  const summaryFailures = nonEmpty(schema.summary) && trimmed(schema.summary).length >= 20
    ? []
    : ['evidence_schema.summary must be at least 20 characters']
  return [
    ...versionFailures,
    ...requiredStringFailure(schema.schema_id, 'evidence_schema.schema_id'),
    ...requiredStringFailure(schema.route_id, 'evidence_schema.route_id'),
    ...scopeFailures,
    ...summaryFailures,
  ]
}

function requiredArray(value, path) {
  return Array.isArray(value) && value.length > 0
    ? []
    : [`${path} must be an array with at least 1 entry`]
}

function validateRequiredArtifact(artifact) {
  const path = 'evidence_schema.required_artifacts'
  if (!isObject(artifact)) return [`${path} entries must be objects`]
  const refFailures = artifact.artifact_ref_required === true
    ? []
    : [`${path}.artifact_ref_required for ${artifact.id} must be true`]
  const requiredFailures = artifact.required === true
    ? []
    : [`${path}.required for ${artifact.id} must be true`]
  const redactionFailures = artifact.required !== true || nonEmpty(artifact.redaction_profile)
    ? []
    : [`${path}.redaction_profile for ${artifact.id} is required`]
  return [
    ...requiredStringFailure(artifact.id, `${path}.id`),
    ...requiredStringFailure(artifact.kind, `${path}.kind`),
    ...requiredFailures,
    ...refFailures,
    ...redactionFailures,
  ]
}

function validateRequiredAssertion(assertion) {
  const path = 'evidence_schema.required_assertions'
  if (!isObject(assertion)) return [`${path} entries must be objects`]
  const evaluatorFailures = ['manual', 'automated'].includes(assertion.evaluator)
    ? []
    : [`${path}.evaluator for ${assertion.name} must be manual or automated`]
  const requiredFailures = assertion.required === true
    ? []
    : [`${path}.required for ${assertion.name} must be true`]
  return [...requiredStringFailure(assertion.name, `${path}.name`), ...evaluatorFailures, ...requiredFailures]
}

function validateRedactionRule(rule) {
  const path = 'evidence_schema.redaction_rules'
  if (!isObject(rule)) return [`${path} entries must be objects`]
  const proofFailures = rule.proof_required === true
    ? []
    : [`${path}.proof_required for ${rule.field} must be true`]
  return [
    ...requiredStringFailure(rule.field, `${path}.field`),
    ...requiredStringFailure(rule.action, `${path}.action`),
    ...proofFailures,
  ]
}

const hasRequiredStringField = (fields, name, format) => Array.isArray(fields)
  && fields.some((field) => field?.name === name
    && field.type === 'string'
    && field.required === true
    && (format == null || field.format === format))

function validateCanonicalFields(fields) {
  const operatorFailures = hasRequiredStringField(fields, 'operator')
    ? []
    : ['evidence_schema.required_fields must include required string operator']
  const capturedAtFailures = hasRequiredStringField(fields, 'captured_at', 'date-time')
    ? []
    : ['evidence_schema.required_fields must include required string captured_at with date-time format']
  return [...operatorFailures, ...capturedAtFailures]
}

function validateTypedSchema(schema) {
  const lists = [
    ['required_fields', validateRequiredField],
    ['required_artifacts', validateRequiredArtifact],
    ['required_assertions', validateRequiredAssertion],
    ['redaction_rules', validateRedactionRule],
  ]
  const listFailures = lists.flatMap(([name, validateEntry]) => [
    ...requiredArray(schema[name], `evidence_schema.${name}`),
    ...(Array.isArray(schema[name]) ? schema[name].flatMap(validateEntry) : []),
  ])
  const resultField = Array.isArray(schema.required_fields)
    ? schema.required_fields.find((field) => field?.name === 'result')
    : null
  const resultEnum = resultField?.enum
  const canonicalResult = resultField?.type === 'string'
    && resultField?.required === true
    && Array.isArray(resultEnum)
    && resultEnum.length === MANUAL_GATE_RESULTS.length
    && MANUAL_GATE_RESULTS.every((value) => resultEnum.includes(value))
  const resultFailures = canonicalResult
    ? []
    : ['evidence_schema.required_fields must include required string result with pass/fail/blocked enum']
  const fieldCountFailures = Array.isArray(schema.required_fields) && schema.required_fields.length >= 3
    ? []
    : ['evidence_schema.required_fields must contain at least 3 entries']
  return [
    ...validateHeader(schema),
    ...listFailures,
    ...fieldCountFailures,
    ...validateCanonicalFields(schema.required_fields),
    ...resultFailures,
  ]
}

export function validateEvidenceSchema(value, { acceptLegacy = false } = {}) {
  if (hasLegacyEvidenceSchema(value)) {
    return acceptLegacy ? [] : ['evidence_schema legacy string is not accepted after typed-only cutover']
  }
  if (!isObject(value)) return ['evidence_schema must be a typed object or non-empty legacy string']
  return validateTypedSchema(value)
}

export const isTypedEvidenceSchema = (value) => isObject(value) && validateTypedSchema(value).length === 0
export const hasManualEvidenceSchema = (value, options) => validateEvidenceSchema(value, options).length === 0
