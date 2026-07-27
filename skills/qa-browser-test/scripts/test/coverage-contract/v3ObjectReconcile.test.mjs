// Failing-first tests for the pure v3 staleness gate + reconcile (BCIN-8194 Phase 3a,
// plans/2026-07-27-bcin-8194-phase3a-stale-fixture-reconcile.md, Step 2). Covers:
// - assertObjectsFreshForV3 fail-closed on mismatched/absent source_plan_sha256 vs
//   manifest.plan_sha256, and a v1/v2 no-op.
// - reconcileObjectsToCreate's title crosswalk (campaign.scenario_titles[] -> scenario
//   via buildScenarioTitleIndex) reachability, ambiguous-title handling, "every
//   referencing binding unreachable" marking, zero-binding pass-through, v1/v2 no-op,
//   and idempotence.
import { describe, it, expect } from 'vitest'
import {
  OBJECTS_TO_CREATE_STALE, assertObjectsFreshForV3, buildScenarioTitleIndex,
  reconcileObjectsToCreate, everyReferencedObjectDemoted,
} from '../../lib/coverage-contract/v3ObjectReconcile.mjs'

const PLAN_SHA = 'a'.repeat(64)

function v3Manifest(overrides = {}) {
  return {
    coverage_contract_version: 3,
    plan_sha256: PLAN_SHA,
    campaigns: [
      { id: 'campaign_00000001', scenario_titles: ['Filter by category'] },
      { id: 'campaign_00000002', scenario_titles: ['Sort by date'] },
    ],
    checks: [],
    ...overrides,
  }
}

function scenario(overrides = {}) {
  return {
    id: 'scenario-08',
    title: 'Filter by category',
    category: 'Filtering', subcategory: 'Category filter', priority: 'P1',
    steps: [], matrix: [],
    iterates: [{ dimension: 'metric-data-type', values: ['Date', 'Integer'] }],
    requires_capabilities: [], rawText: '',
    ...overrides,
  }
}

function parsedPlan(scenarios) {
  return { title: 'Plan', categories: [], commonSetup: [], fixtures: {}, scenarios }
}

function binding(overrides = {}) {
  return {
    source_scenario_id: 'scenario-08', dimension: 'metric-data-type', value: 'Date',
    fixture_name: 'QA-Fixture-A',
    ...overrides,
  }
}

function objectsToCreate(overrides = {}) {
  return {
    strategy_objects: [{ name: 'QA-Fixture-A', object_type: 'report', source: 'Category Report', scenarios: ['scenario-08'] }],
    standalone_files: [],
    iteration_fixture_bindings: [binding()],
    source_plan_sha256: PLAN_SHA,
    ...overrides,
  }
}

