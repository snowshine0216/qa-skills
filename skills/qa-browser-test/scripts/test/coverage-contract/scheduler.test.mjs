// Task 7 — Scheduler: typed-dependency eligibility, parity batching, failure-triggered
// expansion (ADR 0024 decisions 6-7 / plan D6). Every export under test is pure.
import { describe, it, expect } from 'vitest'
import {
  isUnitEligible,
  batchSecondaryCanaries,
  activateAfterFailure,
  isCheckTerminal,
  isConsumeCompatible,
} from '../../lib/coverage-contract/scheduler.mjs'
import { computeScratchFingerprint } from '../../lib/coverage-contract/scratchLifecycle.mjs'
import { RECOVERY_REMOVE_ALL_FILTERS } from '../../lib/coverage-contract/initialStateCheck.mjs'
import { buildDependencyView } from '../../lib/coverage-contract/unitScheduling.mjs'

const ENV_BUILD = { env: 'test-env', build: '11.6.0700' }
const FIXTURE = 'QA-MetricType-Report'
const CONTRACT_VERSION = 2

function requiresArtifactDep(overrides = {}) {
  return {
    from: 'scenario-04--Library-Report--authoring',
    to: 'scenario-04--Library-Report--consumption',
    type: 'requires_artifact',
    fixtureName: FIXTURE,
    envBuildIdentity: ENV_BUILD,
    contractVersion: CONTRACT_VERSION,
    ...overrides,
  }
}

function artifactReadyEvent(overrides = {}) {
  return {
    kind: 'artifact_ready',
    stage: 'execution',
    unit_id: 'scenario-04--Library-Report--authoring',
    scratch_fingerprint: computeScratchFingerprint({
      unitId: 'scenario-04--Library-Report--authoring',
      fixtureName: FIXTURE,
      envBuildIdentity: ENV_BUILD,
      contractVersion: CONTRACT_VERSION,
    }),
    ...overrides,
  }
}

// ── Step 1: isUnitEligible — typed-dependency eligibility ───────────────────

describe('isUnitEligible — requires_artifact', () => {
  it('is INELIGIBLE with no artifact_ready event at all', () => {
    const unit = { id: 'scenario-04--Library-Report--consumption', dependencies: [requiresArtifactDep()] }
    expect(isUnitEligible(unit, new Map(), [])).toBe(false)
  })

  it('becomes eligible once a matching artifact_ready event exists — even though the ' +
     'producer\'s LATER value check failed (the producer\'s own status is fail, not pass)', () => {
    const unit = { id: 'scenario-04--Library-Report--consumption', dependencies: [requiresArtifactDep()] }
    const journalStatuses = new Map([['scenario-04--Library-Report--authoring', 'fail']])
    const events = [artifactReadyEvent()]
    expect(isUnitEligible(unit, journalStatuses, events)).toBe(true)
  })

  it('stays blocked when the event exists but the fingerprint does NOT match (stale/mismatched)', () => {
    const unit = { id: 'scenario-04--Library-Report--consumption', dependencies: [requiresArtifactDep()] }
    const events = [artifactReadyEvent({ scratch_fingerprint: 'stale-fingerprint' })]
    expect(isUnitEligible(unit, new Map(), events)).toBe(false)
  })

  it('stays blocked when the event is for a DIFFERENT producer unit', () => {
    const unit = { id: 'scenario-04--Library-Report--consumption', dependencies: [requiresArtifactDep()] }
    const events = [artifactReadyEvent({ unit_id: 'some-other-unit' })]
    expect(isUnitEligible(unit, new Map(), events)).toBe(false)
  })

  it('a fixture change invalidates a previously-matching fingerprint (fingerprint-gated, not fuzzy)', () => {
    const unit = { id: 'scenario-04--Library-Report--consumption', dependencies: [requiresArtifactDep({ fixtureName: 'Different-Fixture' })] }
    const events = [artifactReadyEvent()] // fingerprint computed against the ORIGINAL fixture
    expect(isUnitEligible(unit, new Map(), events)).toBe(false)
  })
})

