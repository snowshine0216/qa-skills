// Task 5 Step 1: failing tests for the observed fixture failures (BCIN-8337
// RPT_ColMetricAllDataTypes / derived-attribute grid; BCIN-8194 account rows in
// strategy_objects). The contract is pure: validators over typed prerequisite
// kinds, feasibility states, creation/execution routes, field-specific evidence
// semantics, knowledge-fact freshness, and the unsupported-promotion ladder.
import { describe, it, expect } from 'vitest'
import {
  PREREQUISITE_KINDS,
  FEASIBILITY_STATES,
  CREATION_ROUTES,
  EXECUTION_ROUTES,
  partitionPrerequisites,
  resolvePhysicalFixtures,
  normalizeObjectsManifest,
  collectFixtureErrors,
  collectFinalizationBlockers,
} from '../../lib/execution/fixtureFeasibilityContract.mjs'
import {
  applyInventoryEvidence,
  applyKnowledgeFact,
  evaluateKnowledgeFact,
  factAppliesTo,
  deriveFeasibilityFromAttempts,
} from '../../lib/execution/fixtureKnowledgeProvenance.mjs'

describe('typed interface vocabularies', () => {
  it('exposes the exact prerequisite kinds, feasibility states, and routes', () => {
    expect([...PREREQUISITE_KINDS]).toEqual(['strategy_object', 'account', 'environment', 'build', 'locale', 'manual_tool'])
    expect([...FEASIBILITY_STATES]).toEqual(['verified', 'unverified', 'unsupported'])
    expect([...CREATION_ROUTES]).toEqual(['reuse', 'browser', 'api', 'desktop', 'manual'])
    expect([...EXECUTION_ROUTES]).toEqual(['browser', 'workstation_via_webstation', 'workstation_native_editor', 'mobile', 'api', 'manual'])
  })
})

describe('observed fixture failures are rejected', () => {
  it('rejects an HTML/Long/Float/Big Decimal metric fixture declared browser + verified without evidence', () => {
    const fixture = {
      name: 'RPT_ColMetricAllDataTypes',
      kind: 'strategy_object',
      priority: 'P1',
      data_types: ['HTML', 'Long', 'Float', 'Big Decimal'],
      creation_route: 'browser',
      execution_route: 'browser',
      feasibility: { status: 'verified', evidence_refs: [] },
    }
    const errors = collectFixtureErrors(fixture)
    expect(errors.some((e) => /verified/i.test(e) && /evidence/i.test(e))).toBe(true)
  })

  it('rejects a free-text citation as verified-feasibility evidence', () => {
    const fixture = {
      name: 'RPT_ColMetricAllDataTypes',
      kind: 'strategy_object',
      creation_route: 'browser',
      feasibility: { status: 'verified', evidence_refs: ['we assume the metric editor supports these types'] },
    }
    expect(collectFixtureErrors(fixture).some((e) => /evidence/i.test(e))).toBe(true)
  })

  it('rejects a report-derived-attribute fixture on a Library-only route', () => {
    const fixture = {
      name: 'RPT_DerivedAttrGrid',
      kind: 'strategy_object',
      priority: 'P1',
      requires_native_editor: true,
      creation_route: 'browser',
      execution_route: 'browser',
      feasibility: { status: 'unverified', evidence_refs: [] },
    }
    const errors = collectFixtureErrors(fixture)
    expect(errors.some((e) => /workstation_native_editor/.test(e))).toBe(true)
  })
})

describe('prerequisite kind partition — accounts/builds/environments never in strategy_objects', () => {
  const rows = [
    { name: 'USR_LimitedACG', object_type: 'user' },
    { name: 'qa8194-admin', kind: 'account' },
    { name: 'tec-l-1183620', kind: 'environment' },
    { name: '11.6.0700.00783', kind: 'build' },
    { name: 'LOC_de_DE', kind: 'locale' },
    { name: 'RPT_ColMetricFlat', kind: 'strategy_object', object_type: 'report' },
  ]

  it('routes only strategy_object rows into strategy_objects', () => {
    const { strategy_objects, environment_prerequisites } = partitionPrerequisites(rows)
    expect(strategy_objects.map((r) => r.name)).toEqual(['RPT_ColMetricFlat'])
    expect(environment_prerequisites).toHaveLength(5)
  })

  it('a user row mislabeled kind=strategy_object still never lands in strategy_objects', () => {
    const { strategy_objects, environment_prerequisites } = partitionPrerequisites([
      { name: 'USR_X', kind: 'strategy_object', object_type: 'user' },
    ])
    expect(strategy_objects).toEqual([])
    expect(environment_prerequisites.map((r) => r.name)).toEqual(['USR_X'])
  })

  it('does not mutate the input rows', () => {
    const snapshot = JSON.stringify(rows)
    partitionPrerequisites(rows)
    expect(JSON.stringify(rows)).toBe(snapshot)
  })
})

