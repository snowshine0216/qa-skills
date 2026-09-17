import { RCA_CLASSES } from '../record/schema.mjs'
import {
  ASSESSMENT_KEYS,
  ASSESSMENT_SCHEMA_VERSION,
  CONFIDENCE_KEYS,
  LIST_FIELD_KEYS,
  PROPOSED_KEYS,
  RCA_FIELD_KEYS,
  TERMINAL_OUTCOMES,
  TESTING_GAP_SUBTYPES,
  PERSISTED_ASSESSMENT_KEYS,
  PERSISTED_ASSESSMENT_SCHEMA_VERSION,
} from './schema.mjs'
import { assertDecisionContextShape } from './decisionContextValidate.mjs'

const isStringArray = (value) => Array.isArray(value) && value.every((item) => typeof item === 'string')

export function assertExactKeys(value, keys, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object`)
  }
  const present = Object.keys(value)
  const extra = present.filter((key) => !keys.includes(key))
  if (extra.length > 0) throw new Error(`${label} has unexpected key: ${extra[0]}`)
  const missing = keys.filter((key) => !Object.hasOwn(value, key))
  if (missing.length > 0) throw new Error(`${label} missing key: ${missing[0]}`)
}

function assertConfidence(value, label) {
  assertExactKeys(value, CONFIDENCE_KEYS, label)
}

function assertListField(value, label) {
  assertExactKeys(value, LIST_FIELD_KEYS, label)
  if (!isStringArray(value.values)) throw new Error(`${label}.values must be a string array`)
  if (!isStringArray(value.evidenceIds)) throw new Error(`${label}.evidenceIds must be a string array`)
  assertConfidence(value.confidence, `${label}.confidence`)
}

function assertRca(rca) {
  assertExactKeys(rca, RCA_FIELD_KEYS, 'proposed.rca')
  if (!(rca.value === null || RCA_CLASSES.includes(rca.value))) {
    throw new Error('proposed.rca.value must be a closed RCA class or null')
  }
  if (rca.value === null && rca.gist !== null) {
    throw new Error('proposed.rca.gist must be null when class is null')
  }
  if (rca.value !== null && (typeof rca.gist !== 'string' || rca.gist.length === 0)) {
    throw new Error('proposed.rca.gist is required when class is set')
  }
  if (!(rca.testingGapSubtype === null || TESTING_GAP_SUBTYPES.includes(rca.testingGapSubtype))) {
    throw new Error('proposed.rca.testingGapSubtype must be a testing-gap subtype or null')
  }
  if (!isStringArray(rca.alternatives)) throw new Error('proposed.rca.alternatives must be a string array')
  if (!isStringArray(rca.evidenceIds)) throw new Error('proposed.rca.evidenceIds must be a string array')
  assertConfidence(rca.confidence, 'proposed.rca.confidence')
}

export function assertAssessmentShape(assessment) {
  assertExactKeys(assessment, ASSESSMENT_KEYS, 'assessment')
  if (assessment.schemaVersion !== ASSESSMENT_SCHEMA_VERSION) {
    throw new Error(`schemaVersion must be ${ASSESSMENT_SCHEMA_VERSION}`)
  }
  if (!TERMINAL_OUTCOMES.includes(assessment.outcome)) {
    throw new Error('outcome must be a terminal assessment outcome')
  }
  if (typeof assessment.retrievalCompleteness !== 'boolean') {
    throw new Error('retrievalCompleteness must be a boolean')
  }
  if (!isStringArray(assessment.unknownReasons)) throw new Error('unknownReasons must be a string array')
  if (!isStringArray(assessment.counterevidence)) throw new Error('counterevidence must be a string array')
  assertExactKeys(assessment.proposed, PROPOSED_KEYS, 'proposed')
  assertListField(assessment.proposed.deliverySurface, 'proposed.deliverySurface')
  assertListField(assessment.proposed.capability, 'proposed.capability')
  assertRca(assessment.proposed.rca)
}

function drafterProjection(assessment) {
  const { decisionContext: ignored, ...core } = assessment
  void ignored
  return { ...core, schemaVersion: ASSESSMENT_SCHEMA_VERSION }
}

export function assertPersistedAssessmentShape(assessment) {
  assertExactKeys(assessment, PERSISTED_ASSESSMENT_KEYS, 'persisted assessment')
  if (assessment.schemaVersion !== PERSISTED_ASSESSMENT_SCHEMA_VERSION) {
    throw new Error('persisted assessment schemaVersion is invalid')
  }
  assertAssessmentShape(drafterProjection(assessment))
  assertDecisionContextShape(assessment)
  return assessment
}
