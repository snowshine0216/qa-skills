import { describe, expect, it } from 'vitest'
import {
  BATCH_STOP_REASONS,
  CDA_ADAPTER_VERSION,
  CDA_REUSE_ACTIONS,
  CLAIM_KINDS,
  FINDING_SCHEMA_VERSION,
  FITTED_MODEL_REASON,
  FITTED_MODEL_STATUS,
  HYPOTHESIS_GATE_STATUSES,
  HYPOTHESIS_IDS,
  HYPOTHESIS_REGISTRY_VERSION,
  INVESTIGATION_SCHEMA_VERSION,
  PROOF_STATUSES,
  BATCH_POLICY_VERSION,
} from '../../lib/investigation/schema.mjs'

const expectFrozen = (value, extra) => {
  extra()
  expect(Object.isFrozen(value)).toBe(true)
  expect(() => {
    value.push('invented')
  }).toThrow()
}

describe('investigation schema versions', () => {
  it('pins investigation schema versions without bumping analytics', () => {
    expect(INVESTIGATION_SCHEMA_VERSION).toBe('customer-defect-trends-investigation/v1')
    expect(HYPOTHESIS_REGISTRY_VERSION).toBe('customer-defect-trends-hypothesis-registry/v1')
    expect(FINDING_SCHEMA_VERSION).toBe('customer-defect-trends-driver-finding/v1')
    expect(BATCH_POLICY_VERSION).toBe('customer-defect-trends-investigation-batch/v1')
    expect(CDA_ADAPTER_VERSION).toBe('customer-defect-trends-cda-adapter/v1')
  })

  it('freezes HYPOTHESIS_IDS as the four screening hypotheses', () => {
    expectFrozen(HYPOTHESIS_IDS, () => {
      expect(HYPOTHESIS_IDS).toEqual([
        'missing-contract-validation',
        'late-change-without-revalidation',
        'insufficient-upgrade-path-validation',
        'incomplete-cross-layer-repair-validation',
      ])
    })
  })

  it('freezes gate statuses, claim kinds, proof statuses, reuse actions and stop reasons', () => {
    expectFrozen(HYPOTHESIS_GATE_STATUSES, () => {
      expect(HYPOTHESIS_GATE_STATUSES).toEqual(['evaluable', 'not-evaluable'])
    })
    expectFrozen(CLAIM_KINDS, () => {
      expect(CLAIM_KINDS).toEqual([
        'association',
        'introduction',
        'exposing',
        'repair',
        'test-escape',
      ])
    })
    expect(CLAIM_KINDS).not.toContain('causal')
    expectFrozen(PROOF_STATUSES, () => {
      expect(PROOF_STATUSES).toEqual([
        'absent',
        'reused',
        'proven',
        'contradicted',
        'inconclusive',
        'blocked',
        'failed-counterfactual',
        'unverified',
      ])
    })
    expectFrozen(CDA_REUSE_ACTIONS, () => {
      expect(CDA_REUSE_ACTIONS).toEqual(['reuse', 'revalidate', 'inapplicable', 'blocked'])
    })
    expectFrozen(BATCH_STOP_REASONS, () => {
      expect(BATCH_STOP_REASONS).toEqual([
        'proof',
        'contradicted',
        'blocked',
        'budget-exhausted',
      ])
    })
  })

  it('defers fitted models', () => {
    expect(FITTED_MODEL_STATUS).toBe('deferred')
    expect(FITTED_MODEL_REASON).toBe('fitted-models-disabled')
  })
})
