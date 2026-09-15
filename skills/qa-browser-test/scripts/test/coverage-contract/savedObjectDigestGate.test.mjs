import { describe, expect, it } from 'vitest'
import { isConsumeCompatible } from '../../lib/coverage-contract/consumeCompatibility.mjs'
import { digestInstanceState } from '../../lib/coverage-contract/producerIdentity.mjs'
import { isUnitEligible } from '../../lib/coverage-contract/scheduler.mjs'
import { computeScratchFingerprint } from '../../lib/coverage-contract/scratchLifecycle.mjs'

const FIXTURE_OID = 'RPT_S36_AddRF'
const ENV_BUILD = { env: 'test-env', build: '11.6.0700' }

describe('isConsumeCompatible — saved_object digest gate', () => {
  it('saved_object refuses consume when producer and observed digests differ', () => {
    const producer = {
      fixtureOid: FIXTURE_OID,
      instanceStateDigest: digestInstanceState({ savedOid: 'A' }),
    }
    const consumer = { fixtureOid: FIXTURE_OID, requirement: 'saved_object' }

    const mismatch = isConsumeCompatible({
      producer,
      consumer,
      observed: { savedOid: 'B' },
    })
    expect(mismatch.compatible).toBe(false)
    expect(mismatch.reason).toBe('wrong_instance')

    const missingObserved = isConsumeCompatible({
      producer,
      consumer,
      observed: null,
    })
    expect(missingObserved.compatible).toBe(true)
    expect(missingObserved.reason).toBe('saved_object')
  })
})

describe('isUnitEligible — saved_object digest gate', () => {
  it('keeps the consumer ineligible when artifact_ready digest disagrees with observed instance_state', () => {
    const producerUnitId = 'scenario-36--Library-Report--authoring'
    const unit = {
      id: 'scenario-36--Library-Report--consumption',
      dependencies: [{
        from: producerUnitId,
        to: 'scenario-36--Library-Report--consumption',
        type: 'requires_artifact',
        fixtureName: FIXTURE_OID,
        fixtureOid: FIXTURE_OID,
        envBuildIdentity: ENV_BUILD,
        contractVersion: 2,
        requirement: 'saved_object',
      }],
    }
    const events = [{
      kind: 'artifact_ready',
      unit_id: producerUnitId,
      scratch_fingerprint: computeScratchFingerprint({
        unitId: producerUnitId,
        fixtureName: FIXTURE_OID,
        envBuildIdentity: ENV_BUILD,
        contractVersion: 2,
      }),
      producer_identity: {
        fixtureOid: FIXTURE_OID,
        instanceStateDigest: digestInstanceState({ savedOid: 'A' }),
        requirement: 'saved_object',
      },
      instance_state: { savedOid: 'B' },
    }]
    expect(isUnitEligible(unit, new Map(), events)).toBe(false)
  })
})