describe('isUnitEligible — requires_pass', () => {
  it('stays BLOCKED until the producer reaches a FULL pass, even with an artifact_ready event present', () => {
    const dep = requiresArtifactDep({ type: 'requires_pass' })
    const unit = { id: 'scenario-04--Library-Report--consumption', dependencies: [dep] }
    const journalStatuses = new Map([['scenario-04--Library-Report--authoring', 'fail']])
    const events = [artifactReadyEvent()]
    expect(isUnitEligible(unit, journalStatuses, events)).toBe(false)
  })

  it('is eligible once the producer\'s status is a full pass', () => {
    const dep = requiresArtifactDep({ type: 'requires_pass' })
    const unit = { id: 'scenario-04--Library-Report--consumption', dependencies: [dep] }
    const journalStatuses = new Map([['scenario-04--Library-Report--authoring', 'pass']])
    expect(isUnitEligible(unit, journalStatuses, [])).toBe(true)
  })

  it('also accepts a plain object for journalStatuses (not only a Map)', () => {
    const dep = requiresArtifactDep({ type: 'requires_pass' })
    const unit = { id: 'scenario-04--Library-Report--consumption', dependencies: [dep] }
    expect(isUnitEligible(unit, { 'scenario-04--Library-Report--authoring': 'pass' }, [])).toBe(true)
  })
})

describe('isUnitEligible — consume identity for retained live state', () => {
  const liveDep = () => requiresArtifactDep({
    requirement: 'retained_live_instance',
    accountUsername: 'ai-admin-2',
  })

  it('is ineligible when the matching artifact belongs to a different account', () => {
    const unit = { id: 'scenario-11--Library-Report--consumption', dependencies: [liveDep()] }
    const events = [artifactReadyEvent({
      producer_identity: {
        fixtureOid: FIXTURE,
        accountUsername: 'ai-admin-5',
        requirement: 'retained_live_instance',
      },
      instance_state: { viewFilterChips: ['Electronics'], instanceId: 'inst-w5' },
    })]
    expect(isUnitEligible(unit, new Map(), events)).toBe(false)
  })

  it('is eligible when the same account still holds the matching live instance', () => {
    const unit = {
      id: 'scenario-11--Library-Report--consumption',
      dependencies: [requiresArtifactDep({
        requirement: 'retained_live_instance',
        accountUsername: 'ai-admin-5',
      })],
    }
    const events = [artifactReadyEvent({
      producer_identity: {
        fixtureOid: FIXTURE,
        accountUsername: 'ai-admin-5',
        requirement: 'retained_live_instance',
      },
      instance_state: { viewFilterChips: ['Electronics'], instanceId: 'inst-w5' },
    })]
    expect(isUnitEligible(unit, new Map(), events)).toBe(true)
  })

  it('rejects a wrong-account ready event when requirement comes from the consumer unit, not a hand-built dep', () => {
    const manifest = {
      coverage_contract_version: CONTRACT_VERSION,
      env_build_identity: ENV_BUILD,
      execution_units: [
        { id: 'scenario-04--Library-Report--authoring', mode: 'authoring' },
        {
          id: 'scenario-04--Library-Report--consumption',
          mode: 'consumption',
          instance_requirement: 'retained_live_instance',
          producer_account_username: 'ai-admin-2',
        },
      ],
      checks: [{ unit_id: 'scenario-04--Library-Report--authoring', fixture_name: FIXTURE }],
      dependencies: [{
        from: 'scenario-04--Library-Report--authoring',
        to: 'scenario-04--Library-Report--consumption',
        type: 'requires_artifact',
      }],
    }
    const view = buildDependencyView(manifest, 'scenario-04--Library-Report--consumption')
    expect(view.dependencies[0].requirement).toBe('retained_live_instance')
    expect('requirement' in manifest.dependencies[0]).toBe(false)
    expect(isUnitEligible(view, new Map(), [artifactReadyEvent({
      producer_identity: {
        fixtureOid: FIXTURE,
        accountUsername: 'ai-admin-5',
        requirement: 'retained_live_instance',
      },
    })])).toBe(false)
  })
})

