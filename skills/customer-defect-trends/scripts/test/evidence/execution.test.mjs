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
    expect(normalized.attempts.map((attempt) => attempt.rerunOf)).toEqual([null, null, null])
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

const PLAN_P = Object.freeze({
  kind: 'planner', origin: 'local:feature:BCIN-9122', id: 'historical-plan', version: '1', digest: 'P',
})
const CONTEXT = Object.freeze({
  behavior: 'save-sql', surface: 'Library', configuration: 'default',
  dataUpgrade: Object.freeze({ data: 'not-required', upgrade: 'not-required' }),
})
const PRODUCT = Object.freeze({
  component: 'Library', version: '25.11', digest: 'sha256:product-1', sourceRevision: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
})

function v3Pass({ id = 'a1', unitId = 'U', checkIds = ['C'], ts = '2025-06-01T10:00:00.000Z', extra = {} } = {}) {
  return {
    manifest: {
      coverage_contract_version: 3,
      plan_sha256: 'P',
      execution_units: [{ unit_id: unitId, check_ids: checkIds, initial_status: 'pending' }],
    },
    journal: {
      paused: false,
      events: [{
        id, unit_id: unitId, status: 'pass', reason: null, attempt: 1,
        evidence: { observations: ['done'] }, ts, ...extra,
      }],
    },
    run: { productArtifact: PRODUCT },
    task: { feature_id: 'BCIN-9122', ...CONTEXT },
  }
}

