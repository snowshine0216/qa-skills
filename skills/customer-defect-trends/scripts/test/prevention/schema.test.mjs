import { describe, expect, it } from 'vitest'
import { METRIC_IDS } from '../../lib/analytics/schema.mjs'
import {
  ACTION_SCHEMA_VERSION,
  ACTION_STATES,
  ACTION_TYPES,
  EFFECTIVENESS_LABELS,
  EVALUATION_SCHEMA_VERSION,
  GAP_MINER_ADAPTER_VERSION,
  MANAGER_DECISIONS,
  PREVENTION_METRIC_IDS,
  PREVENTION_SCHEMA_VERSION,
  PREVENTIVE_ACTION_TYPES,
  SOLE_APPROVER_ROLE,
  TRIAL_SCHEMA_VERSION,
  TRIAL_STATUSES,
  UNMET_CONDITION_CODES,
  VERIFICATION_KINDS,
  VERIFICATION_STATUSES,
  WITHDRAWAL_REASONS,
} from '../../lib/prevention/schema.mjs'

const expectFrozen = (value, extra) => {
  extra()
  expect(Object.isFrozen(value)).toBe(true)
  expect(() => {
    value.push('invented')
  }).toThrow()
}

describe('prevention schema versions', () => {
  it('pins prevention schema versions without competing ids', () => {
    expect(PREVENTION_SCHEMA_VERSION).toBe('customer-defect-trends-prevention/v1')
    expect(ACTION_SCHEMA_VERSION).toBe('customer-defect-trends-prevention-action/v1')
    expect(TRIAL_SCHEMA_VERSION).toBe('customer-defect-trends-prevention-trial/v1')
    expect(EVALUATION_SCHEMA_VERSION).toBe('customer-defect-trends-prevention-evaluation/v1')
    expect(GAP_MINER_ADAPTER_VERSION).toBe('customer-defect-trends-gap-miner-adapter/v1')
  })

  it('pins SOLE_APPROVER_ROLE as the pilot-owner role token', () => {
    expect(SOLE_APPROVER_ROLE).toBe('pilot-owner')
  })

  it('freezes action types with evidence-repair outside preventive controls', () => {
    expectFrozen(ACTION_TYPES, () => {
      expect(ACTION_TYPES).toEqual([
        'detection',
        'execution-selection',
        'signal-handling',
        'evidence-repair',
      ])
    })
    expectFrozen(PREVENTIVE_ACTION_TYPES, () => {
      expect(PREVENTIVE_ACTION_TYPES).toEqual([
        'detection',
        'execution-selection',
        'signal-handling',
      ])
    })
    expect(ACTION_TYPES).toContain('evidence-repair')
    expect(PREVENTIVE_ACTION_TYPES).not.toContain('evidence-repair')
  })

  it('freezes action, verification, trial, effectiveness, withdrawal, and metric vocabularies', () => {
    expectFrozen(ACTION_STATES, () => {
      expect(ACTION_STATES).toEqual([
        'proposed',
        'approved',
        'rejected',
        'blocked',
        'implemented',
        'withdrawn',
        'retired',
        'revised',
      ])
    })
    expectFrozen(VERIFICATION_KINDS, () => {
      expect(VERIFICATION_KINDS).toEqual([
        'detection-replay',
        'process-rehearsal',
        'evidence-repair',
      ])
    })
    expectFrozen(VERIFICATION_STATUSES, () => {
      expect(VERIFICATION_STATUSES).toEqual([
        'unverified',
        'verified',
        'blocked',
        'inconclusive',
      ])
    })
    expectFrozen(TRIAL_STATUSES, () => {
      expect(TRIAL_STATUSES).toEqual([
        'backlog',
        'active',
        'completed',
        'expanded',
        'revised',
        'retired',
      ])
    })
    expectFrozen(EFFECTIVENESS_LABELS, () => {
      expect(EFFECTIVENESS_LABELS).toEqual([
        'inconclusive',
        'observed-association',
        'not-evaluable',
      ])
    })
    expect(EFFECTIVENESS_LABELS).not.toContain('effective')
    expect(EFFECTIVENESS_LABELS).not.toContain('prevented')
    expectFrozen(MANAGER_DECISIONS, () => {
      expect(MANAGER_DECISIONS).toEqual([
        'prioritize-evidence-repair',
        'prioritize-investigation',
        'fund-scoped-trial',
        'expand-adoption',
        'revise-control',
        'retire-control',
        'wait-for-evidence',
      ])
    })
    expect(MANAGER_DECISIONS).not.toContain('self-review')
    expect(MANAGER_DECISIONS).not.toContain('independent-audit')
    expectFrozen(UNMET_CONDITION_CODES, () => {
      expect(UNMET_CONDITION_CODES).toEqual([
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
    })
    expectFrozen(WITHDRAWAL_REASONS, () => {
      expect(WITHDRAWAL_REASONS).toEqual([
        'contradictory-replay',
        'material-applicability-change',
        'missed-execution',
        'burdensome-false-alarms',
      ])
    })
    expectFrozen(PREVENTION_METRIC_IDS, () => {
      expect(PREVENTION_METRIC_IDS).toEqual([
        'approval-completion-throughput',
        'mechanism-detection-verification',
        'process-control-verification',
        'evidence-repair-verification',
        'control-adoption',
        'applicable-preventive-execution',
        'recurrence',
        'observed-outcome-comparison',
      ])
    })
  })

  it('keeps prevention metric ids out of analytics METRIC_IDS and forbids causal wording', () => {
    for (const metricId of PREVENTION_METRIC_IDS) {
      expect(METRIC_IDS).not.toContain(metricId)
    }
    const wording = [
      ...ACTION_TYPES,
      ...PREVENTIVE_ACTION_TYPES,
      ...ACTION_STATES,
      ...VERIFICATION_KINDS,
      ...VERIFICATION_STATUSES,
      ...TRIAL_STATUSES,
      ...EFFECTIVENESS_LABELS,
      ...WITHDRAWAL_REASONS,
      ...PREVENTION_METRIC_IDS,
      ...MANAGER_DECISIONS,
      ...UNMET_CONDITION_CODES,
    ].join(' ')
    expect(wording).not.toMatch(/effective|prevented|100%-prevented|causal-savings|\bcaused\b/)
  })
})