describe('isConsumeCompatible — scheduler surface', () => {
  it('rejects wrong-account consumption of retained_live_instance', () => {
    const result = isConsumeCompatible({
      producer: { accountUsername: 'ai-admin-5', requirement: 'retained_live_instance' },
      consumer: { accountUsername: 'ai-admin-2', requirement: 'retained_live_instance' },
    })
    expect(result.compatible).toBe(false)
    expect(result.reason).toBe('wrong_account')
  })

  it('rejects a same-account stale Electronics filter against fresh_instance', () => {
    const result = isConsumeCompatible({
      producer: { accountUsername: 'ai-admin-2', requirement: 'fresh_instance' },
      consumer: { accountUsername: 'ai-admin-2', requirement: 'fresh_instance', oracle: 'clean_filter' },
      observed: { viewFilterChips: ['Electronics'] },
    })
    expect(result.compatible).toBe(false)
    expect(result.recovery).toBeNull()
  })

  it('recovers leftover chips with remove-all-filters only for an unfiltered saved-object oracle', () => {
    const result = isConsumeCompatible({
      producer: { accountUsername: 'ai-admin-2', requirement: 'fresh_instance' },
      consumer: {
        accountUsername: 'ai-admin-2',
        requirement: 'fresh_instance',
        oracle: 'unfiltered_saved_object',
      },
      observed: { viewFilterChips: ['Electronics'] },
    })
    expect(result.compatible).toBe(true)
    expect(result.recovery).toBe(RECOVERY_REMOVE_ALL_FILTERS)
  })
})

describe('isUnitEligible — misc', () => {
  it('a unit with no dependencies is always eligible', () => {
    expect(isUnitEligible({ id: 'standalone', dependencies: [] }, new Map(), [])).toBe(true)
    expect(isUnitEligible({ id: 'standalone' }, new Map(), [])).toBe(true)
  })

  it('requires EVERY dependency edge satisfied (AND, not OR)', () => {
    const unit = {
      id: 'consumer',
      dependencies: [
        requiresArtifactDep({ from: 'producer-a' }),
        requiresArtifactDep({ from: 'producer-b' }),
      ],
    }
    const events = [artifactReadyEvent({
      unit_id: 'producer-a',
      scratch_fingerprint: computeScratchFingerprint({ unitId: 'producer-a', fixtureName: FIXTURE, envBuildIdentity: ENV_BUILD, contractVersion: CONTRACT_VERSION }),
    })]
    // Only producer-a is ready; producer-b's artifact never arrived.
    expect(isUnitEligible(unit, new Map(), events)).toBe(false)
  })
})

// ── Step 2: batchSecondaryCanaries — parity batching without identity merge ─

function canary(overrides = {}) {
  return { unitId: 'u1', checkId: 'c1', surface: 'Library-Report', mode: 'consumption', fixture: 'F1', ...overrides }
}

describe('batchSecondaryCanaries', () => {
  it('batches canaries across three fixture groups into <= laneCount lane requests', () => {
    const groups = [
      canary({ unitId: 'u1', checkId: 'c1', fixture: 'F1' }),
      canary({ unitId: 'u2', checkId: 'c2', fixture: 'F2' }),
      canary({ unitId: 'u3', checkId: 'c3', fixture: 'F3' }),
    ]
    const waves = batchSecondaryCanaries(groups, 5)
    expect(waves.length).toBeLessThanOrEqual(5)
    expect(waves.length).toBe(3)
  })

  it('never merges distinct execution_unit_id/checkId identities — each canary stays its own entry', () => {
    const groups = [
      canary({ unitId: 'u1', checkId: 'c1', fixture: 'F1' }),
      canary({ unitId: 'u2', checkId: 'c2', fixture: 'F2' }),
      canary({ unitId: 'u3', checkId: 'c3', fixture: 'F3' }),
    ]
    const waves = batchSecondaryCanaries(groups, 5)
    const allCanaries = waves.flatMap((w) => w.canaries)
    expect(allCanaries).toHaveLength(3)
    expect(new Set(allCanaries.map((c) => c.unitId)).size).toBe(3)
    expect(new Set(allCanaries.map((c) => c.checkId)).size).toBe(3)
  })

  it('caps wave requests at laneCount even with more groups than lanes — extra canaries share a wave, still distinct', () => {
    const groups = Array.from({ length: 7 }, (_, i) => canary({ unitId: `u${i}`, checkId: `c${i}`, fixture: `F${i}` }))
    const waves = batchSecondaryCanaries(groups, 5)
    expect(waves.length).toBeLessThanOrEqual(5)
    const allCanaries = waves.flatMap((w) => w.canaries)
    expect(allCanaries).toHaveLength(7)
    expect(new Set(allCanaries.map((c) => c.unitId)).size).toBe(7)
  })

  it('groups canaries sharing (surface, mode, fixture) onto the same wave', () => {
    const groups = [
      canary({ unitId: 'u1', checkId: 'c1', surface: 'Library-Report', mode: 'consumption', fixture: 'F1' }),
      canary({ unitId: 'u2', checkId: 'c2', surface: 'Library-Report', mode: 'consumption', fixture: 'F1' }),
      canary({ unitId: 'u3', checkId: 'c3', surface: 'Workstation-Report', mode: 'consumption', fixture: 'F2' }),
    ]
    const waves = batchSecondaryCanaries(groups, 5)
    const waveOf = (unitId) => waves.find((w) => w.canaries.some((c) => c.unitId === unitId))
    expect(waveOf('u1')).toBe(waveOf('u2'))
    expect(waveOf('u1')).not.toBe(waveOf('u3'))
  })

  it('returns an empty array for no groups', () => {
    expect(batchSecondaryCanaries([], 5)).toEqual([])
  })

  it('never exceeds a laneCount of 1', () => {
    const groups = [canary({ unitId: 'u1' }), canary({ unitId: 'u2', fixture: 'F2' })]
    const waves = batchSecondaryCanaries(groups, 1)
    expect(waves.length).toBe(1)
  })
})