describe('physical fixture normalization — aliases resolve to ONE object', () => {
  const aliasRows = [
    { name: 'Flat structure', kind: 'strategy_object', physical_base: 'RPT_ColMetricFlat' },
    { name: 'Column-axis metric report', kind: 'strategy_object', physical_base: 'RPT_ColMetricFlat' },
    { name: 'Metrics-on-columns Report', kind: 'strategy_object', physical_base: 'RPT_ColMetricFlat' },
  ]

  it('collapses three alias rows into one creation job keyed by physical_base', () => {
    const { objects, aliasIndex } = resolvePhysicalFixtures(aliasRows)
    expect(objects).toHaveLength(1)
    expect(objects[0].name).toBe('RPT_ColMetricFlat')
    expect([...objects[0].aliases].sort()).toEqual(['Column-axis metric report', 'Flat structure', 'Metrics-on-columns Report'])
    expect(aliasIndex['Flat structure']).toBe('RPT_ColMetricFlat')
  })

  it('a row without physical_base stays its own object', () => {
    const { objects } = resolvePhysicalFixtures([{ name: 'DSH_Solo', kind: 'strategy_object' }])
    expect(objects).toHaveLength(1)
    expect(objects[0].name).toBe('DSH_Solo')
  })

  it('normalizeObjectsManifest emits only strategy_object rows to strategy_objects and dedupes aliases', () => {
    const manifest = {
      standalone_files: [],
      strategy_objects: [
        ...aliasRows,
        { name: 'USR_Owner', object_type: 'user' },
      ],
    }
    const normalized = normalizeObjectsManifest(manifest)
    expect(normalized.strategy_objects.map((o) => o.name)).toEqual(['RPT_ColMetricFlat'])
    expect(normalized.environment_prerequisites.map((o) => o.name)).toEqual(['USR_Owner'])
    // input untouched
    expect(manifest.strategy_objects).toHaveLength(4)
  })
})

// Finding 2 (review round 1): merging alias rows kept only the first row's
// `scenarios`/`covers_iterates`, silently dropping the other alias rows'
// coverage, and `aliasIndex` was returned but never used to remap
// `iteration_fixture_bindings[].fixture_name` — a binding naming an alias
// name orphaned once its row disappeared into the merged object.
describe('physical fixture normalization — alias rows keep their scenarios/covers_iterates and bindings follow', () => {
  const distinctAliasRows = [
    { name: 'Flat structure', kind: 'strategy_object', physical_base: 'RPT_ColMetricFlat', scenarios: ['scenario-08'], covers_iterates: [{ dimension: 'metric-data-type', values: ['Date'] }] },
    { name: 'Column-axis metric report', kind: 'strategy_object', physical_base: 'RPT_ColMetricFlat', scenarios: ['scenario-09'], covers_iterates: [{ dimension: 'metric-data-type', values: ['Text'] }] },
  ]

  it('unions scenarios and covers_iterates across alias rows instead of dropping them', () => {
    const { objects } = resolvePhysicalFixtures(distinctAliasRows)
    expect(objects).toHaveLength(1)
    expect(objects[0].scenarios).toEqual(['scenario-08', 'scenario-09'])
    expect(objects[0].covers_iterates).toEqual([{ dimension: 'metric-data-type', values: ['Date', 'Text'] }])
  })

  it('dedupes overlapping scenarios/covers_iterates values with stable order', () => {
    const { objects } = resolvePhysicalFixtures([
      { name: 'Flat structure', kind: 'strategy_object', physical_base: 'RPT_ColMetricFlat', scenarios: ['scenario-08'], covers_iterates: [{ dimension: 'metric-data-type', values: ['Date', 'Text'] }] },
      { name: 'Column-axis metric report', kind: 'strategy_object', physical_base: 'RPT_ColMetricFlat', scenarios: ['scenario-08', 'scenario-09'], covers_iterates: [{ dimension: 'metric-data-type', values: ['Text', 'Char'] }] },
    ])
    expect(objects[0].scenarios).toEqual(['scenario-08', 'scenario-09'])
    expect(objects[0].covers_iterates).toEqual([{ dimension: 'metric-data-type', values: ['Date', 'Text', 'Char'] }])
  })

  it('normalizeObjectsManifest remaps iteration_fixture_bindings naming an alias to the merged canonical fixture name', () => {
    const manifest = {
      strategy_objects: distinctAliasRows,
      iteration_fixture_bindings: [
        { source_scenario_id: 'scenario-08', dimension: 'metric-data-type', value: 'Date', fixture_name: 'Flat structure' },
        { source_scenario_id: 'scenario-09', dimension: 'metric-data-type', value: 'Text', fixture_name: 'Column-axis metric report' },
      ],
    }
    const normalized = normalizeObjectsManifest(manifest)
    expect(normalized.iteration_fixture_bindings.map((b) => b.fixture_name)).toEqual(['RPT_ColMetricFlat', 'RPT_ColMetricFlat'])
    // input untouched
    expect(manifest.iteration_fixture_bindings.map((b) => b.fixture_name)).toEqual(['Flat structure', 'Column-axis metric report'])
  })

  it('remaps typed scenario dependency references from aliases to the canonical fixture name', () => {
    const manifest = {
      strategy_objects: distinctAliasRows,
      scenario_dependencies: [{
        scenario: 'scenario-08',
        status: 'bound',
        prerequisites: [{ name: 'Flat structure', kind: 'strategy_object' }],
      }],
    }

    const normalized = normalizeObjectsManifest(manifest)

    expect(normalized.scenario_dependencies[0].prerequisites).toEqual([
      { name: 'RPT_ColMetricFlat', kind: 'strategy_object' },
    ])
    expect(manifest.scenario_dependencies[0].prerequisites[0].name).toBe('Flat structure')
  })

  it('passes the qa-browser-test referential-integrity validator after alias recovery', async () => {
    const { validateFixtureCoverage } = await import('../../../../qa-browser-test/scripts/lib/coverage-contract/fixtureCoverage.mjs')
    const manifest = {
      strategy_objects: distinctAliasRows,
      iteration_fixture_bindings: [
        { source_scenario_id: 'scenario-08', dimension: 'metric-data-type', value: 'Date', fixture_name: 'Flat structure' },
        { source_scenario_id: 'scenario-09', dimension: 'metric-data-type', value: 'Text', fixture_name: 'Column-axis metric report' },
      ],
    }
    const normalized = normalizeObjectsManifest(manifest)
    const parsedPlan = {
      scenarios: [
        { id: 'scenario-08', iterates: [{ dimension: 'metric-data-type', values: ['Date'] }] },
        { id: 'scenario-09', iterates: [{ dimension: 'metric-data-type', values: ['Text'] }] },
      ],
    }
    const result = validateFixtureCoverage(parsedPlan, normalized)
    expect(result).toEqual({ ok: true, missing: [], dangling: [] })
  })
})

