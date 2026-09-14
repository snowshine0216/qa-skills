import { assessmentIdentityDigest, valuesEqual } from './digest.mjs'
import { assertAssessmentShape, assertPersistedAssessmentShape } from './assessmentValidate.mjs'
import { assertDecisionContextShape, decisionContextDigest } from './decisionContextValidate.mjs'
import {
  ASSESSMENT_FIELDS,
  ASSESSMENT_SCHEMA_VERSION,
  DECISION_CONTEXT_SCHEMA_VERSION,
  PERSISTED_ASSESSMENT_SCHEMA_VERSION,
} from './schema.mjs'

const acceptedValue = (record, field) => {
  if (field === 'rca') return record?.rcaClass ?? null
  const value = record?.[field]
  return Array.isArray(value) ? [...value] : null
}

const acceptedAt = (record, field) => record?.overlay?.[`${field}AcceptedAt`] ?? null

const bindingFor = (record, field) => {
  const stamp = acceptedAt(record, field)
  return stamp ? { acceptedValue: acceptedValue(record, field), acceptedAt: stamp } : {
    acceptedValue: null,
    acceptedAt: null,
  }
}

const sameBinding = (left, right) => (
  left?.acceptedAt === right?.acceptedAt
  && valuesEqual(left?.acceptedValue ?? null, right?.acceptedValue ?? null)
)

const laterThan = (value, boundary) => (
  typeof value === 'string'
  && typeof boundary === 'string'
  && Date.parse(value) > Date.parse(boundary)
)

const afterBoundary = (value, boundary) => boundary == null || laterThan(value, boundary)
const validTimestamp = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value))

export const acknowledgesField = (current, previous) => (
  validTimestamp(current?.acceptedAt)
  && !sameBinding(current, previous)
  && afterBoundary(current.acceptedAt, previous?.acceptedAt)
  && afterBoundary(current.acceptedAt, previous?.invalidatedAt)
)

const invalidField = (binding, invalidatedAt) => ({
  ...binding,
  requiresReview: true,
  invalidatedAt,
})

const strictLegacy = (assessment) => {
  try { assertAssessmentShape(assessment); return true } catch { return false }
}

function previousContextState(previousAssessment, key) {
  if (!previousAssessment) return { kind: 'none', context: null }
  if (previousAssessment.key !== key) return { kind: 'invalid', context: null }
  if (previousAssessment.schemaVersion !== PERSISTED_ASSESSMENT_SCHEMA_VERSION) {
    return strictLegacy(previousAssessment)
      ? { kind: 'legacy', context: null }
      : { kind: 'invalid', context: null }
  }
  try {
    return { kind: 'valid', context: assertDecisionContextShape(previousAssessment) }
  } catch {
    return { kind: 'invalid', context: null }
  }
}

function nextFieldContext({ binding, previousField, priorKind, sourceChanged, at }) {
  if (binding.acceptedAt === null) return { ...binding, requiresReview: false, invalidatedAt: null }
  if (sourceChanged || priorKind === 'invalid') return invalidField(binding, at)
  if (priorKind !== 'valid') return { ...binding, requiresReview: false, invalidatedAt: null }
  if (previousField.requiresReview) {
    if (acknowledgesField(binding, previousField)) {
      return { ...binding, requiresReview: false, invalidatedAt: null }
    }
    return invalidField(binding, previousField.invalidatedAt)
  }
  if (sameBinding(binding, previousField) || acknowledgesField(binding, previousField)) {
    return { ...binding, requiresReview: false, invalidatedAt: null }
  }
  return invalidField(binding, at)
}

function contextFields({ assessment, previousAssessment, record, at }) {
  const prior = previousContextState(previousAssessment, assessment.key)
  const sourceChanged = Boolean(
    previousAssessment
    && previousAssessment.sourceBundleDigest !== assessment.sourceBundleDigest,
  )
  return Object.fromEntries(ASSESSMENT_FIELDS.map((field) => [field, nextFieldContext({
    binding: bindingFor(record, field),
    previousField: prior.context?.fields?.[field],
    priorKind: prior.kind,
    sourceChanged,
    at,
  })]))
}

export function createPersistedAssessment({ assessment, previousAssessment, record, at } = {}) {
  if (assessment?.key !== record?.key) throw new Error('assessment record key mismatch')
  const persisted = { ...assessment, schemaVersion: PERSISTED_ASSESSMENT_SCHEMA_VERSION }
  const material = {
    schemaVersion: DECISION_CONTEXT_SCHEMA_VERSION,
    key: assessment.key,
    snapshotId: assessment.snapshotId,
    sourceBundleDigest: assessment.sourceBundleDigest,
    assessmentDigest: assessmentIdentityDigest(assessment),
    fields: contextFields({ assessment, previousAssessment, record, at }),
  }
  const decisionContext = { ...material, integrityDigest: decisionContextDigest(material) }
  return assertPersistedAssessmentShape({ ...persisted, decisionContext })
}

export function validateDecisionContext(assessment) {
  try {
    assertPersistedAssessmentShape(assessment)
    return true
  } catch {
    return false
  }
}

const failClosedFields = (record) => Object.fromEntries(
  ASSESSMENT_FIELDS.map((field) => [field, acceptedAt(record, field) !== null]),
)

export function evidenceChangedFields({ assessment, record } = {}) {
  if (assessment?.schemaVersion === ASSESSMENT_SCHEMA_VERSION) {
    return strictLegacy(assessment) ? {} : failClosedFields(record)
  }
  if (assessment?.schemaVersion !== PERSISTED_ASSESSMENT_SCHEMA_VERSION) {
    return failClosedFields(record)
  }
  if (assessment.key !== record?.key) return failClosedFields(record)
  if (!validateDecisionContext(assessment)) return failClosedFields(record)
  return Object.fromEntries(ASSESSMENT_FIELDS.map((field) => {
    const context = assessment.decisionContext.fields[field]
    const binding = bindingFor(record, field)
    const acknowledged = acknowledgesField(binding, context)
    return [field, (context.requiresReview || !sameBinding(binding, context)) && !acknowledged]
  }))
}

export function publicAssessment(assessment) {
  if (!assessment) return null
  const { decisionContext: ignored, ...core } = assessment
  void ignored
  return { ...core, schemaVersion: ASSESSMENT_SCHEMA_VERSION }
}
