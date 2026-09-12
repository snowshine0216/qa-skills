import { describe, expect, it } from 'vitest'
import { joinPlanToAttempts, normalizeExecutionHistory, summarizeExecuted, summarizePlanned } from '../../lib/evidence/execution.mjs'

const scenario = {
  id: 'run-old:1',
  title: 'Scenario: login',
  planId: 'run-old',
  featureKey: 'BCIN-1',
}

describe('plan-to-attempt join', () => {
  it('joins a planned scenario to a matching attempt and leaves planned-only unknown', () => {
    const plannedOnly = { ...scenario, id: 'run-old:2', title: 'Scenario: export' }
    const joins = joinPlanToAttempts({
      scenarios: [scenario, plannedOnly],
      attempts: [{
        id: 'attempt-1',
        scenarioId: 'run-old:1',
        planId: 'run-old',
        featureKey: 'BCIN-1',
        result: 'passed',
      }],
    })
    expect(joins[0].executedStatus).toBe('supported')
    expect(joins[0].attempt.id).toBe('attempt-1')
    expect(joins[1].executedStatus).toBe('unknown')
    expect(joins[1].attempt).toBeNull()
    expect(summarizePlanned({ scenarios: [scenario, plannedOnly] }).status).toBe('supported')
    expect(summarizeExecuted(joins).status).toBe('partial')
  })

  it('missing attempt identity stays executed unknown', () => {
    const joins = joinPlanToAttempts({
      scenarios: [scenario],
      attempts: [{
        scenarioId: 'run-old:1',
        planId: 'run-old',
        result: 'passed',
      }],
    })
    expect(joins[0].executedStatus).toBe('unknown')
    expect(joins[0].reason).toBe('missing-attempt-identity')
    expect(summarizeExecuted(joins).status).toBe('unknown')
  })

  it('a plan is not an execution', () => {
    expect(summarizeExecuted(joinPlanToAttempts({
      scenarios: [scenario],
      attempts: [],
    })).status).toBe('unknown')
  })

  it('S4 retains every matching rerun in execution order while keeping the final attempt compatibility field', () => {
    const joins = joinPlanToAttempts({
      scenarios: [scenario],
      attempts: [
        { id: 'attempt-1', scenarioId: 'run-old:1', planId: 'run-old', result: 'failed' },
        { id: 'attempt-2', scenarioId: 'run-old:1', planId: 'run-old', result: 'passed', rerunOf: 'attempt-1' },
      ],
    })
    expect(joins[0].attempts.map((attempt) => attempt.id)).toEqual(['attempt-1', 'attempt-2'])
    expect(joins[0].attempt.id).toBe('attempt-2')
    expect(summarizeExecuted(joins).attempts.map((attempt) => attempt.id)).toEqual(['attempt-1', 'attempt-2'])
  })

  it('S4 retains v2 and v3 attempts, skips, failures and reruns without inventing an identity', () => {
    const history = Object.freeze({
      v2: Object.freeze({ attempts: Object.freeze([
        Object.freeze({ id: 'v2-run:login:1', scenarioId: 'login', status: 'skipped', finishedAt: '2025-01-01T00:00:00.000Z' }),
      ]) }),
      v3: Object.freeze({ execution_units: Object.freeze([
        Object.freeze({ unit_id: 'login', attempts: Object.freeze([
          Object.freeze({ id: 'v3-run:login:1', outcome: 'failed', completedAt: '2025-01-02T00:00:00.000Z' }),
          Object.freeze({ id: 'v3-run:login:2', outcome: 'passed', completedAt: '2025-01-03T00:00:00.000Z' }),
        ]) }),
      ]) }),
    })
    const normalized = normalizeExecutionHistory({ history })
    expect(normalized.status).toBe('supported')
    expect(normalized.attempts.map((attempt) => [attempt.id, attempt.scenarioId, attempt.result])).toEqual([
      ['v2-run:login:1', 'login', 'skipped'],
      ['v3-run:login:1', 'login', 'failed'],
      ['v3-run:login:2', 'login', 'passed'],
    ])
    expect(normalized.attempts.map((attempt) => attempt.rerunOf)).toEqual([null, null, 'v3-run:login:1'])
    expect(history.v3.execution_units[0].attempts).toHaveLength(2)
  })

  it('S4 rejects post-cutoff or wrong-plan/product attempts as historical proof', () => {
    const normalized = normalizeExecutionHistory({
      history: { attempts: [
        { id: 'too-late', scenarioId: 'login', planId: 'plan-a', status: 'passed', finishedAt: '2026-02-01T00:00:00.000Z', artifact: { digest: 'same' } },
        { id: 'wrong-plan', scenarioId: 'login', planId: 'plan-b', status: 'passed', finishedAt: '2025-01-01T00:00:00.000Z', artifact: { digest: 'same' } },
        { id: 'wrong-build', scenarioId: 'login', planId: 'plan-a', status: 'passed', finishedAt: '2025-01-01T00:00:00.000Z', artifact: { digest: 'other' } },
      ] },
      planIdentity: { id: 'plan-a' },
      cutoffAt: '2026-01-01T00:00:00.000Z',
      deliveredArtifact: { digest: 'same' },
    })
    expect(normalized.status).toBe('unknown')
    expect(normalized.rejected).toEqual([
      { id: 'too-late', reason: 'postdates-cutoff' },
      { id: 'wrong-plan', reason: 'plan-identity-mismatch' },
      { id: 'wrong-build', reason: 'product-identity-mismatch' },
    ])
  })

  it('S4 does not treat an untimed or product-unidentified attempt as historical proof', () => {
    const normalized = normalizeExecutionHistory({
      history: { attempts: [
        { id: 'untimed', planId: 'plan-a', status: 'passed', artifact: { digest: 'same' } },
        { id: 'no-plan', status: 'passed', finishedAt: '2025-01-01T00:00:00.000Z', artifact: { digest: 'same' } },
        { id: 'no-product', planId: 'plan-a', status: 'passed', finishedAt: '2025-01-01T00:00:00.000Z' },
      ] },
      planIdentity: { id: 'plan-a' },
      cutoffAt: '2026-01-01T00:00:00.000Z',
      deliveredArtifact: { digest: 'same' },
    })
    expect(normalized).toMatchObject({
      status: 'unknown',
      rejected: [
        { id: 'untimed', reason: 'missing-attempt-time' },
        { id: 'no-plan', reason: 'missing-plan-identity' },
        { id: 'no-product', reason: 'missing-product-identity' },
      ],
    })
  })

  it('S4 consumes the frozen v3 manifest and journal shape without dropping journal events', () => {
    const normalized = normalizeExecutionHistory({
      history: {
        manifest: { coverage_contract_version: 3, execution_contract_schema_version: 3, plan_sha256: 'plan-25.11', execution_units: [{ unit_id: 'campaign-a:master', check_ids: ['check-a'] }] },
        journal: { events: [
          { unit_id: 'campaign-a:master', status: 'pending', reason: 'scheduled', attempt: 1, evidence: null, ts: '2026-08-17T06:45:24.845Z' },
          { unit_id: 'campaign-a:master', status: 'pass', reason: null, attempt: 1, evidence: { observations: ['done'] }, ts: '2026-08-17T06:45:25.845Z' },
        ], paused: false },
        task: { feature_id: 'BCIN-9122' },
        run: { completedAt: '2026-08-17T14:03:51.302Z', productArtifact: { digest: '26.09' } },
      },
      planIdentity: { id: 'historical-plan', digest: 'plan-25.11' },
      cutoffAt: '2025-12-31T00:00:00.000Z',
      deliveredArtifact: { digest: '25.11' },
    })
    expect(normalized.rejected.map((row) => row.reason)).toEqual(['postdates-cutoff', 'postdates-cutoff'])
    expect(normalized.source).toMatchObject({ contract: 'v3-manifest-journal', inventoryStatus: 'complete' })
    expect(normalized.attempts).toEqual([])
  })

  it('S4 derives v3 completeness from each unit latest journal state', () => {
    const normalized = normalizeExecutionHistory({
      history: {
        manifest: {
          coverage_contract_version: 3,
          execution_units: [
            { unit_id: 'unit-reopened' },
            { unit_id: 'unit-finished' },
          ],
        },
        journal: {
          paused: false,
          events: [
            { unit_id: 'unit-reopened', attempt: 1, status: 'pass', ts: '2026-01-01T00:00:00Z' },
            { unit_id: 'unit-finished', attempt: 1, status: 'fail', ts: '2026-01-01T00:00:01Z' },
            { unit_id: 'unit-reopened', attempt: 2, status: 'running', ts: '2026-01-01T00:00:02Z' },
          ],
        },
      },
    })

    expect(normalized.source).toEqual({
      contract: 'v3-manifest-journal',
      inventoryStatus: 'unknown',
    })
  })

  it('S4 uses canonical v3 settled states and manifest defaults for completion', () => {
    const normalized = normalizeExecutionHistory({
      history: {
        manifest: {
          coverage_contract_version: 3,
          execution_units: [
            { unit_id: 'conditional', initial_status: 'conditional' },
            { unit_id: 'deferred', initial_status: 'deferred' },
            { unit_id: 'blocked', initial_status: 'blocked' },
            { unit_id: 'unsupported', initial_status: 'unsupported' },
            { unit_id: 'cancelled', initial_status: 'cancelled' },
          ],
        },
        journal: { paused: true, events: [] },
      },
    })

    expect(normalized.source).toEqual({
      contract: 'v3-manifest-journal',
      inventoryStatus: 'complete',
    })

    for (const initialStatus of ['pending', 'running', 'manual_required']) {
      const blocked = normalizeExecutionHistory({
        history: {
          manifest: {
            coverage_contract_version: 3,
            execution_units: [{ unit_id: initialStatus, initial_status: initialStatus }],
          },
          journal: { paused: false, events: [] },
        },
      })
      expect(blocked.source.inventoryStatus).toBe('unknown')
    }
  })
})
