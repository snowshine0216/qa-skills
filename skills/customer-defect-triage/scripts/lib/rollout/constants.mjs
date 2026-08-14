import { PRODUCTION_APPROVER } from '../stageTrust/contract.mjs'

export { PRODUCTION_APPROVER }

export const PROJECT_KEYS = Object.freeze(['BCDA', 'BCED', 'BCFR', 'BCIN', 'BCVE'])
export const SOURCE_REAL = 'real_scheduled_rollout'
export const SOURCE_SIMULATION = 'simulation'
export const SHADOW_MODE = 'observe-only'
export const CANARY_MODE = 'mutation-and-delivery'
export const PRESERVED_FIELDS = Object.freeze([
  'journalsPreserved', 'outboxesPreserved', 'receiptsPreserved', 'cursorsPreserved',
  'reconciliationPreserved', 'retentionHoldsPreserved', 'auditAccessPreserved', 'lastKnownGoodPreserved',
])
export const APPROVAL_SCOPES = Object.freeze({
  shadow: 'real-rollout-shadow',
  canary: 'real-rollout-canary',
  'rollback-rehearsal': 'real-rollout-rollback-rehearsal',
  cutover: 'real-rollout-cutover',
})
export const PHASE_MODE = Object.freeze({ shadow: SHADOW_MODE, canary: CANARY_MODE })
export const SCHEMAS = Object.freeze({
  scope: 'customer-defect-triage/real-rollout-scope/v1',
  window: 'customer-defect-triage/real-rollout-window/v1',
  evidence: 'customer-defect-triage/real-rollout-evidence/v1',
  approval: 'customer-defect-triage/real-rollout-approval/v1',
  rollback: 'customer-defect-triage/real-rollback-rehearsal-receipt/v1',
  cutover: 'customer-defect-triage/real-cutover-approval/v1',
  verification: 'customer-defect-triage/real-rollout-verification/v1',
  simulation: 'customer-defect-triage/rollout-simulation/v1',
  policy: 'customer-defect-triage/real-rollout-policy/v1',
  jenkinsManifest: 'customer-defect-triage/jenkins-rollout-manifest/v1',
  jenkinsReceipt: 'customer-defect-triage/jenkins-rollout-receipt/v1',
})
export const DELIVERY_RELATIVE = Object.freeze([
  'canary/delivery/teams-hourly-receipt.json',
  'canary/delivery/teams-daily-receipt.json',
  'canary/delivery/feishu-daily-receipt.json',
  'canary/delivery/rendered-payloads.md',
  'canary/delivery/inclusion-reconciliation.json',
])
export const REAL_RELATIVE = Object.freeze({
  shadowScope: 'shadow/scope.json',
  shadowWindow: 'shadow/window.json',
  shadowEvidence: 'shadow/evidence-manifest.json',
  shadowApproval: 'shadow/approval.json',
  canaryScope: 'canary/scope.json',
  canaryWindow: 'canary/window.json',
  canaryEvidence: 'canary/evidence-manifest.json',
  canaryApproval: 'canary/approval.json',
  rollbackReceipt: 'rollback-rehearsal/receipt.json',
  rollbackApproval: 'rollback-rehearsal/approval.json',
  cutoverApproval: 'cutover/approval.json',
  policy: 'policy/approval.json',
  jenkinsManifest: 'jenkins/run-manifest.json',
  jenkinsReceipt: 'jenkins/run-receipt.json',
})
export const EMPTY_CLOSURE = Object.freeze({
  unsafeMutationCount: 0, replayMismatchCount: 0, legacyNotifierOverlapCount: 0,
})
