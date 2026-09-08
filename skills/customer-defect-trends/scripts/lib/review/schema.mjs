export const REVIEW_EVENT_SCHEMA_VERSION = 'customer-defect-trends-review-event/v1'

export const AUTHORIZATION_SCHEMA_VERSION = 'customer-defect-trends-authorization/v1'

export const QUALIFIABLE_FIELDS = Object.freeze(['deliverySurface', 'capability', 'rca'])

export const COHORTS = Object.freeze(['alignment', 'calibration', 'audit'])

export const OPERATING_BUDGET = Object.freeze({ random: 8, exceptions: 8, impact: 4 })

export const REVIEW_OUTCOMES = Object.freeze([
  'accept',
  'correct',
  'unresolved',
  'positive-unchanged',
])

export const REVIEW_EVENT_KEYS = Object.freeze([
  'schemaVersion',
  'reasons',
  'inclusionProbability',
  'snapshotId',
  'evidenceDigest',
  'classifierVersion',
  'rubricVersion',
  'policyVersion',
  'originalProposed',
  'reviewedValue',
  'reviewerId',
  'reviewedAt',
  'adjudicationState',
  'outcome',
])