describe('assertObjectsFreshForV3', () => {
  it('1. throws OBJECTS_TO_CREATE_STALE when source_plan_sha256 mismatches manifest.plan_sha256', () => {
    const manifest = v3Manifest({ plan_sha256: PLAN_SHA })
    const oc = objectsToCreate({ source_plan_sha256: 'b'.repeat(64) })
    let thrown = null
    try {
      assertObjectsFreshForV3({ objectsToCreate: oc, manifest })
    } catch (err) {
      thrown = err
    }
    expect(thrown).not.toBeNull()
    expect(thrown.code).toBe(OBJECTS_TO_CREATE_STALE)
    // Task 9 Fix B: the operator has never run the verb yet (wrong tense to say
    // "re-run"), and the suggested next step must be a copy-pasteable command —
    // the real invocation form (see v3AdminCli.test.mjs's own subprocess dispatch),
    // not a bare, argument-less verb name.
    expect(thrown.message).not.toMatch(/re-run/)
    expect(thrown.message).toContain(
      'run `node skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs reset-dependency-classification <runDir>`',
    )
  })

  it('2. throws when either side is absent — never treats two absent values as a match', () => {
    // Sanity check on the primitive itself: strict !== on two undefined values is false
    // (they ARE strictly equal), which means a bare `stamped !== frozen` comparison alone
    // would treat "both absent" as a match and NOT throw. This is exactly the vacuous-
    // freshness case Q2 forbids, so the implementation explicitly guards on `== null` in
    // addition to `!==` — this assertion documents why that extra guard is necessary.
    expect(undefined !== undefined).toBe(false)

    const manifestNoDigest = v3Manifest({ plan_sha256: undefined })
    const ocWithDigest = objectsToCreate({ source_plan_sha256: PLAN_SHA })
    expect(() => assertObjectsFreshForV3({ objectsToCreate: ocWithDigest, manifest: manifestNoDigest }))
      .toThrow()

    const manifestWithDigest = v3Manifest({ plan_sha256: PLAN_SHA })
    const ocNoDigest = objectsToCreate({ source_plan_sha256: undefined })
    expect(() => assertObjectsFreshForV3({ objectsToCreate: ocNoDigest, manifest: manifestWithDigest }))
      .toThrow()

    const manifestBothAbsent = v3Manifest({ plan_sha256: undefined })
    const ocBothAbsent = objectsToCreate({ source_plan_sha256: undefined })
    expect(() => assertObjectsFreshForV3({ objectsToCreate: ocBothAbsent, manifest: manifestBothAbsent }))
      .toThrow()
  })

  it('8a. is a no-op for a v1/v2 manifest (coverage_contract_version absent or 2)', () => {
    const oc = objectsToCreate({ source_plan_sha256: 'mismatched-value' })
    expect(() => assertObjectsFreshForV3({ objectsToCreate: oc, manifest: { coverage_contract_version: 2, plan_sha256: PLAN_SHA } }))
      .not.toThrow()
    expect(() => assertObjectsFreshForV3({ objectsToCreate: oc, manifest: {} }))
      .not.toThrow()
  })
})

