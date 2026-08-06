import { describe, expect, it } from 'vitest'
import {
  attestCohortDigests,
  digestsDiverge,
  invalidateUnattestedExecutions,
} from '../lib/attestation.mjs'
import { compareExperiment, verifyExitGates } from '../lib/comparison.mjs'

const ATTESTED = Object.freeze({
  code: 'c'.repeat(64),
  agent: 'orchestrator-dispatch',
  model: 'claude-opus-4',
  runtime: 'orchestrator',
  evaluator: 'e'.repeat(64),
})

describe('cohort attestation', () => {
  it('refuses unspecified, missing, or empty digest fields', () => {
    expect(attestCohortDigests({ ...ATTESTED, model: 'unspecified' }).ok).toBe(false)
    expect(attestCohortDigests({ ...ATTESTED, model: undefined }).ok).toBe(false)
    expect(attestCohortDigests({ ...ATTESTED, code: '' }).ok).toBe(false)
    expect(attestCohortDigests(ATTESTED)).toEqual({ ok: true, failures: [] })
  })

  it('detects digests that diverge across executions', () => {
    expect(digestsDiverge(ATTESTED, ATTESTED)).toBe(false)
    expect(digestsDiverge(ATTESTED, { ...ATTESTED, model: 'other' })).toBe(true)
  })

  it('marks unattested or diverging executions invalid before compare', () => {
    const executions = [
      {
        execution_id: 'a-control',
        fixture_id: 'fx',
        repetition: 1,
        arm: 'control',
        digests: { ...ATTESTED, model: 'unspecified' },
        tokens_total: 100,
        wall_time_ms: 100,
        token_measurement_complete: true,
        invalid: false,
      },
      {
        execution_id: 'a-treatment',
        fixture_id: 'fx',
        repetition: 1,
        arm: 'treatment',
        digests: ATTESTED,
        tokens_total: 70,
        wall_time_ms: 70,
        token_measurement_complete: true,
        invalid: false,
      },
    ]
    const next = invalidateUnattestedExecutions(executions, ATTESTED)
    expect(next[0].invalid).toBe(true)
    expect(next[0].invalid_reason).toMatch(/unattested|unspecified/i)
    const report = compareExperiment(next)
    expect(verifyExitGates(report, { digests: ATTESTED }).ok).toBe(false)
  })

  it('verifyExitGates fails when cohort digests are unattested even if pairs look green', () => {
    const executions = [
      {
        execution_id: 'c', fixture_id: 'fx', repetition: 1, arm: 'control',
        tokens_total: 100, wall_time_ms: 100, token_measurement_complete: true,
        quality: { deterministic_ok: true, grader: { actionability: 5, citation: 5 } },
      },
      {
        execution_id: 't', fixture_id: 'fx', repetition: 1, arm: 'treatment',
        tokens_total: 70, wall_time_ms: 70, token_measurement_complete: true,
        quality: { deterministic_ok: true, grader: { actionability: 5, citation: 5 } },
      },
    ]
    const report = compareExperiment(executions)
    expect(verifyExitGates(report).ok).toBe(true)
    expect(verifyExitGates(report, { digests: { ...ATTESTED, model: 'unspecified' } }).ok).toBe(false)
  })
})