describe('field-specific evidence semantics', () => {
  const fixture = {
    name: 'RPT_AdvSort',
    scope: { surface: 'library-dashboard', route: 'browser', environment_alias: 'env-a', build: '11.6.0700.00783' },
    authorability: { status: 'unverified' },
  }

  it('a capability-bearing inventory match verifies reuse and observed capabilities but NOT authorability', () => {
    const match = { name: 'RPT_AdvSort', object_id: 'ABC123', capabilities: ['advanced_sort', 'outline_mode'] }
    const updated = applyInventoryEvidence(fixture, match)
    expect(updated.reuse.status).toBe('verified')
    expect(updated.observed_capabilities).toEqual(['advanced_sort', 'outline_mode'])
    expect(updated.authorability.status).toBe('unverified')
    expect(fixture.reuse).toBeUndefined()
  })

  it('a name-only inventory match never upgrades anything', () => {
    const updated = applyInventoryEvidence(fixture, { name: 'RPT_AdvSort', object_id: 'ABC123' })
    expect(updated).toEqual(fixture)
  })

  const fact = {
    status: 'verified',
    surface: 'library-dashboard',
    route: 'browser',
    environment_alias: 'env-a',
    build: '11.6.0700.00783',
    release_train: '11.6.0700',
    observed_at: '2026-07-10T00:00:00Z',
    source_run: 'run-42',
    evidence_refs: ['wiki_knowledge#advanced-sort-authoring'],
  }
  const ctx = { now: '2026-07-23T00:00:00Z', release_train: '11.6.0700' }

  it('a reviewed current-release authorability article yields verified', () => {
    expect(evaluateKnowledgeFact(fact, ctx).status).toBe('verified')
    expect(applyKnowledgeFact(fixture, fact, ctx).authorability.status).toBe('verified')
  })

  it('a 91-day-old fact downgrades to unverified', () => {
    const stale = { ...fact, observed_at: '2026-04-23T00:00:00Z' }
    expect(evaluateKnowledgeFact(stale, ctx).status).toBe('unverified')
    expect(applyKnowledgeFact(fixture, stale, ctx).authorability.status).toBe('unverified')
  })

  it('an out-of-release-train fact downgrades to unverified', () => {
    expect(evaluateKnowledgeFact(fact, { ...ctx, release_train: '11.7.0100' }).status).toBe('unverified')
  })

  it('a successful run verifies only the exact surface/route/environment alias/build', () => {
    expect(factAppliesTo(fact, fixture.scope)).toBe(true)
    expect(factAppliesTo(fact, { ...fixture.scope, route: 'workstation_via_webstation' })).toBe(false)
    expect(factAppliesTo(fact, { ...fixture.scope, build: '11.6.0800.00001' })).toBe(false)
    const otherRoute = { ...fixture, scope: { ...fixture.scope, route: 'workstation_via_webstation' } }
    expect(applyKnowledgeFact(otherRoute, fact, ctx).authorability.status).toBe('unverified')
  })
})

