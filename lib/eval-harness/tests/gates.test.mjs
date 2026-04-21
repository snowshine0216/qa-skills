import { describe, it, expect } from 'vitest'
import { evaluateGates, appliesStageFailure } from '../gates.mjs'

const stage = (stageId, guardrails, { ok = true } = {}) => ({
  stageId, round: 1, ok, durationMs: 0, guardrails,
})

describe('evaluateGates', () => {
  it('passes when policy is empty', () => {
    const r = evaluateGates({ stages: [stage('s1', [{ id: 'g1', ok: false }])], policy: {} })
    expect(r.passed).toBe(true)
    expect(r.blocking).toEqual([])
  })

  it('passes when all gated guardrails are ok', () => {
    const stages = [
      stage('s1', [{ id: 'g1', ok: true }, { id: 'g2', ok: true }]),
      stage('s2', [{ id: 'g3', ok: true }]),
    ]
    const r = evaluateGates({ stages, policy: { s1: ['g1'], s2: ['g3'] } })
    expect(r.passed).toBe(true)
  })

  it('fails when a gated guardrail is not ok', () => {
    const stages = [stage('s1', [{ id: 'g1', ok: false, failure: 'nope' }])]
    const r = evaluateGates({ stages, policy: { s1: ['g1'] } })
    expect(r.passed).toBe(false)
    expect(r.blocking).toEqual([
      { stageId: 's1', gateId: 'g1', failure: 'nope' },
    ])
  })

  it('ignores non-gated guardrail failures (observability only)', () => {
    const stages = [stage('s1', [
      { id: 'g_obs', ok: false, failure: 'soft fail' },
      { id: 'g_gated', ok: true },
    ])]
    const r = evaluateGates({ stages, policy: { s1: ['g_gated'] } })
    expect(r.passed).toBe(true)
    expect(r.blocking).toEqual([])
  })

  it('flags gated guardrail that is absent from the stage as a block', () => {
    // Policy says this must pass — but the adapter never emitted it.
    // Safer to fail than silently pass.
    const r = evaluateGates({
      stages: [stage('s1', [{ id: 'different', ok: true }])],
      policy: { s1: ['required_gate'] },
    })
    expect(r.passed).toBe(false)
    expect(r.blocking[0].gateId).toBe('required_gate')
    expect(r.blocking[0].failure).toMatch(/not emitted|missing/i)
  })

  it('carries forward multiple blocking violations', () => {
    const stages = [
      stage('s1', [{ id: 'g1', ok: false, failure: 'a' }, { id: 'g2', ok: false, failure: 'b' }]),
      stage('s2', [{ id: 'g3', ok: false, failure: 'c' }]),
    ]
    const r = evaluateGates({ stages, policy: { s1: ['g1', 'g2'], s2: ['g3'] } })
    expect(r.passed).toBe(false)
    expect(r.blocking.map(b => b.gateId)).toEqual(['g1', 'g2', 'g3'])
  })
})

describe('appliesStageFailure', () => {
  it('treats exhausted retryable stages as hard failures', () => {
    const s = { stageId: 's1', ok: false, round: 3, retryable: true, exhausted: true, guardrails: [] }
    expect(appliesStageFailure(s)).toBe(true)
  })

  it('treats non-retryable stages that fail as hard failures', () => {
    const s = { stageId: 's1', ok: false, round: 1, retryable: false, guardrails: [] }
    expect(appliesStageFailure(s)).toBe(true)
  })

  it('does NOT treat a rescued stage as a failure', () => {
    const s = { stageId: 's1', ok: true, round: 2, retryable: true, rescue: true, guardrails: [] }
    expect(appliesStageFailure(s)).toBe(false)
  })

  it('does NOT treat a clean pass as a failure', () => {
    const s = { stageId: 's1', ok: true, round: 1, retryable: true, guardrails: [] }
    expect(appliesStageFailure(s)).toBe(false)
  })
})
