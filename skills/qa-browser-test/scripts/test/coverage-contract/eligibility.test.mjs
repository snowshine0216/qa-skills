// Task 4 (fix A2, part 2) — ONE shared eligibility predicate for serial + parallel
// selection. evaluateUnitEligibility composes the existing pure pieces (scheduler.mjs's
// isUnitEligible, scenarioRunner.mjs's filterByIds) behind a single reason-coded gate;
// selectEligibleUnits mirrors selectUnblockedBatch's ordered take-first-`limit` window
// contract while also recording WHY each evaluated-but-skipped candidate was blocked.
import { describe, it, expect } from 'vitest'
import { evaluateUnitEligibility, selectEligibleUnits } from '../../lib/coverage-contract/eligibility.mjs'
import { computeScratchFingerprint } from '../../lib/coverage-contract/scratchLifecycle.mjs'

function scenario(id, overrides = {}) {
  return { id, ...overrides }
}

function baseArgs(overrides = {}) {
  return {
    scenario: scenario('unit-a'),
    dependencyView: { id: 'unit-a', dependencies: [] },
    statusById: new Map([['unit-a', 'pending']]),
    events: [],
    setupBlocked: false,
    filters: undefined,
    maxSpawnAttempts: 3,
    attemptCount: 0,
    ...overrides,
  }
}