// ── Step 3: activateAfterFailure — failure-triggered expansion ──────────────

function manifestForExpansion() {
  return {
    checks: [
      { check_id: 'master-date', source_scenario_id: 'scenario-01', unit_id: 'scenario-01--Library-Report--authoring', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-Fixture', coverage_depth: 'master', status_kind: 'required' },
      { check_id: 'secondary-canary', source_scenario_id: 'scenario-01', unit_id: 'scenario-01--Workstation-Report--consumption', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-Fixture', coverage_depth: 'secondary', status_kind: 'canary' },
      { check_id: 'secondary-conditional-1', source_scenario_id: 'scenario-01', unit_id: 'scenario-01--Workstation-Report--consumption', dimension: 'metric-data-type', value: 'String', fixture_name: 'QA-Fixture', coverage_depth: 'secondary', status_kind: 'conditional' },
      { check_id: 'secondary-conditional-2', source_scenario_id: 'scenario-01', unit_id: 'scenario-01--Workstation-Report--consumption', dimension: 'metric-data-type', value: 'Char', fixture_name: 'QA-Fixture', coverage_depth: 'secondary', status_kind: 'conditional' },
      // The matching secondary diagnostic for the master's (dimension, value) — same
      // (dimension, value) as master-date, distinct group/unit (iOS surface).
      { check_id: 'secondary-diagnostic-date', source_scenario_id: 'scenario-01', unit_id: 'scenario-01--iOS-Dashboard--consumption', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-Fixture-iOS', coverage_depth: 'secondary', status_kind: 'conditional' },
    ],
    fixture_groups: [
      {
        surface: 'Workstation-Report', mode: 'consumption', fixture: 'QA-Fixture',
        canaryCheckId: 'secondary-canary',
        requiredCheckIds: ['secondary-canary'],
        conditionalCheckIds: ['secondary-conditional-1', 'secondary-conditional-2'],
      },
      {
        surface: 'iOS-Dashboard', mode: 'consumption', fixture: 'QA-Fixture-iOS',
        canaryCheckId: 'other-canary',
        requiredCheckIds: ['other-canary'],
        conditionalCheckIds: ['secondary-diagnostic-date'],
      },
    ],
  }
}

describe('activateAfterFailure', () => {
  it('a failed secondary canary activates its WHOLE fixture group\'s conditional checks', () => {
    const manifest = manifestForExpansion()
    const activated = activateAfterFailure(manifest, { check_id: 'secondary-canary', status: 'fail' })
    expect(activated.sort()).toEqual(['secondary-conditional-1', 'secondary-conditional-2'])
  })

  it('a FLAKY (confirmed) secondary canary also triggers full-group activation', () => {
    const manifest = manifestForExpansion()
    const activated = activateAfterFailure(manifest, { check_id: 'secondary-canary', status: 'flaky' })
    expect(activated.sort()).toEqual(['secondary-conditional-1', 'secondary-conditional-2'])
  })

  it('a failed MASTER value activates the matching secondary diagnostic (same dimension/value, artifact-ready fixture)', () => {
    const manifest = manifestForExpansion()
    const activated = activateAfterFailure(manifest, { check_id: 'master-date', status: 'fail' })
    expect(activated).toEqual(['secondary-diagnostic-date'])
  })

  it('that diagnostic\'s OWN later failure expands its full group (not just re-returning itself)', () => {
    const manifest = manifestForExpansion()
    const activated = activateAfterFailure(manifest, { check_id: 'secondary-diagnostic-date', status: 'fail' })
    expect(activated).toEqual(['secondary-diagnostic-date'])
  })

  it('a PASSING check triggers no activation at all', () => {
    const manifest = manifestForExpansion()
    expect(activateAfterFailure(manifest, { check_id: 'secondary-canary', status: 'pass' })).toEqual([])
    expect(activateAfterFailure(manifest, { check_id: 'master-date', status: 'pass' })).toEqual([])
  })

  it('an unknown check_id activates nothing', () => {
    const manifest = manifestForExpansion()
    expect(activateAfterFailure(manifest, { check_id: 'does-not-exist', status: 'fail' })).toEqual([])
  })
})

// ── Task 8 (fix A3 part 3): acceptance checks never trigger expansion ───────

// Same manifest shape as manifestForExpansion(), plus two ACCEPTANCE checks (one
// on a master-depth unit, one on a secondary-depth unit) that structurally alias
// onto real fixture-group/dimension-value slots — proving the exclusion is an
// EXPLICIT check_kind guard, not an accident of acceptance checks never colliding
// with a fixture group or a conditional dimension/value pair.
function manifestForExpansionWithAcceptance() {
  const base = manifestForExpansion()
  return {
    ...base,
    checks: [
      ...base.checks,
      {
        check_id: 'acceptance-master', check_kind: 'acceptance', source_scenario_id: 'scenario-01',
        unit_id: 'scenario-01--Library-Report--authoring', action: 'Click Run', expected: 'It renders',
        fixture_name: 'QA-Fixture', coverage_depth: 'master', status_kind: 'required',
      },
      {
        check_id: 'acceptance-secondary', check_kind: 'acceptance', source_scenario_id: 'scenario-01',
        unit_id: 'scenario-01--Workstation-Report--consumption', action: 'Click Run', expected: 'It renders',
        fixture_name: 'QA-Fixture', coverage_depth: 'secondary', status_kind: 'required',
      },
    ],
  }
}

describe('activateAfterFailure — acceptance checks never expand (Task 8)', () => {
  it('a failing MASTER-depth acceptance check triggers ZERO checks_activated', () => {
    const manifest = manifestForExpansionWithAcceptance()
    expect(activateAfterFailure(manifest, { check_id: 'acceptance-master', status: 'fail' })).toEqual([])
  })

  it('a failing SECONDARY-depth acceptance check triggers ZERO checks_activated', () => {
    const manifest = manifestForExpansionWithAcceptance()
    expect(activateAfterFailure(manifest, { check_id: 'acceptance-secondary', status: 'fail' })).toEqual([])
  })

  it('a FLAKY acceptance check also triggers ZERO checks_activated', () => {
    const manifest = manifestForExpansionWithAcceptance()
    expect(activateAfterFailure(manifest, { check_id: 'acceptance-secondary', status: 'flaky' })).toEqual([])
  })

  it('a sibling ITERATION check on the same manifest still expands normally — the guard is scoped to check_kind, not to the whole manifest', () => {
    const manifest = manifestForExpansionWithAcceptance()
    const activated = activateAfterFailure(manifest, { check_id: 'master-date', status: 'fail' })
    expect(activated).toEqual(['secondary-diagnostic-date'])
  })

  it('a legacy (schema-1) check with no check_kind field at all is treated as iteration — expansion behavior unchanged', () => {
    const manifest = manifestForExpansion() // no check_kind field anywhere, pre-Task-8 shape
    const activated = activateAfterFailure(manifest, { check_id: 'secondary-canary', status: 'fail' })
    expect(activated.sort()).toEqual(['secondary-conditional-1', 'secondary-conditional-2'])
  })

  // The exclusion must be an EXPLICIT check_kind guard, not an accident of acceptance
  // checks always being status_kind:'required' (buildAcceptanceChecks) and never listed
  // in a fixture_groups entry — a hypothetically malformed acceptance check that DOES
  // carry status_kind:'conditional' and IS listed in a fixture group's
  // conditionalCheckIds must still never be produced as an activation target.
  it('an acceptance check is excluded from activateMasterFailure\'s candidate matches even if it coincidentally matches dimension/value/status_kind', () => {
    const base = manifestForExpansion()
    const manifest = {
      ...base,
      checks: [
        ...base.checks,
        {
          check_id: 'acceptance-lookalike', check_kind: 'acceptance', source_scenario_id: 'scenario-01',
          unit_id: 'scenario-01--iOS-Dashboard--consumption', dimension: 'metric-data-type', value: 'Date',
          fixture_name: 'QA-Fixture-iOS', coverage_depth: 'secondary', status_kind: 'conditional',
        },
      ],
    }
    const activated = activateAfterFailure(manifest, { check_id: 'master-date', status: 'fail' })
    expect(activated).not.toContain('acceptance-lookalike')
    expect(activated).toEqual(['secondary-diagnostic-date'])
  })

  it('an acceptance check is excluded from activateSecondaryFailure\'s group expansion even if its check_id IS listed in the group\'s conditionalCheckIds', () => {
    const base = manifestForExpansion()
    const manifest = {
      ...base,
      checks: [
        ...base.checks,
        {
          check_id: 'acceptance-in-group', check_kind: 'acceptance', source_scenario_id: 'scenario-01',
          unit_id: 'scenario-01--Workstation-Report--consumption', action: 'Click Run', expected: 'It renders',
          fixture_name: 'QA-Fixture', coverage_depth: 'secondary', status_kind: 'conditional',
        },
      ],
      fixture_groups: [
        { ...base.fixture_groups[0], conditionalCheckIds: [...base.fixture_groups[0].conditionalCheckIds, 'acceptance-in-group'] },
        base.fixture_groups[1],
      ],
    }
    const activated = activateAfterFailure(manifest, { check_id: 'secondary-canary', status: 'fail' })
    expect(activated).not.toContain('acceptance-in-group')
    expect(activated.sort()).toEqual(['secondary-conditional-1', 'secondary-conditional-2'])
  })
})

// ── Bonus: isCheckTerminal — explicit MAX_SPAWN_ATTEMPTS wiring (Task 6 watch-item) ──

describe('isCheckTerminal — retry classification with an EXPLICIT dispatch cap', () => {
  it('an assertion-classified failure is terminal after its 1 clean-baseline confirmation (2 total events)', () => {
    const checkEvents = [
      { status: 'fail', evidence: { screenshots: [] } },
      { status: 'fail', evidence: { screenshots: [] } },
    ]
    expect(isCheckTerminal({ checkEvents, maxSpawnAttempts: 3 })).toBe(true)
  })

  it('an assertion-classified failure is NOT yet terminal after only 1 event (confirmation still owed)', () => {
    const checkEvents = [{ status: 'fail', evidence: { screenshots: [] } }]
    expect(isCheckTerminal({ checkEvents, maxSpawnAttempts: 3 })).toBe(false)
  })

  it('a transient-classified failure is NOT terminal until it exhausts its own cap OR the explicit dispatch cap — whichever is tighter', () => {
    const checkEvents = [
      { status: 'fail', evidence: { code: 'TRANSIENT_ERROR' } },
      { status: 'fail', evidence: { code: 'TRANSIENT_ERROR' } },
    ]
    // classification cap for transient is 1+2=3, but the EXPLICIT dispatch cap of 3 is
    // reached too at attempt 3 — this is the case that would silently pass forever if the
    // caller forgot to pass maxSpawnAttempts (defaulting to Infinity).
    expect(isCheckTerminal({ checkEvents, maxSpawnAttempts: 3 })).toBe(false)
    const exhausted = [...checkEvents, { status: 'fail', evidence: { code: 'TRANSIENT_ERROR' } }]
    expect(isCheckTerminal({ checkEvents: exhausted, maxSpawnAttempts: 3 })).toBe(true)
  })

  it('a passing latest event is never terminal-for-expansion purposes', () => {
    const checkEvents = [{ status: 'fail', evidence: {} }, { status: 'pass', evidence: { screenshots: ['a.png'] } }]
    expect(isCheckTerminal({ checkEvents, maxSpawnAttempts: 3 })).toBe(false)
  })

  it('no events at all is never terminal', () => {
    expect(isCheckTerminal({ checkEvents: [], maxSpawnAttempts: 3 })).toBe(false)
  })
})