describe('unsupported promotion ladder', () => {
  const failure = { outcome: 'failure', clean_session: true, reproducible: true, diagnosis: 'HTML metric type absent from editor' }

  it('one failed attempt cannot yield unsupported — it stays unverified', () => {
    expect(deriveFeasibilityFromAttempts([failure]).status).toBe('unverified')
  })

  it('two reproducible clean-session failures with the same diagnosed limitation yield unsupported', () => {
    expect(deriveFeasibilityFromAttempts([failure, { ...failure }]).status).toBe('unsupported')
  })

  it('two failures with different diagnoses stay unverified', () => {
    expect(deriveFeasibilityFromAttempts([failure, { ...failure, diagnosis: 'grid never renders' }]).status).toBe('unverified')
  })

  it('a dirty-session repeat failure stays unverified', () => {
    expect(deriveFeasibilityFromAttempts([failure, { ...failure, clean_session: false }]).status).toBe('unverified')
  })

  it('authoritative evidence yields unsupported without attempts', () => {
    expect(deriveFeasibilityFromAttempts([], { authoritativeEvidence: ['REL-NOTES-1160#html-metric'] }).status).toBe('unsupported')
  })

  it('a success yields verified scoped to its exact coordinate', () => {
    const derived = deriveFeasibilityFromAttempts([{ outcome: 'success' }])
    expect(derived.status).toBe('verified')
    expect(derived.reason).toMatch(/exact/i)
  })
})

describe('Workstation route rules', () => {
  const resolves = (id) => id === 'CAP-ADVSORT-PARITY'
  const parityFixture = {
    name: 'RPT_SortParity',
    kind: 'strategy_object',
    priority: 'P1',
    capabilities: ['advanced_sort'],
    parity_evidence: { advanced_sort: ['CAP-ADVSORT-PARITY'] },
    creation_route: 'reuse',
    execution_route: 'workstation_via_webstation',
    feasibility: { status: 'verified', evidence_refs: ['CAP-ADVSORT-PARITY'] },
  }

  it('workstation_via_webstation passes only with capability-level parity evidence', () => {
    expect(collectFixtureErrors(parityFixture, { resolves })).toEqual([])
  })

  it('workstation_via_webstation without parity evidence is rejected toward workstation_native_editor', () => {
    const errors = collectFixtureErrors({ ...parityFixture, parity_evidence: {} }, { resolves })
    expect(errors.some((e) => /parity/i.test(e) && /workstation_native_editor/.test(e))).toBe(true)
  })

  it('WebStation never substitutes for Report Editor/Dashboard Editor/native-shell behavior', () => {
    const errors = collectFixtureErrors({ ...parityFixture, requires_native_editor: true }, { resolves })
    expect(errors.some((e) => /never substitutes/i.test(e))).toBe(true)
  })
})

describe('P0/P1 finalization blockers', () => {
  it('a verified non-browser route satisfies P0/P1 finalization', () => {
    expect(collectFinalizationBlockers([
      { name: 'F1', priority: 'P1', execution_route: 'workstation_native_editor', feasibility: { status: 'verified', evidence_refs: ['CHG-1'] } },
    ])).toEqual([])
  })

  it('a P1 fixture with no verified route blocks finalization', () => {
    const blockers = collectFinalizationBlockers([
      { name: 'F2', priority: 'P1', execution_route: 'browser', feasibility: { status: 'unverified' } },
    ])
    expect(blockers.some((b) => /verified route/i.test(b))).toBe(true)
  })

  it('required manual/native/mobile gates keep P0/P1 priority and block completion until evidence exists', () => {
    const blockers = collectFinalizationBlockers([
      { name: 'F3', priority: 'P0', execution_route: 'manual', feasibility: { status: 'unverified' } },
      { name: 'F4', priority: 'P1', execution_route: 'mobile', feasibility: { status: 'unverified' } },
    ])
    expect(blockers).toHaveLength(2)
    expect(blockers.every((b) => /block/i.test(b))).toBe(true)
  })

  it('P2/P3 unverified fixtures do not block', () => {
    expect(collectFinalizationBlockers([
      { name: 'F5', priority: 'P2', execution_route: 'browser', feasibility: { status: 'unverified' } },
    ])).toEqual([])
  })
})
