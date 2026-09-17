export const INVESTIGATION_SCHEMA_VERSION = 'customer-defect-trends-investigation/v1'
export const HYPOTHESIS_REGISTRY_VERSION = 'customer-defect-trends-hypothesis-registry/v1'
export const FINDING_SCHEMA_VERSION = 'customer-defect-trends-driver-finding/v1'
export const FINDINGS_ENVELOPE_VERSION = 'customer-defect-trends-findings/v2'
export const BATCH_POLICY_VERSION = 'customer-defect-trends-investigation-batch/v1'
export const CDA_ADAPTER_VERSION = 'customer-defect-trends-cda-adapter/v1'

export const HYPOTHESIS_IDS = Object.freeze([
  'missing-contract-validation',
  'late-change-without-revalidation',
  'insufficient-upgrade-path-validation',
  'incomplete-cross-layer-repair-validation',
])

export const HYPOTHESIS_GATE_STATUSES = Object.freeze([
  'evaluable',
  'not-evaluable',
])

export const CLAIM_KINDS = Object.freeze([
  'association',
  'introduction',
  'exposing',
  'repair',
  'test-escape',
])

export const PROOF_STATUSES = Object.freeze([
  'absent',
  'reused',
  'proven',
  'contradicted',
  'inconclusive',
  'blocked',
  'failed-counterfactual',
  'unverified',
])

export const CDA_REUSE_ACTIONS = Object.freeze([
  'reuse',
  'revalidate',
  'inapplicable',
  'blocked',
])

export const BATCH_STOP_REASONS = Object.freeze([
  'proof',
  'contradicted',
  'blocked',
  'budget-exhausted',
])

export const FITTED_MODEL_STATUS = 'deferred'
export const FITTED_MODEL_REASON = 'fitted-models-disabled'