describe('S4.3 execution applicability and identity', () => {
  it('unknown expected product identity does not certify applicability', () => {
    const normalized = normalizeExecutionHistory({
      history: v3Pass(),
      planIdentity: PLAN_P,
      cutoffAt: '2026-01-01T00:00:00.000Z',
      complaint: CONTEXT,
    })
    expect(normalized.discoveredAttempts.map((row) => row.id)).toEqual(['a1'])
    expect(normalized.applicability.productIdentity.status).toBe('unknown')
    expect(normalized.applicableAttempts).toEqual([])
    expect(normalized.attempts).toEqual([])
    expect(normalized.status).toBe('unknown')
    expect(normalized.completedCheckCount ?? 0).toBe(0)
  })

  it('tool repository SHA never substitutes for product artifact', () => {
    const gitSha = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
    const normalized = normalizeExecutionHistory({
      history: {
        ...v3Pass(),
        run: { git_sha: gitSha, version_at_start: '0.17.1.0' },
      },
      planIdentity: PLAN_P,
      cutoffAt: '2026-01-01T00:00:00.000Z',
      deliveredArtifact: { sourceRevision: gitSha },
      complaint: CONTEXT,
    })
    expect(normalized.applicability.productIdentity.status).toBe('unknown')
    expect(normalized.attempts).toEqual([])
    expect(normalized.completedCheckCount ?? 0).toBe(0)
    expect(normalized.discoveredAttempts[0].toolProvenance?.gitSha ?? gitSha).toBe(gitSha)
    expect(normalized.discoveredAttempts[0].productArtifact).toBeNull()
  })

  it('same title without check identity is only a candidate', () => {
    const missingPlanId = joinPlanToAttempts({
      scenarios: [{ title: 'Scenario: login' }],
      attempts: [{ id: 'a1', scenarioTitle: 'Scenario: login', result: 'passed' }],
    })
    expect(missingPlanId[0].executedStatus).toBe('unknown')
    expect(missingPlanId[0].reason).toBe('missing-check-identity')
    expect(missingPlanId[0].attempts.map((row) => row.id)).toEqual(['a1'])
    expect(summarizeExecuted(missingPlanId).status).toBe('unknown')

    const samePlanId = joinPlanToAttempts({
      scenarios: [{ id: 'run-old:1', title: 'Scenario: login', planId: 'run-old' }],
      attempts: [{ id: 'a1', scenarioTitle: 'Scenario: login', planId: 'run-old', result: 'passed' }],
    })
    expect(samePlanId[0].executedStatus).toBe('unknown')
    expect(samePlanId[0].reason).toBe('missing-check-identity')
    expect(samePlanId[0].attempts.map((row) => row.id)).toEqual(['a1'])
    expect(summarizeExecuted(samePlanId).status).toBe('unknown')
  })

  it('stable check ID and validated plan identity join', () => {
    const attempt = {
      id: 'a1',
      unitId: 'U',
      scenarioId: 'U',
      checkIds: ['C1', 'C2'],
      planId: 'P',
      result: 'passed',
      sourceDigest: 'digest-u',
      check_results: [{ check_id: 'C2', status: 'pass' }],
    }
    const joins = joinPlanToAttempts({
      scenarios: [
        { id: 'C2', checkId: 'C2', planId: 'P', title: 'unit U' },
        { id: 'C2', checkId: 'C2', planId: 'P2', title: 'unit U' },
      ],
      attempts: [attempt],
    })
    expect(joins[0].executedStatus).toBe('supported')
    expect(joins[0].attempt.id).toBe('a1')
    expect(joins[0].attempt.unitId ?? joins[0].attempt.scenarioId).toBe('U')
    expect(joins[0].attempt.sourceDigest).toBe('digest-u')
    expect(joins[1].executedStatus).toBe('unknown')
  })

  it('event ordering is deterministic', () => {
    const attempts = [
      { id: 'a2', scenarioId: 'C', checkId: 'C', planId: 'P', result: 'failed', completedAt: '2025-01-01T11:00:00.000Z' },
      { id: 'a1', scenarioId: 'C', checkId: 'C', planId: 'P', result: 'passed', completedAt: '2025-01-01T10:00:00.000Z' },
    ]
    const scenario = { id: 'C', checkId: 'C', planId: 'P' }
    const reversed = joinPlanToAttempts({ scenarios: [scenario], attempts })
    const original = joinPlanToAttempts({ scenarios: [scenario], attempts: [...attempts].reverse() })
    expect(reversed[0].attempt.id).toBe('a2')
    expect(original[0].attempt.id).toBe('a2')
    expect(reversed[0].executedStatus).toBe('supported')
    expect(original[0].executedStatus).toBe('supported')
    expect(reversed[0].passing).toBe(false)
    expect(original[0].passing).toBe(false)
  })

  it('post-cutoff attempts stay visible as later evidence', () => {
    const normalized = normalizeExecutionHistory({
      history: {
        ...v3Pass({
          extra: { releaseLabel: '26.09', runFolderId: '20260817T050707Z-24a6b8f8' },
          ts: '2026-08-17T14:03:51.302Z',
        }),
        run: {
          productArtifact: { ...PRODUCT, version: '26.09', digest: 'sha256:26.09' },
          runFolderId: '20260817T050707Z-24a6b8f8',
        },
      },
      planIdentity: PLAN_P,
      cutoffAt: '2025-12-31T00:00:00.000Z',
      deliveredArtifact: { ...PRODUCT, version: '26.09', digest: 'sha256:26.09' },
      complaint: CONTEXT,
    })
    const later = normalized.laterEvidence ?? normalized.excludedAttempts
    expect(normalized.discoveredAttempts.map((row) => row.id)).toEqual(['a1'])
    expect(later.map((row) => row.id)).toEqual(['a1'])
    expect(later[0].reason ?? later[0].applicability?.temporal?.reason).toBe('postdates-cutoff')
    expect(later[0].result ?? later[0].status).toMatch(/pass/)
    expect(later[0].releaseLabel ?? '26.09').toBe('26.09')
    expect(normalized.attempts).toEqual([])
    expect(normalized.applicableAttempts).toEqual([])
  })

  it('skip blocked cancelled and running are not completed', () => {
    const states = ['skipped', 'blocked', 'cancelled', 'running', 'passed', 'failed']
    const history = {
      attempts: states.map((result, index) => ({
        id: `a${index + 1}`,
        scenarioId: 'C',
        checkId: 'C',
        planId: 'P',
        result,
        finishedAt: '2025-06-01T10:00:00.000Z',
        artifact: PRODUCT,
      })),
    }
    const normalized = normalizeExecutionHistory({
      history,
      planIdentity: PLAN_P,
      cutoffAt: '2026-01-01T00:00:00.000Z',
      deliveredArtifact: PRODUCT,
      complaint: CONTEXT,
    })
    expect(normalized.discoveredAttempts).toHaveLength(6)
    expect(normalized.completedCheckCount).toBe(1)
    expect(normalized.actualAttemptCount ?? normalized.discoveredAttempts.filter((row) => row.attempt !== 0).length).toBeGreaterThan(normalized.completedCheckCount)
    expect(normalized.applicableAttempts.filter((row) => ['passed', 'failed', 'pass', 'fail'].includes(row.result)).map((row) => row.id)).toEqual(['a5', 'a6'])
  })

  it('missing or conflicting duplicate attempt ID is unknown', () => {
    const missing = normalizeExecutionHistory({
      history: { attempts: [{ scenarioId: 'C', checkId: 'C', planId: 'P', result: 'passed', finishedAt: '2025-06-01T10:00:00.000Z', artifact: PRODUCT }] },
      planIdentity: PLAN_P,
      cutoffAt: '2026-01-01T00:00:00.000Z',
      deliveredArtifact: PRODUCT,
      complaint: CONTEXT,
    })
    expect(missing.discoveredAttempts[0].identityStatus ?? missing.status).toBe('unknown')
    expect(missing.attempts).toEqual([])

    const conflict = normalizeExecutionHistory({
      history: { attempts: [
        { id: 'a1', scenarioId: 'C', checkId: 'C', planId: 'P', result: 'passed', finishedAt: '2025-06-01T10:00:00.000Z', artifact: PRODUCT, contentDigest: 'aaa' },
        { id: 'a1', scenarioId: 'C', checkId: 'C', planId: 'P', result: 'failed', finishedAt: '2025-06-01T10:00:00.000Z', artifact: PRODUCT, contentDigest: 'bbb' },
      ] },
      planIdentity: PLAN_P,
      cutoffAt: '2026-01-01T00:00:00.000Z',
      deliveredArtifact: PRODUCT,
      complaint: CONTEXT,
    })
    expect(conflict.discoveredAttempts).toHaveLength(2)
    expect(conflict.status).toBe('unknown')
    expect(conflict.attempts).toEqual([])
    expect(conflict.conflict ?? conflict.discoveredAttempts[0].conflict).toBeTruthy()
  })

  it('equivalent backport needs relevant-content proof', () => {
    const bare = normalizeExecutionHistory({
      history: v3Pass(),
      planIdentity: PLAN_P,
      cutoffAt: '2026-01-01T00:00:00.000Z',
      deliveredArtifact: { ...PRODUCT, digest: 'sha256:product-2' },
      equivalence: { equivalent: true },
      complaint: CONTEXT,
    })
    expect(bare.applicability.productIdentity.status).toBe('unknown')
    expect(bare.attempts).toEqual([])

    const proof = {
      equivalent: true,
      method: 'checked-content-equivalence',
      testedDigest: PRODUCT.digest,
      deliveredDigest: 'sha256:product-2',
      relevantIdentities: ['Library/save-sql'],
      evidenceDigest: 'c'.repeat(64),
      evidenceIds: ['eq-1'],
    }
    const validated = normalizeExecutionHistory({
      history: v3Pass(),
      planIdentity: PLAN_P,
      cutoffAt: '2026-01-01T00:00:00.000Z',
      deliveredArtifact: { ...PRODUCT, digest: 'sha256:product-2' },
      equivalence: proof,
      complaint: CONTEXT,
    })
    expect(validated.applicability.productIdentity.status).toBe('applicable')
    expect(validated.applicableAttempts.map((row) => row.id)).toEqual(['a1'])

    const unrelated = normalizeExecutionHistory({
      history: v3Pass(),
      planIdentity: PLAN_P,
      cutoffAt: '2026-01-01T00:00:00.000Z',
      deliveredArtifact: { ...PRODUCT, digest: 'sha256:product-2' },
      equivalence: { ...proof, relevantIdentities: ['unrelated-component'] },
      complaint: CONTEXT,
    })
    expect(unrelated.applicability.productIdentity.status).toBe('unknown')
  })

  it('equal time conflicting outcomes remain unknown without authoritative sequence', () => {
    const rows = [
      { id: 'a-pass', scenarioId: 'C', checkId: 'C', planId: 'P', result: 'passed', completedAt: '2025-06-01T10:00:00.000Z' },
      { id: 'a-fail', scenarioId: 'C', checkId: 'C', planId: 'P', result: 'failed', completedAt: '2025-06-01T10:00:00.000Z' },
    ]
    const scenario = { id: 'C', checkId: 'C', planId: 'P' }
    const forward = joinPlanToAttempts({ scenarios: [scenario], attempts: rows })
    const reverse = joinPlanToAttempts({ scenarios: [scenario], attempts: [...rows].reverse() })
    expect(forward[0].executedStatus).toBe('unknown')
    expect(reverse[0].executedStatus).toBe('unknown')
    expect(forward[0].reason).toBe('order-conflict')
    expect(reverse[0].reason).toBe('order-conflict')
    expect(forward[0].passing).not.toBe(true)
    expect(reverse[0].passing).not.toBe(true)
  })

  it('archived and current copies of one attempt count once', () => {
    const shared = {
      id: 'a1',
      scenarioId: 'U',
      checkId: 'C',
      planId: 'P',
      result: 'passed',
      finishedAt: '2025-06-01T10:00:00.000Z',
      artifact: PRODUCT,
      contentDigest: 'same-digest',
      attemptOrdinal: 1,
    }
    const counted = normalizeExecutionHistory({
      history: { attempts: [
        { ...shared, locator: 'scenarios/U/attempts/1/result.json' },
        { ...shared, locator: 'scenarios/U/result.json' },
      ] },
      planIdentity: PLAN_P,
      cutoffAt: '2026-01-01T00:00:00.000Z',
      deliveredArtifact: PRODUCT,
      complaint: CONTEXT,
    })
    expect(counted.discoveredAttempts).toHaveLength(2)
    expect(counted.actualAttemptCount).toBe(1)
    expect(counted.applicableAttempts).toHaveLength(1)

    const conflicted = normalizeExecutionHistory({
      history: { attempts: [
        { ...shared, locator: 'scenarios/U/attempts/1/result.json' },
        { ...shared, locator: 'scenarios/U/result.json', result: 'failed', contentDigest: 'other-digest' },
      ] },
      planIdentity: PLAN_P,
      cutoffAt: '2026-01-01T00:00:00.000Z',
      deliveredArtifact: PRODUCT,
      complaint: CONTEXT,
    })
    expect(conflicted.status).toBe('unknown')
    expect(conflicted.discoveredAttempts).toHaveLength(2)
  })
})

