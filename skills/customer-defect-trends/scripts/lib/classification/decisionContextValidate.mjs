import { RCA_CLASSES } from '../record/schema.mjs'
import { assessmentIdentityDigest, canonicalJson } from './digest.mjs'
import { sha256Hex } from '../evidence/identity.mjs'
import {
  ASSESSMENT_FIELDS,
  DECISION_CONTEXT_FIELD_KEYS,
  DECISION_CONTEXT_KEYS,
  DECISION_CONTEXT_SCHEMA_VERSION,
} from './schema.mjs'

const isIso = (value) => (
  typeof value === 'string' && value.length > 0 && !Number.isNaN(Date.parse(value))
)
const isStringList = (value) => (
  Array.isArray(value) && value.every((item) => typeof item === 'string')
)

function assertExactKeys(value, expected, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object`)
  }
  const extra = Object.keys(value).filter((key) => !expected.includes(key))
  const missing = expected.filter((key) => !Object.hasOwn(value, key))
  if (extra.length > 0) throw new Error(`${label} has unexpected key: ${extra[0]}`)
  if (missing.length > 0) throw new Error(`${label} missing key: ${missing[0]}`)
}

function assertAcceptedValue(field, value) {
  if (value === null) return
  if (field !== 'rca' && isStringList(value)) return
  if (field === 'rca' && RCA_CLASSES.includes(value)) return
  throw new Error(`decisionContext.fields.${field}.acceptedValue is invalid`)
}

function assertField(field, value) {
  const label = `decisionContext.fields.${field}`
  assertExactKeys(value, DECISION_CONTEXT_FIELD_KEYS, label)
  assertAcceptedValue(field, value.acceptedValue)
  const hasAcceptance = value.acceptedValue !== null || value.acceptedAt !== null
  if (hasAcceptance && (value.acceptedValue === null || !isIso(value.acceptedAt))) {
    throw new Error(`${label} acceptance binding is invalid`)
  }
  if (typeof value.requiresReview !== 'boolean') throw new Error(`${label}.requiresReview is invalid`)
  if (value.requiresReview && (!hasAcceptance || !isIso(value.invalidatedAt))) {
    throw new Error(`${label}.invalidatedAt is invalid`)
  }
  if (!value.requiresReview && value.invalidatedAt !== null) {
    throw new Error(`${label}.invalidatedAt must be null`)
  }
}

export function decisionContextDigest(context) {
  const { integrityDigest: ignored, ...material } = context ?? {}
  void ignored
  return sha256Hex(canonicalJson(material))
}

function assertOuterBindings(assessment, context) {
  for (const field of ['key', 'snapshotId', 'sourceBundleDigest']) {
    if (context[field] !== assessment[field]) throw new Error(`decisionContext ${field} mismatch`)
  }
  if (context.assessmentDigest !== assessmentIdentityDigest(assessment)) {
    throw new Error('decisionContext assessmentDigest mismatch')
  }
  if (context.integrityDigest !== decisionContextDigest(context)) {
    throw new Error('decisionContext integrityDigest mismatch')
  }
}

export function assertDecisionContextShape(assessment) {
  const context = assessment?.decisionContext
  assertExactKeys(context, DECISION_CONTEXT_KEYS, 'decisionContext')
  if (context.schemaVersion !== DECISION_CONTEXT_SCHEMA_VERSION) {
    throw new Error('decisionContext schemaVersion is invalid')
  }
  assertExactKeys(context.fields, ASSESSMENT_FIELDS, 'decisionContext.fields')
  for (const field of ASSESSMENT_FIELDS) assertField(field, context.fields[field])
  assertOuterBindings(assessment, context)
  return context
}
