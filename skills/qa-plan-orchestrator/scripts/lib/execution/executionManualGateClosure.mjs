import {
  hasLegacyEvidenceSchema,
  MANUAL_GATE_RESULTS,
  validateEvidenceSchema,
} from './executionManualGateSchema.mjs'

const trimmed = (value) => String(value ?? '').trim()
const nonEmpty = (value) => typeof value === 'string' && trimmed(value) !== ''
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

const valueMatchesType = (value, type) => ({
  string: typeof value === 'string' && trimmed(value) !== '',
  number: typeof value === 'number' && Number.isFinite(value),
  boolean: typeof value === 'boolean',
  object: isObject(value),
  array: Array.isArray(value),
}[type] === true)

function valueMatchesField(value, field) {
  if (!valueMatchesType(value, field.type)) return false
  if (Array.isArray(field.enum) && !field.enum.includes(value)) return false
  if (field.type === 'string' && field.minLength != null && value.length < field.minLength) return false
  if (field.type === 'string' && field.format === 'date-time' && Number.isNaN(Date.parse(value))) return false
  if (field.type === 'array' && field.minItems != null && value.length < field.minItems) return false
  if (field.type === 'array' && field.items && !value.every((item) => valueMatchesField(item, field.items))) return false
  return true
}

function fieldFailures(schema, submission) {
  const fields = isObject(submission?.fields) ? submission.fields : {}
  return schema.required_fields.flatMap((field) => {
    const value = fields[field.name]
    return valueMatchesField(value, field)
      ? []
      : [`required field "${field.name}" is missing or violates its ${field.type} constraints`]
  })
}

const availableArtifactsByRef = (availableArtifactRefs) => new Map(
  (Array.isArray(availableArtifactRefs) ? availableArtifactRefs : [])
    .filter((artifact) => isObject(artifact) && nonEmpty(artifact.artifact_ref) && nonEmpty(artifact.kind))
    .map((artifact) => [artifact.artifact_ref, artifact]),
)

function artifactFailures(schema, submission, availableArtifactRefs) {
  const artifacts = Array.isArray(submission?.artifacts) ? submission.artifacts : []
  const available = availableArtifactsByRef(availableArtifactRefs)
  return schema.required_artifacts.flatMap((required) => {
    const submitted = artifacts.find((artifact) => artifact?.id === required.id)
    if (!submitted) return [`required artifact "${required.id}" is missing`]
    if (!nonEmpty(submitted.artifact_ref)) return [`required artifact "${required.id}" is missing artifact_ref`]
    if (submitted.kind !== required.kind) return [`required artifact "${required.id}" kind must be "${required.kind}"`]
    if (!available.has(submitted.artifact_ref)) {
      return [`required artifact "${required.id}" has unresolved artifact_ref "${submitted.artifact_ref}"`]
    }
    return available.get(submitted.artifact_ref)?.kind === required.kind
      ? []
      : [`required artifact "${required.id}" resolved kind does not match "${required.kind}"`]
  })
}

function assertionFailures(schema, submission, declared) {
  const assertions = Array.isArray(submission?.assertions) ? submission.assertions : []
  return schema.required_assertions.flatMap((required) => {
    const submitted = assertions.find((assertion) => assertion?.name === required.name)
    if (!submitted) return [`required assertion "${required.name}" is missing`]
    if (!MANUAL_GATE_RESULTS.includes(submitted.result)) {
      return [`required assertion "${required.name}" result is invalid`]
    }
    return declared !== 'pass' || submitted.result === 'pass'
      ? [] : [`required assertion "${required.name}" result is "${submitted.result}"`]
  })
}

function redactionFailures(schema, submission, availableArtifactRefs) {
  const proofs = Array.isArray(submission?.redaction_proofs) ? submission.redaction_proofs : []
  const available = availableArtifactsByRef(availableArtifactRefs)
  return schema.redaction_rules.flatMap((rule) => {
    const proof = proofs.find((candidate) => candidate?.field === rule.field)
    if (proof?.verified !== true) return [`redaction rule "${rule.field}" requires verified proof`]
    if (!nonEmpty(proof.artifact_ref)) return [`redaction rule "${rule.field}" proof is missing artifact_ref`]
    return available.has(proof.artifact_ref)
      ? []
      : [`redaction rule "${rule.field}" has unresolved artifact_ref "${proof.artifact_ref}"`]
  })
}

export function validateManualGateClosure({
  evidenceSchema, submission, availableArtifactRefs = [], acceptLegacy = false,
} = {}) {
  const schemaFailures = validateEvidenceSchema(evidenceSchema, { acceptLegacy })
  if (schemaFailures.length > 0) return { valid: false, ok: false, status: 'fail', failures: schemaFailures }
  if (hasLegacyEvidenceSchema(evidenceSchema)) return { valid: true, ok: true, status: 'pass', failures: [] }
  const declared = submission?.fields?.result
  const failures = [
    ...fieldFailures(evidenceSchema, submission),
    ...artifactFailures(evidenceSchema, submission, availableArtifactRefs),
    ...assertionFailures(evidenceSchema, submission, declared),
    ...redactionFailures(evidenceSchema, submission, availableArtifactRefs),
  ]
  const status = MANUAL_GATE_RESULTS.includes(declared) && declared !== 'pass'
    ? declared
    : failures.length > 0 ? 'fail' : 'pass'
  const valid = failures.length === 0
  return { valid, ok: status === 'pass' && valid, status, failures }
}