describe('evaluateUnitEligibility — one gate per reason code', () => {
  it('is eligible when every gate passes', () => {
    expect(evaluateUnitEligibility(baseArgs())).toEqual({ eligible: true })
  })

  it('TERMINAL_STATE: a unit whose status is neither pending nor error is not "blocked" — it is done', () => {
    const args = baseArgs({ statusById: new Map([['unit-a', 'pass']]) })
    expect(evaluateUnitEligibility(args)).toEqual({
      eligible: false,
      reason: { code: 'TERMINAL_STATE', detail: { status: 'pass' } },
    })
  })

  it('TERMINAL_STATE: a unit missing from statusById entirely reports status: null', () => {
    const args = baseArgs({ statusById: new Map() })
    expect(evaluateUnitEligibility(args)).toEqual({
      eligible: false,
      reason: { code: 'TERMINAL_STATE', detail: { status: null } },
    })
  })

  it('FILTERED_OUT: a pending unit excluded by the scope filter names the filter', () => {
    const args = baseArgs({ filters: 'unit-b,unit-c' })
    expect(evaluateUnitEligibility(args)).toEqual({
      eligible: false,
      reason: { code: 'FILTERED_OUT', detail: { filter: 'unit-b,unit-c' } },
    })
  })

  it('a filter that DOES include this unit is not FILTERED_OUT', () => {
    const args = baseArgs({ filters: 'unit-a,unit-b' })
    expect(evaluateUnitEligibility(args).eligible).toBe(true)
  })

  it('no filter constraint (filters undefined or empty) never reports FILTERED_OUT', () => {
    expect(evaluateUnitEligibility(baseArgs({ filters: undefined })).eligible).toBe(true)
    expect(evaluateUnitEligibility(baseArgs({ filters: '' })).eligible).toBe(true)
  })

  it('RETRY_EXHAUSTED: attempts already at the cap carries attempts vs cap', () => {
    const args = baseArgs({ attemptCount: 3, maxSpawnAttempts: 3 })
    expect(evaluateUnitEligibility(args)).toEqual({
      eligible: false,
      reason: { code: 'RETRY_EXHAUSTED', detail: { attempts: 3, cap: 3 } },
    })
  })

  it('RETRY_EXHAUSTED: attempts under the cap is still eligible', () => {
    const args = baseArgs({ attemptCount: 2, maxSpawnAttempts: 3 })
    expect(evaluateUnitEligibility(args).eligible).toBe(true)
  })

  it('SETUP_BLOCKED: a setup-check failure names the blocked unit', () => {
    const args = baseArgs({ setupBlocked: true })
    expect(evaluateUnitEligibility(args)).toEqual({
      eligible: false,
      reason: { code: 'SETUP_BLOCKED', detail: { unitId: 'unit-a' } },
    })
  })

  it('DEPENDENCY_UNMET: an unsatisfied requires_pass edge names the edge and the producer\'s status', () => {
    const args = baseArgs({
      dependencyView: {
        id: 'unit-a',
        dependencies: [{ from: 'unit-producer', to: 'unit-a', type: 'requires_pass' }],
      },
      statusById: new Map([['unit-a', 'pending'], ['unit-producer', 'fail']]),
    })
    expect(evaluateUnitEligibility(args)).toEqual({
      eligible: false,
      reason: {
        code: 'DEPENDENCY_UNMET',
        detail: { from: 'unit-producer', to: 'unit-a', type: 'requires_pass', producerStatus: 'fail' },
      },
    })
  })

  it('DEPENDENCY_UNMET: a producer entirely absent from statusById reports producerStatus: null', () => {
    const args = baseArgs({
      dependencyView: {
        id: 'unit-a',
        dependencies: [{ from: 'unit-producer', to: 'unit-a', type: 'requires_pass' }],
      },
      statusById: new Map([['unit-a', 'pending']]),
    })
    expect(evaluateUnitEligibility(args).reason.detail.producerStatus).toBe(null)
  })

  it('DEPENDENCY_UNMET: reports the FIRST unmet edge in list order when several are unmet', () => {
    const args = baseArgs({
      dependencyView: {
        id: 'unit-a',
        dependencies: [
          { from: 'producer-1', to: 'unit-a', type: 'requires_pass' },
          { from: 'producer-2', to: 'unit-a', type: 'requires_pass' },
        ],
      },
      statusById: new Map([['unit-a', 'pending']]),
    })
    expect(evaluateUnitEligibility(args).reason.detail.from).toBe('producer-1')
  })

  it('a satisfied requires_pass dependency is eligible', () => {
    const args = baseArgs({
      dependencyView: {
        id: 'unit-a',
        dependencies: [{ from: 'unit-producer', to: 'unit-a', type: 'requires_pass' }],
      },
      statusById: new Map([['unit-a', 'pending'], ['unit-producer', 'pass']]),
    })
    expect(evaluateUnitEligibility(args)).toEqual({ eligible: true })
  })

  it('a satisfied requires_artifact dependency (matching artifact_ready event) is eligible', () => {
    const fingerprint = computeScratchFingerprint({
      unitId: 'unit-producer', fixtureName: null, envBuildIdentity: null, contractVersion: null,
    })
    const args = baseArgs({
      dependencyView: {
        id: 'unit-a',
        dependencies: [{ from: 'unit-producer', to: 'unit-a', type: 'requires_artifact' }],
      },
      events: [{ kind: 'artifact_ready', unit_id: 'unit-producer', scratch_fingerprint: fingerprint }],
    })
    expect(evaluateUnitEligibility(args)).toEqual({ eligible: true })
  })
})

