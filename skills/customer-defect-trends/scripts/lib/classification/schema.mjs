export const ASSESSMENT_SCHEMA_VERSION = 'customer-defect-trends-assessment/v1'
export const PERSISTED_ASSESSMENT_SCHEMA_VERSION = 'customer-defect-trends-assessment/v2'
export const DECISION_CONTEXT_SCHEMA_VERSION = 'customer-defect-trends-decision-context/v1'
export const ASSESSMENT_FIELDS = Object.freeze(['deliverySurface', 'capability', 'rca'])
export const TESTING_GAP_SUBTYPES = Object.freeze([
  'missed-test',
  'no-test',
  'exact-test-not-run',
  'assertion-unknown',
])
export const TERMINAL_OUTCOMES = Object.freeze([
  'classified',
  'insufficient_evidence',
  'rejected',
  'abstained',
])
export const DECISION_STATES = Object.freeze([
  'proposed',
  'auto_accepted',
  'human_accepted',
  'needs_review',
  'insufficient_evidence',
  'conflicted',
  'stale',
  'withdrawn',
])
export const RCA_PRECEDENCE = Object.freeze([
  'unsupported',
  'environment-bound',
  'upgrade-path',
  'spec-gap',
  'missed-test',
  'no-test',
  'process-gap',
])

export const ASSESSMENT_KEYS = Object.freeze([
  'schemaVersion',
  'key',
  'snapshotId',
  'sourceBundleDigest',
  'historicalCutoff',
  'classifierVersion',
  'promptVersion',
  'rubricVersion',
  'policyVersion',
  'outcome',
  'proposed',
  'retrievalCompleteness',
  'unknownReasons',
  'counterevidence',
  'supersedes',
])

export const PERSISTED_ASSESSMENT_KEYS = Object.freeze([
  ...ASSESSMENT_KEYS,
  'decisionContext',
])
export const DECISION_CONTEXT_KEYS = Object.freeze([
  'schemaVersion',
  'key',
  'snapshotId',
  'sourceBundleDigest',
  'assessmentDigest',
  'fields',
  'integrityDigest',
])
export const DECISION_CONTEXT_FIELD_KEYS = Object.freeze([
  'acceptedValue',
  'acceptedAt',
  'requiresReview',
  'invalidatedAt',
])

export const PROPOSED_KEYS = Object.freeze(['deliverySurface', 'capability', 'rca'])
export const LIST_FIELD_KEYS = Object.freeze(['values', 'evidenceIds', 'confidence'])
export const RCA_FIELD_KEYS = Object.freeze([
  'value',
  'gist',
  'testingGapSubtype',
  'alternatives',
  'evidenceIds',
  'confidence',
])
export const CONFIDENCE_KEYS = Object.freeze([
  'provisionalScore',
  'calibratedProbability',
  'calibrationGroup',
  'sampleCount',
  'auditTargetStatus',
])
