export const PREVENTION_SCHEMA_VERSION = 'customer-defect-trends-prevention/v1'
export const ACTION_SCHEMA_VERSION = 'customer-defect-trends-prevention-action/v1'
export const TRIAL_SCHEMA_VERSION = 'customer-defect-trends-prevention-trial/v1'
export const EVALUATION_SCHEMA_VERSION = 'customer-defect-trends-prevention-evaluation/v1'
export const GAP_MINER_ADAPTER_VERSION = 'customer-defect-trends-gap-miner-adapter/v1'

export const SOLE_APPROVER_ROLE = 'pilot-owner'

export const ACTION_TYPES = Object.freeze([
  'detection',
  'execution-selection',
  'signal-handling',
  'evidence-repair',
])

export const PREVENTIVE_ACTION_TYPES = Object.freeze([
  'detection',
  'execution-selection',
  'signal-handling',
])

export const ACTION_STATES = Object.freeze([
  'proposed',
  'approved',
  'rejected',
  'blocked',
  'implemented',
  'withdrawn',
  'retired',
  'revised',
])

export const VERIFICATION_KINDS = Object.freeze([
  'detection-replay',
  'process-rehearsal',
  'evidence-repair',
])

export const VERIFICATION_STATUSES = Object.freeze([
  'unverified',
  'verified',
  'blocked',
  'inconclusive',
])

export const TRIAL_STATUSES = Object.freeze([
  'backlog',
  'active',
  'completed',
  'expanded',
  'revised',
  'retired',
])

export const EFFECTIVENESS_LABELS = Object.freeze([
  'inconclusive',
  'observed-association',
  'not-evaluable',
])

export const WITHDRAWAL_REASONS = Object.freeze([
  'contradictory-replay',
  'material-applicability-change',
  'missed-execution',
  'burdensome-false-alarms',
])

export const MANAGER_DECISIONS = Object.freeze([
  'prioritize-evidence-repair',
  'prioritize-investigation',
  'fund-scoped-trial',
  'expand-adoption',
  'revise-control',
  'retire-control',
  'wait-for-evidence',
])

export const UNMET_CONDITION_CODES = Object.freeze([
  'no-action',
  'approval-required',
  'budget-checkpoint-required',
  'one-active-trial',
  'authority-unavailable',
  'verification-not-verified',
  'mechanism-unproven',
  'evaluation-prerequisites-missing',
  'insufficient-exposure',
  'immature-observation',
  'adoption-incomplete',
  'renewed-approval-required',
  'evidence-repair-incomplete',
  'incomparable-exposure-or-composition',
])

export const PREVENTION_METRIC_IDS = Object.freeze([
  'approval-completion-throughput',
  'mechanism-detection-verification',
  'process-control-verification',
  'evidence-repair-verification',
  'control-adoption',
  'applicable-preventive-execution',
  'recurrence',
  'observed-outcome-comparison',
])