describe('reconcileObjectsToCreate', () => {
  it('3. leaves an object untouched when its binding resolves to a live manifest check', () => {
    const manifest = v3Manifest()
    const plan = parsedPlan([scenario()])
    const oc = objectsToCreate()
    const result = reconcileObjectsToCreate({ objectsToCreate: oc, manifest, parsedPlan: plan })
    expect(result.strategy_objects[0].status).toBeUndefined()
  })

  it('4. marks an object out_of_scope when its binding tuple is absent from every campaign reachable set', () => {
    const manifest = v3Manifest()
    // Fresh plan no longer iterates over 'Date' for this scenario — only 'Integer'.
    const plan = parsedPlan([scenario({ iterates: [{ dimension: 'metric-data-type', values: ['Integer'] }] })])
    const oc = objectsToCreate()
    const result = reconcileObjectsToCreate({ objectsToCreate: oc, manifest, parsedPlan: plan })
    expect(result.strategy_objects[0].status).toBe('out_of_scope')
    // never mutate the input
    expect(oc.strategy_objects[0].status).toBeUndefined()
  })

  it('5. leaves an object with zero referencing bindings completely untouched', () => {
    const manifest = v3Manifest()
    const plan = parsedPlan([scenario()])
    const oc = objectsToCreate({
      strategy_objects: [
        { name: 'QA-Fixture-A', object_type: 'report', source: 'Category Report', scenarios: ['scenario-08'] },
        { name: 'QA-Unbound-Object', object_type: 'report', source: 'Other Report', scenarios: [] },
      ],
      iteration_fixture_bindings: [binding()],
    })
    const result = reconcileObjectsToCreate({ objectsToCreate: oc, manifest, parsedPlan: plan })
    const unbound = result.strategy_objects.find((o) => o.name === 'QA-Unbound-Object')
    expect(unbound).toEqual({ name: 'QA-Unbound-Object', object_type: 'report', source: 'Other Report', scenarios: [] })
  })

  it('6. stays in scope when at least one of two referencing bindings is reachable', () => {
    const manifest = v3Manifest()
    const plan = parsedPlan([scenario({ iterates: [{ dimension: 'metric-data-type', values: ['Date'] }] })])
    const oc = objectsToCreate({
      iteration_fixture_bindings: [
        binding({ dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-Fixture-A' }),
        binding({ dimension: 'metric-data-type', value: 'Integer', fixture_name: 'QA-Fixture-A' }),
      ],
    })
    const result = reconcileObjectsToCreate({ objectsToCreate: oc, manifest, parsedPlan: plan })
    expect(result.strategy_objects[0].status).toBeUndefined()
  })

  it('7. an ambiguous/duplicate scenario title leaves the referencing object IN SCOPE — "cannot resolve" is not confirmed staleness (Assumption 2)', () => {
    const manifest = v3Manifest({
      campaigns: [{ id: 'campaign_00000001', scenario_titles: ['Duplicate Title'] }],
    })
    const plan = parsedPlan([
      scenario({ id: 'scenario-01', title: 'Duplicate Title', iterates: [{ dimension: 'metric-data-type', values: ['Date'] }] }),
      scenario({ id: 'scenario-02', title: 'Duplicate Title', iterates: [{ dimension: 'metric-data-type', values: ['Date'] }] }),
    ])
    const oc = objectsToCreate({
      iteration_fixture_bindings: [binding({ source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date' })],
    })
    let result
    expect(() => { result = reconcileObjectsToCreate({ objectsToCreate: oc, manifest, parsedPlan: plan }) }).not.toThrow()
    // The ambiguous title resolves nothing in the reachable set, BUT the binding's own
    // scenario (looked up by id: scenario-01) still exists in the CURRENT fresh parse — its
    // title just collides with another scenario's title. That classifies as 'unresolved'
    // (cannot disambiguate), never 'unreachable' (confirmed stale). Per the plan's
    // Assumption 2, an unresolved binding must leave the object untouched, not demote it.
    expect(result.strategy_objects[0].status).toBeUndefined()
  })

  it('7b. a binding whose scenario id no longer exists AT ALL in the current parse still demotes — Assumption 2 does not cover a deleted scenario', () => {
    const manifest = v3Manifest() // campaigns reference 'Filter by category' / 'Sort by date'
    const plan = parsedPlan([scenario()]) // current parse only has scenario-08 ('Filter by category')
    const oc = objectsToCreate({
      iteration_fixture_bindings: [
        binding({ source_scenario_id: 'scenario-deleted', dimension: 'metric-data-type', value: 'Date' }),
      ],
    })
    const result = reconcileObjectsToCreate({ objectsToCreate: oc, manifest, parsedPlan: plan })
    // Not reachable, and the scenario id doesn't exist in the current parse at all (not an
    // ambiguous-title case) — this is a genuine, confirmed staleness signal (a deleted
    // scenario), so the object IS demoted, distinctly from test 7's ambiguous-title case.
    expect(result.strategy_objects[0].status).toBe('out_of_scope')
  })

  it('10. an object referenced by a live acceptance binding is never demoted, even when its only iteration binding is unreachable (Fix B)', () => {
    const manifest = v3Manifest()
    // Fresh plan no longer iterates 'Date' for this scenario -> the iteration binding is unreachable.
    const plan = parsedPlan([scenario({ iterates: [{ dimension: 'metric-data-type', values: ['Integer'] }] })])
    const oc = objectsToCreate({
      acceptance_fixture_bindings: [{ source_scenario_id: 'scenario-zero-iterates', fixture_name: 'QA-Fixture-A' }],
    })
    const result = reconcileObjectsToCreate({ objectsToCreate: oc, manifest, parsedPlan: plan })
    expect(result.strategy_objects[0].status).toBeUndefined()
  })

  it('11. an object whose status is already terminal (created/partial/failed) is never overwritten by reconcile (Fix C)', () => {
    const manifest = v3Manifest()
    const plan = parsedPlan([scenario({ iterates: [{ dimension: 'metric-data-type', values: ['Integer'] }] })])
    const oc = objectsToCreate({
      strategy_objects: [
        { name: 'QA-Fixture-A', object_type: 'report', source: 'Category Report', scenarios: ['scenario-08'], status: 'created' },
      ],
    })
    const result = reconcileObjectsToCreate({ objectsToCreate: oc, manifest, parsedPlan: plan })
    expect(result.strategy_objects[0].status).toBe('created')
  })

  it('8b. is a no-op for a v1/v2 manifest — same reference returned, nothing thrown', () => {
    const plan = parsedPlan([scenario()])
    const oc = objectsToCreate()
    const manifestV2 = { coverage_contract_version: 2, plan_sha256: PLAN_SHA }
    const result = reconcileObjectsToCreate({ objectsToCreate: oc, manifest: manifestV2, parsedPlan: plan })
    expect(result).toBe(oc)

    const manifestNoVersion = {}
    const result2 = reconcileObjectsToCreate({ objectsToCreate: oc, manifest: manifestNoVersion, parsedPlan: plan })
    expect(result2).toBe(oc)
  })

  it('9. is idempotent — reconciling twice deep-equals reconciling once', () => {
    const manifest = v3Manifest()
    const plan = parsedPlan([scenario({ iterates: [{ dimension: 'metric-data-type', values: ['Integer'] }] })])
    const oc = objectsToCreate()
    const once = reconcileObjectsToCreate({ objectsToCreate: oc, manifest, parsedPlan: plan })
    const twice = reconcileObjectsToCreate({ objectsToCreate: once, manifest, parsedPlan: plan })
    expect(twice).toStrictEqual(once)
  })
})

describe('everyReferencedObjectDemoted (Fix E — mass-descope safety net helper)', () => {
  it('(a) returns false when at least one referenced object is NOT out_of_scope', () => {
    const oc = objectsToCreate({
      strategy_objects: [
        { name: 'QA-Fixture-A', status: 'out_of_scope' },
        { name: 'QA-Fixture-B', status: 'pending' },
      ],
      iteration_fixture_bindings: [
        binding({ fixture_name: 'QA-Fixture-A' }),
        binding({ fixture_name: 'QA-Fixture-B' }),
      ],
    })
    expect(everyReferencedObjectDemoted(oc)).toBe(false)
  })

  it('(b) returns true when every referenced object is out_of_scope', () => {
    const oc = objectsToCreate({
      strategy_objects: [{ name: 'QA-Fixture-A', status: 'out_of_scope' }],
      standalone_files: [{ name: 'QA-File-B', status: 'out_of_scope' }],
      iteration_fixture_bindings: [
        binding({ fixture_name: 'QA-Fixture-A' }),
        binding({ fixture_name: 'QA-File-B' }),
      ],
    })
    expect(everyReferencedObjectDemoted(oc)).toBe(true)
  })

  it('(c) returns false (vacuous case) when zero objects have any referencing binding at all', () => {
    const oc = objectsToCreate({
      strategy_objects: [{ name: 'QA-Fixture-A', status: 'pending' }],
      iteration_fixture_bindings: [],
    })
    expect(everyReferencedObjectDemoted(oc)).toBe(false)
  })
})

describe('buildScenarioTitleIndex', () => {
  it('maps a unique title to its scenario, and a duplicated title to a sentinel', () => {
    const plan = parsedPlan([
      scenario({ id: 'scenario-01', title: 'Unique' }),
      scenario({ id: 'scenario-02', title: 'Dup' }),
      scenario({ id: 'scenario-03', title: 'Dup' }),
    ])
    const index = buildScenarioTitleIndex(plan)
    expect(index.get('Unique')).toMatchObject({ id: 'scenario-01' })
    expect(index.get('Dup')).toBeFalsy()
  })
})
