// Task 4 (fix A2, part 2) — ONE shared eligibility predicate for serial + parallel
// selection. evaluateUnitEligibility composes the existing pure pieces (scheduler.mjs's
// isUnitEligible, scenarioRunner.mjs's filterByIds) behind a single reason-coded gate;
// selectEligibleUnits mirrors selectUnblockedBatch's ordered take-first-`limit` window
// contract while also recording WHY each evaluated-but-skipped candidate was blocked.
import { describe, it, expect } from 'vitest'
import { evaluateUnitEligibility, selectEligibleUnits, findBlockingSetupCheck } from '../../lib/coverage-contract/eligibility.mjs'
import { computeScratchFingerprint } from '../../lib/coverage-contract/scratchLifecycle.mjs'
import { buildObjectEntryLookup } from '../../lib/coverage-contract/objectRequirements.mjs'
import { adaptLegacyEntry } from '../../lib/object-provisioning/legacyObjectAdapter.mjs'

// A realistic `setupBlocked` value as computeSetupBlockedUnits (coverage-contract/eligibilityInputs.mjs) now derives
// it from a unit's check journal — the failing/blocked setup entry itself, not just a
// boolean (review finding #1 on Task 4: SETUP_BLOCKED must name the failing check).
const SETUP_BLOCKED_STUB = { check_id: 'unit-a::setup', status: 'fail' }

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

  it('SETUP_BLOCKED: a setup-check failure names the blocked unit AND the failing check id/status (review finding #1)', () => {
    const args = baseArgs({ setupBlocked: SETUP_BLOCKED_STUB })
    expect(evaluateUnitEligibility(args)).toEqual({
      eligible: false,
      reason: {
        code: 'SETUP_BLOCKED',
        detail: { unitId: 'unit-a', check_id: 'unit-a::setup', status: 'fail' },
      },
    })
  })

  it('SETUP_BLOCKED: a setup-check journaled "blocked" (not "fail") reports that status too', () => {
    const args = baseArgs({ setupBlocked: { check_id: 'unit-a::setup', status: 'blocked' } })
    expect(evaluateUnitEligibility(args).reason.detail).toEqual({
      unitId: 'unit-a', check_id: 'unit-a::setup', status: 'blocked',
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

// Task 5 (checklist 2, fix A4) — component-scoped object requirements. evaluateUnitEligibility
// gains an OBJECT_COMPONENT_NOT_READY gate: `requiresObjectComponents` + `objectEntries` are
// caller-resolved (objectRequirements.mjs's resolveRequirements/buildObjectEntryLookup — see
// objectRequirements.test.mjs for direct coverage of that sourcing/lookup logic); this describe
// block covers the WIRING into evaluateUnitEligibility itself and its precedence slot.
function readyComponent(componentId, verifiedField) {
  return {
    component_id: componentId, verified_field: verifiedField, observed_value: 1,
    verified_at: '2026-07-01T00:00:00Z', status: 'ready', evidence_ref: `objects/obj-A/${componentId}.png`,
  }
}

function failedComponent(componentId, verifiedField) {
  return {
    component_id: componentId, verified_field: verifiedField,
    verified_at: '2026-07-01T00:00:00Z', status: 'failed', evidence_ref: `objects/obj-A/${componentId}.png`,
  }
}

// A PARTIAL object: 'toolbar' verified ready, 'grid' verified failed — binding requirement 3's
// contract sentence ("a PARTIAL object with the NAMED component ready UNBLOCKS consumers of
// that component ... while failed siblings keep other consumers blocked").
function partialObjectLookup() {
  return buildObjectEntryLookup({
    strategy_objects: [{
      name: 'obj-A',
      status: 'partial',
      components: [readyComponent('toolbar', 'toolbar_rendered'), failedComponent('grid', 'row_count')],
    }],
    standalone_files: [],
  })
}

describe('evaluateUnitEligibility — OBJECT_COMPONENT_NOT_READY gate (Task 5, fix A4)', () => {
  it('a PARTIAL object whose consumer names the READY component is eligible (the contract sentence)', () => {
    const args = baseArgs({
      requiresObjectComponents: [{ object: 'obj-A', component_id: 'toolbar' }],
      objectEntries: partialObjectLookup(),
    })
    expect(evaluateUnitEligibility(args)).toEqual({ eligible: true })
  })

  it('a PARTIAL object whose consumer names the FAILED sibling component is blocked with the exact detail', () => {
    const args = baseArgs({
      requiresObjectComponents: [{ object: 'obj-A', component_id: 'grid' }],
      objectEntries: partialObjectLookup(),
    })
    expect(evaluateUnitEligibility(args)).toEqual({
      eligible: false,
      reason: {
        code: 'OBJECT_COMPONENT_NOT_READY',
        detail: { object: 'obj-A', component_id: 'grid', component_status: 'failed', object_status: 'partial' },
      },
    })
  })

  it('an object-LEVEL requirement (no component_id) against a partial object is blocked', () => {
    const args = baseArgs({
      requiresObjectComponents: [{ object: 'obj-A' }],
      objectEntries: partialObjectLookup(),
    })
    expect(evaluateUnitEligibility(args)).toEqual({
      eligible: false,
      reason: {
        code: 'OBJECT_COMPONENT_NOT_READY',
        detail: { object: 'obj-A', component_status: null, object_status: 'partial' },
      },
    })
  })

  it('a capability requirement matching the READY component\'s verified_field is eligible', () => {
    const args = baseArgs({
      requiresObjectComponents: [{ object: 'obj-A', capability: 'toolbar_rendered' }],
      objectEntries: partialObjectLookup(),
    })
    expect(evaluateUnitEligibility(args)).toEqual({ eligible: true })
  })

  it('a capability requirement whose only matching component is FAILED (not ready) is blocked', () => {
    const args = baseArgs({
      requiresObjectComponents: [{ object: 'obj-A', capability: 'row_count' }],
      objectEntries: partialObjectLookup(),
    })
    expect(evaluateUnitEligibility(args)).toEqual({
      eligible: false,
      reason: {
        code: 'OBJECT_COMPONENT_NOT_READY',
        detail: { object: 'obj-A', capability: 'row_count', component_status: null, object_status: 'partial' },
      },
    })
  })

  it('a legacy entry adapted via adaptLegacyEntry never satisfies the gate, regardless of its cached status', () => {
    const legacyView = adaptLegacyEntry({ name: 'obj-B', status: 'created', created: true })
    const args = baseArgs({
      requiresObjectComponents: [{ object: 'obj-B', component_id: 'obj-B' }],
      objectEntries: new Map([['obj-B', legacyView]]),
    })
    expect(evaluateUnitEligibility(args).eligible).toBe(false)
    expect(evaluateUnitEligibility(args).reason.code).toBe('OBJECT_COMPONENT_NOT_READY')
  })

  it('no declaration at all (requiresObjectComponents/objectEntries both absent) never gates — the regression pin', () => {
    expect(evaluateUnitEligibility(baseArgs()).eligible).toBe(true)
    const args = baseArgs({ requiresObjectComponents: undefined, objectEntries: undefined })
    expect(evaluateUnitEligibility(args)).toEqual({ eligible: true })
  })

  it('an empty requiresObjectComponents array never gates even when objectEntries is populated', () => {
    const args = baseArgs({ requiresObjectComponents: [], objectEntries: partialObjectLookup() })
    expect(evaluateUnitEligibility(args)).toEqual({ eligible: true })
  })
})

// Checklist 2 / Task 6 (fix A4) — the REAL commit-time WRAPPED shape (atomicUnitCommit.mjs)
// end-to-end through evaluateUnitEligibility, not just the sourcing/lookup logic covered in
// objectRequirements.test.mjs. Before the componentReady unwrap fix, the C2.5 gate could
// NEVER be satisfied by a real committed entry — this pins the fix at the wiring level too.
function wrappedComponent(componentId, verifiedField, status, overrides = {}) {
  return {
    component_id: componentId,
    status,
    verification: {
      component_id: componentId,
      verified_field: verifiedField,
      observed_value: 1,
      verified_at: '2026-07-01T00:00:00Z',
      status,
      evidence_ref: `objects/obj-A/${componentId}.png`,
      ...overrides,
    },
  }
}

function partialObjectLookupWrapped() {
  return buildObjectEntryLookup({
    strategy_objects: [{
      name: 'obj-A',
      status: 'partial',
      components: [
        wrappedComponent('toolbar', 'toolbar_rendered', 'ready'),
        wrappedComponent('grid', 'row_count', 'failed', { observed_value: undefined }),
      ],
    }],
    standalone_files: [],
  })
}

describe('evaluateUnitEligibility — OBJECT_COMPONENT_NOT_READY gate against the REAL wrapped commit shape (checklist 2, Task 6)', () => {
  it('a PARTIAL object (wrapped) whose consumer names the READY component is eligible', () => {
    const args = baseArgs({
      requiresObjectComponents: [{ object: 'obj-A', component_id: 'toolbar' }],
      objectEntries: partialObjectLookupWrapped(),
    })
    expect(evaluateUnitEligibility(args)).toEqual({ eligible: true })
  })

  it('a PARTIAL object (wrapped) whose consumer names the FAILED sibling component is blocked with the exact detail', () => {
    const args = baseArgs({
      requiresObjectComponents: [{ object: 'obj-A', component_id: 'grid' }],
      objectEntries: partialObjectLookupWrapped(),
    })
    expect(evaluateUnitEligibility(args)).toEqual({
      eligible: false,
      reason: {
        code: 'OBJECT_COMPONENT_NOT_READY',
        detail: { object: 'obj-A', component_id: 'grid', component_status: 'failed', object_status: 'partial' },
      },
    })
  })
})

describe('evaluateUnitEligibility — precedence: TERMINAL_STATE > FILTERED_OUT > RETRY_EXHAUSTED > OBJECT_COMPONENT_NOT_READY > SETUP_BLOCKED > DEPENDENCY_UNMET', () => {
  const unmetDependencyView = {
    id: 'unit-a',
    dependencies: [{ from: 'unit-producer', to: 'unit-a', type: 'requires_pass' }],
  }
  const unmetObjectRequirement = [{ object: 'obj-A', component_id: 'grid' }]

  it('terminal state wins over every other simultaneously-failing gate', () => {
    const args = baseArgs({
      statusById: new Map([['unit-a', 'pass']]),
      filters: 'unit-b',
      attemptCount: 5,
      maxSpawnAttempts: 3,
      setupBlocked: SETUP_BLOCKED_STUB,
      dependencyView: unmetDependencyView,
      requiresObjectComponents: unmetObjectRequirement,
      objectEntries: partialObjectLookup(),
    })
    expect(evaluateUnitEligibility(args).reason.code).toBe('TERMINAL_STATE')
  })

  it('filtered-out wins over retry-exhausted, object-component-not-ready, setup-blocked, and dependency-unmet', () => {
    const args = baseArgs({
      filters: 'unit-b',
      attemptCount: 5,
      maxSpawnAttempts: 3,
      setupBlocked: SETUP_BLOCKED_STUB,
      dependencyView: unmetDependencyView,
      requiresObjectComponents: unmetObjectRequirement,
      objectEntries: partialObjectLookup(),
    })
    expect(evaluateUnitEligibility(args).reason.code).toBe('FILTERED_OUT')
  })

  it('retry-exhausted wins over object-component-not-ready, setup-blocked, and dependency-unmet', () => {
    const args = baseArgs({
      attemptCount: 5,
      maxSpawnAttempts: 3,
      setupBlocked: SETUP_BLOCKED_STUB,
      dependencyView: unmetDependencyView,
      requiresObjectComponents: unmetObjectRequirement,
      objectEntries: partialObjectLookup(),
    })
    expect(evaluateUnitEligibility(args).reason.code).toBe('RETRY_EXHAUSTED')
  })

  it('object-component-not-ready wins over setup-blocked and dependency-unmet (an object gate is upstream of unit deps)', () => {
    const args = baseArgs({
      setupBlocked: SETUP_BLOCKED_STUB,
      dependencyView: unmetDependencyView,
      requiresObjectComponents: unmetObjectRequirement,
      objectEntries: partialObjectLookup(),
    })
    expect(evaluateUnitEligibility(args).reason.code).toBe('OBJECT_COMPONENT_NOT_READY')
  })

  it('setup-blocked wins over dependency-unmet', () => {
    const args = baseArgs({
      setupBlocked: SETUP_BLOCKED_STUB,
      dependencyView: unmetDependencyView,
    })
    expect(evaluateUnitEligibility(args).reason.code).toBe('SETUP_BLOCKED')
  })
})

// Review finding #1 on Task 4: computeSetupBlockedUnits (coverage-contract/eligibilityInputs.mjs) used to reduce a
// unit's check journal to a bare boolean via checkJournal.mjs's isUnitBlockedBySetup,
// discarding WHICH check failed. findBlockingSetupCheck is the pure derivation that lets
// the eligibilityInputs.mjs boundary report the actual failing/blocked 'setup'-kind entry instead —
// same truthiness as isUnitBlockedBySetup (a journal is "blocked" iff this returns non-null),
// but never throws away the check id/status.
describe('findBlockingSetupCheck — names the setup entry isUnitBlockedBySetup only booleanized', () => {
  it('returns null for an empty or missing journal', () => {
    expect(findBlockingSetupCheck([])).toBe(null)
    expect(findBlockingSetupCheck(undefined)).toBe(null)
  })

  it('returns null when the only setup entry passed (no fail/blocked to report)', () => {
    const journal = [{ check_id: 'unit-setup', kind: 'setup', status: 'pass', attempt: 1, generation: 1 }]
    expect(findBlockingSetupCheck(journal)).toBe(null)
  })

  it('returns null when only a value-kind check failed — value failures never block', () => {
    const journal = [{ check_id: 'value-1', kind: 'value', status: 'fail', attempt: 1, generation: 1 }]
    expect(findBlockingSetupCheck(journal)).toBe(null)
  })

  it('returns the failing setup entry (check_id + status) when one exists', () => {
    const entry = { check_id: 'unit-setup', kind: 'setup', status: 'fail', attempt: 1, generation: 1 }
    expect(findBlockingSetupCheck([entry])).toEqual(entry)
  })

  it('a setup entry journaled "blocked" (not just "fail") is reported too', () => {
    const entry = { check_id: 'unit-setup', kind: 'setup', status: 'blocked', attempt: 1, generation: 1 }
    expect(findBlockingSetupCheck([entry])).toEqual(entry)
  })

  it('reports the MOST RECENT blocking setup entry when several exist (e.g. a retried setup check)', () => {
    const stale = { check_id: 'unit-setup', kind: 'setup', status: 'fail', attempt: 1, generation: 1 }
    const latest = { check_id: 'unit-setup', kind: 'setup', status: 'blocked', attempt: 2, generation: 2 }
    expect(findBlockingSetupCheck([stale, latest])).toEqual(latest)
  })

  it('a later setup PASS does not erase an EARLIER blocking entry — isUnitBlockedBySetup scans the whole journal', () => {
    // Mirrors isUnitBlockedBySetup's own `.some()` semantics (checkJournal.mjs): it is
    // computed over the RAW full journal, not "only the latest event per check_id" — so
    // findBlockingSetupCheck must report a match even when a later entry for the SAME
    // check_id passed, to stay truthiness-equivalent with isUnitBlockedBySetup.
    const failed = { check_id: 'unit-setup', kind: 'setup', status: 'fail', attempt: 1, generation: 1 }
    const passed = { check_id: 'unit-setup', kind: 'setup', status: 'pass', attempt: 2, generation: 2 }
    expect(findBlockingSetupCheck([failed, passed])).toEqual(failed)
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