describe('evaluateUnitEligibility — precedence: TERMINAL_STATE > FILTERED_OUT > RETRY_EXHAUSTED > SETUP_BLOCKED > DEPENDENCY_UNMET', () => {
  const unmetDependencyView = {
    id: 'unit-a',
    dependencies: [{ from: 'unit-producer', to: 'unit-a', type: 'requires_pass' }],
  }

  it('terminal state wins over every other simultaneously-failing gate', () => {
    const args = baseArgs({
      statusById: new Map([['unit-a', 'pass']]),
      filters: 'unit-b',
      attemptCount: 5,
      maxSpawnAttempts: 3,
      setupBlocked: true,
      dependencyView: unmetDependencyView,
    })
    expect(evaluateUnitEligibility(args).reason.code).toBe('TERMINAL_STATE')
  })

  it('filtered-out wins over retry-exhausted, setup-blocked, and dependency-unmet', () => {
    const args = baseArgs({
      filters: 'unit-b',
      attemptCount: 5,
      maxSpawnAttempts: 3,
      setupBlocked: true,
      dependencyView: unmetDependencyView,
    })
    expect(evaluateUnitEligibility(args).reason.code).toBe('FILTERED_OUT')
  })

  it('retry-exhausted wins over setup-blocked and dependency-unmet', () => {
    const args = baseArgs({
      attemptCount: 5,
      maxSpawnAttempts: 3,
      setupBlocked: true,
      dependencyView: unmetDependencyView,
    })
    expect(evaluateUnitEligibility(args).reason.code).toBe('RETRY_EXHAUSTED')
  })

  it('setup-blocked wins over dependency-unmet', () => {
    const args = baseArgs({
      setupBlocked: true,
      dependencyView: unmetDependencyView,
    })
    expect(evaluateUnitEligibility(args).reason.code).toBe('SETUP_BLOCKED')
  })
})

describe('selectEligibleUnits — ordered take-first-`limit`-eligible window (mirrors selectUnblockedBatch)', () => {
  function candidate(id, eligible) {
    return { id, eligible }
  }
  function evaluateStub() {
    return (c) => (c.eligible
      ? { eligible: true }
      : { eligible: false, reason: { code: 'TERMINAL_STATE', detail: { status: 'pass' } } })
  }

  it('preserves candidate order and stops once `limit` eligible units are collected', () => {
    const candidates = [candidate('a', false), candidate('b', true), candidate('c', true), candidate('d', true)]
    const { selected, blocked } = selectEligibleUnits({ candidates, evaluate: evaluateStub(), limit: 2 })
    expect(selected.map((s) => s.id)).toEqual(['b', 'c'])
    // 'd' was never reached — the window closed after 2 eligible were found.
    expect(blocked.has('d')).toBe(false)
    expect(blocked.get('a')).toEqual({ code: 'TERMINAL_STATE', detail: { status: 'pass' } })
  })

  it('limit: 1 returns at most one selection — the serial contract', () => {
    const candidates = [candidate('a', false), candidate('b', true), candidate('c', true)]
    const { selected } = selectEligibleUnits({ candidates, evaluate: evaluateStub(), limit: 1 })
    expect(selected.map((s) => s.id)).toEqual(['b'])
  })

  it('limit < 1 selects nothing and evaluates nothing', () => {
    let calls = 0
    const evaluate = () => { calls += 1; return { eligible: true } }
    const { selected, blocked } = selectEligibleUnits({ candidates: [candidate('a', true)], evaluate, limit: 0 })
    expect(selected).toEqual([])
    expect(blocked.size).toBe(0)
    expect(calls).toBe(0)
  })

  it('blocked map covers every evaluated-but-ineligible candidate, keyed by id', () => {
    const candidates = [candidate('a', false), candidate('b', false), candidate('c', true)]
    const { selected, blocked } = selectEligibleUnits({ candidates, evaluate: evaluateStub(), limit: 1 })
    expect(selected.map((s) => s.id)).toEqual(['c'])
    expect([...blocked.keys()]).toEqual(['a', 'b'])
  })

  it('all-ineligible candidates yield an empty selection and a fully-populated blocked map', () => {
    const candidates = [candidate('a', false), candidate('b', false)]
    const { selected, blocked } = selectEligibleUnits({ candidates, evaluate: evaluateStub(), limit: 5 })
    expect(selected).toEqual([])
    expect(blocked.size).toBe(2)
  })

  it('throws on a non-array candidates list', () => {
    expect(() => selectEligibleUnits({ candidates: null, evaluate: () => ({ eligible: true }), limit: 1 }))
      .toThrow(/candidates must be an array/)
  })

  it('throws when evaluate is not a function', () => {
    expect(() => selectEligibleUnits({ candidates: [], evaluate: null, limit: 1 }))
      .toThrow(/evaluate must be a function/)
  })
})
