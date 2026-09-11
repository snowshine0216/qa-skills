import { describe, it, expect } from 'vitest'
import { buildManifest } from '../../lib/coverage-contract/manifestBuilder.mjs'

// scenario-01: authoring (master) + consumption (secondary) on Library-Report, plus
// one non-browser Workstation-Report authoring row (-> unsupported unit). Declares
// Iterates: metric-data-type = Date; String; Char; Date (Date repeated -> dedup + warning).
const PARSED_PLAN = {
  scenarios: [
    {
      id: 'scenario-01',
      title: 'Metric data type formatting',
      priority: 'P1',
      matrix: [
        { surface: 'Library-Report', mode: 'authoring' },
        { surface: 'Library-Report', mode: 'consumption' },
        { surface: 'Workstation-Report', mode: 'authoring' },
      ],
      iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String', 'Char', 'Date'] }],
    },
  ],
}

const OBJECTS_TO_CREATE = {
  standalone_files: [],
  strategy_objects: [
    {
      name: 'QA-MetricType-Report',
      covers_iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String', 'Char'] }],
    },
  ],
  iteration_fixture_bindings: [
    { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report' },
    { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'String', fixture_name: 'QA-MetricType-Report' },
    { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Char', fixture_name: 'QA-MetricType-Report' },
  ],
}

function build(policy = {}) {
  return buildManifest({
    parsedPlan: PARSED_PLAN,
    objectsToCreate: OBJECTS_TO_CREATE,
    envBuildIdentity: { env: 'test-env', build: '11.6.0700' },
    policy,
    contractVersion: 2,
  })
}

describe('buildManifest', () => {
  it('carries the coverage_contract_version', () => {
    expect(build().coverage_contract_version).toBe(2)
  })

  it('produces exact expected_counts', () => {
    const manifest = build()
    expect(manifest.expected_counts).toEqual({
      source_scenarios: 1,
      browser_units: 2,       // Library-Report authoring + consumption
      unsupported_units: 1,   // Workstation-Report authoring
      master_units: 1,        // Library-Report authoring (declared authoring wins)
      secondary_units: 1,     // Library-Report consumption
      checks: 4,               // 3 deduped master checks (Date, String, Char) + 1 secondary canary check
      acceptance_checks: 0,    // scenario-01 declares Iterates -> iteration checks only, never acceptance
    })
  })

  it('dedups the duplicated (source, dimension, value) declaration to ONE check plus a warning', () => {
    const manifest = build()
    const masterChecks = manifest.checks.filter((c) => c.coverage_depth === 'master')
    expect(masterChecks).toHaveLength(3)
    expect(masterChecks.map((c) => c.value).sort()).toEqual(['Char', 'Date', 'String'])
    expect(manifest.warnings).toEqual([
      { kind: 'duplicate_declaration', source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date' },
    ])
  })

  it('classifies the non-browser Workstation row as an unsupported execution unit — never browser/master/secondary', () => {
    const manifest = build()
    const unsupported = manifest.execution_units.filter((u) => u.kind === 'unsupported')
    expect(unsupported).toHaveLength(1)
    expect(unsupported[0].surface).toBe('Workstation-Report')
    expect(unsupported[0].coverage_depth).toBeNull()
  })

  it('every master check has an id, unit_id, and exact fixture binding', () => {
    const manifest = build()
    const masterChecks = manifest.checks.filter((c) => c.coverage_depth === 'master')
    masterChecks.forEach((check) => {
      expect(check.check_id).toMatch(/^[0-9a-f]{64}$/)
      expect(check.unit_id).toBe('scenario-01--Library-Report--authoring')
      expect(check.fixture_name).toBe('QA-MetricType-Report')
    })
  })

  it('the secondary check is a canary (single unit in its fixture group)', () => {
    const manifest = build()
    const secondaryChecks = manifest.checks.filter((c) => c.coverage_depth === 'secondary')
    expect(secondaryChecks).toHaveLength(1)
    expect(secondaryChecks[0].status_kind).toBe('canary')
    expect(secondaryChecks[0].unit_id).toBe('scenario-01--Library-Report--consumption')
  })

  it('produces one fixture group and one requires_artifact dependency edge', () => {
    const manifest = build()
    expect(manifest.fixture_groups).toHaveLength(1)
    expect(manifest.dependencies).toEqual([{
      from: 'scenario-01--Library-Report--authoring',
      to: 'scenario-01--Library-Report--consumption',
      type: 'requires_artifact',
    }])
  })

  it('stamps instance_requirement on schema-2 units without changing the typed dependency edge', () => {
    const persistPlan = {
      scenarios: [{
        id: 'scenario-11',
        title: 'Edit with current selections remain visible',
        priority: 'P1',
        matrix: [
          { surface: 'Library-Report', mode: 'authoring' },
          { surface: 'Library-Report', mode: 'consumption' },
        ],
        iterates: [{ dimension: 'metric-data-type', values: ['Date'] }],
      }],
    }
    const manifest = buildManifest({
      parsedPlan: persistPlan,
      objectsToCreate: {
        iteration_fixture_bindings: [
          { source_scenario_id: 'scenario-11', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-Library-Report' },
        ],
      },
      envBuildIdentity: { env: 'test-env', build: '11.6.0700' },
      policy: {},
      contractVersion: 2,
    })
    const authoring = manifest.execution_units.find((unit) => unit.mode === 'authoring')
    const consumption = manifest.execution_units.find((unit) => unit.mode === 'consumption')
    expect(authoring.instance_requirement).toBe('saved_object')
    expect(consumption.instance_requirement).toBe('retained_live_instance')
    expect(manifest.dependencies).toEqual([{
      from: authoring.id,
      to: consumption.id,
      type: 'requires_artifact',
    }])
  })

  it('carries source_scenarios with id/title/priority', () => {
    const manifest = build()
    expect(manifest.source_scenarios).toEqual([{ id: 'scenario-01', title: 'Metric data type formatting', priority: 'P1' }])
  })

  it('does not mutate its inputs', () => {
    const planCopy = JSON.parse(JSON.stringify(PARSED_PLAN))
    const objectsCopy = JSON.parse(JSON.stringify(OBJECTS_TO_CREATE))
    build()
    expect(PARSED_PLAN).toEqual(planCopy)
    expect(OBJECTS_TO_CREATE).toEqual(objectsCopy)
  })

  it('is a pure function: identical inputs produce a deep-equal manifest (sans content_hash placeholder)', () => {
    const first = build()
    const second = build()
    expect(first).toEqual(second)
  })

  it('handles a plan with no scenarios', () => {
    const manifest = buildManifest({ parsedPlan: { scenarios: [] }, objectsToCreate: {}, envBuildIdentity: {}, policy: {}, contractVersion: 2 })
    expect(manifest.expected_counts).toEqual({
      source_scenarios: 0, browser_units: 0, unsupported_units: 0, master_units: 0, secondary_units: 0, checks: 0, acceptance_checks: 0,
    })
    expect(manifest.execution_units).toEqual([])
    expect(manifest.checks).toEqual([])
    expect(manifest.fixture_groups).toEqual([])
    expect(manifest.dependencies).toEqual([])
  })

  // Review fix 3: identity keys were built by space-joining raw strings
  // (`${a} ${b}`). A dimension VALUE can legitimately contain a space (e.g.
  // "Big Decimal"), so two genuinely distinct (dimension, value) declarations
  // can stringify to the same key and silently collapse into one.
  it('does not treat two distinct (dimension, value) declarations as duplicates when a value contains the space joiner character', () => {
    const plan = {
      scenarios: [
        {
          id: 'scenario-02',
          title: 'Ambiguous space-joined dimension/value pair',
          priority: 'P1',
          matrix: [{ surface: 'Library-Report', mode: 'authoring' }],
          // 'metric-type' + ' ' + 'Big Decimal' === 'metric-type Big' + ' ' + 'Decimal'
          // under a naive space-joined key — these must NOT collide.
          iterates: [
            { dimension: 'metric-type', values: ['Big Decimal'] },
            { dimension: 'metric-type Big', values: ['Decimal'] },
          ],
        },
      ],
    }
    const manifest = buildManifest({
      parsedPlan: plan,
      objectsToCreate: { standalone_files: [], strategy_objects: [], iteration_fixture_bindings: [] },
      envBuildIdentity: {}, policy: {}, contractVersion: 2,
    })
    expect(manifest.warnings).toEqual([])
    const masterChecks = manifest.checks.filter((c) => c.coverage_depth === 'master')
    expect(masterChecks).toHaveLength(2)
    expect(masterChecks.map((c) => `${c.dimension}::${c.value}`).sort()).toEqual([
      'metric-type Big::Decimal',
      'metric-type::Big Decimal',
    ])
  })

  it('does not collide two distinct fixture-binding keys when a value contains the space joiner character', () => {
    const plan = {
      scenarios: [
        {
          id: 'scenario-01',
          title: 'Ambiguous space-joined binding key',
          priority: 'P1',
          matrix: [{ surface: 'Library-Report', mode: 'authoring' }],
          iterates: [{ dimension: 'metric-type', values: ['Big Decimal'] }],
        },
      ],
    }
    const objects = {
      standalone_files: [],
      strategy_objects: [],
      iteration_fixture_bindings: [
        // 'scenario-01' + ' ' + 'metric-type' + ' ' + 'Big Decimal' collides with
        // 'scenario-01 metric-type' + ' ' + 'Big' + ' ' + 'Decimal' under a naive
        // space-joined key — the correct binding for scenario-01's own check must win.
        { source_scenario_id: 'scenario-01', dimension: 'metric-type', value: 'Big Decimal', fixture_name: 'FixtureX' },
        { source_scenario_id: 'scenario-01 metric-type', dimension: 'Big', value: 'Decimal', fixture_name: 'FixtureY' },
      ],
    }
    const manifest = buildManifest({ parsedPlan: plan, objectsToCreate: objects, envBuildIdentity: {}, policy: {}, contractVersion: 2 })
    const check = manifest.checks.find((c) => c.dimension === 'metric-type' && c.value === 'Big Decimal')
    expect(check.fixture_name).toBe('FixtureX')
  })
})

// A binding's optional `surface` scopes it to one surface. The same declared member can
// therefore resolve to a report fixture on Library-Report and a dashboard fixture on
// Library-Dashboard-ModernGridViz — the surface-blind key alone cannot express this, and
// without it every dashboard unit inherits a report that is not one of its datasets.
describe('buildManifest — surface-scoped fixture bindings', () => {
  const SURFACE_PLAN = {
    scenarios: [
      {
        id: 'scenario-04',
        title: 'Column-axis metric sort by data type',
        priority: 'P1',
        matrix: [
          { surface: 'Library-Report', mode: 'authoring' },
          { surface: 'Library-Dashboard-ModernGridViz', mode: 'authoring' },
        ],
        iterates: [{ dimension: 'metric-data-type-columns', values: ['Integer'] }],
      },
    ],
  }

  const COVERS = [{ dimension: 'metric-data-type-columns', values: ['Integer'] }]

  function buildWith(bindings) {
    return buildManifest({
      parsedPlan: SURFACE_PLAN,
      objectsToCreate: {
        standalone_files: [],
        strategy_objects: [
          { name: 'RPT_ColMetricAllDataTypes', covers_iterates: COVERS },
          { name: 'DSH_ColMetricAllDataTypes', covers_iterates: COVERS },
        ],
        iteration_fixture_bindings: bindings,
      },
      envBuildIdentity: {},
      policy: {},
      contractVersion: 2,
    })
  }

  const GENERIC = { source_scenario_id: 'scenario-04', dimension: 'metric-data-type-columns', value: 'Integer', fixture_name: 'RPT_ColMetricAllDataTypes' }
  const DASHBOARD_SCOPED = { source_scenario_id: 'scenario-04', dimension: 'metric-data-type-columns', value: 'Integer', surface: 'Library-Dashboard-ModernGridViz', fixture_name: 'DSH_ColMetricAllDataTypes' }

  const fixtureFor = (manifest, surface) =>
    manifest.checks.find((c) => c.unit_id.includes(surface)).fixture_name

  it('resolves a unit to the fixture bound for its own surface', () => {
    const manifest = buildWith([GENERIC, DASHBOARD_SCOPED])
    expect(fixtureFor(manifest, 'Library-Dashboard-ModernGridViz')).toBe('DSH_ColMetricAllDataTypes')
  })

  it('leaves a unit on another surface bound to the surface-blind fixture', () => {
    const manifest = buildWith([GENERIC, DASHBOARD_SCOPED])
    expect(fixtureFor(manifest, 'Library-Report')).toBe('RPT_ColMetricAllDataTypes')
  })

  it('still applies a surface-blind binding to every surface when no scoped binding exists', () => {
    const manifest = buildWith([GENERIC])
    expect(fixtureFor(manifest, 'Library-Report')).toBe('RPT_ColMetricAllDataTypes')
    expect(fixtureFor(manifest, 'Library-Dashboard-ModernGridViz')).toBe('RPT_ColMetricAllDataTypes')
  })

  it('resolves to null for a surface with neither a scoped nor a surface-blind binding', () => {
    const manifest = buildWith([DASHBOARD_SCOPED])
    expect(fixtureFor(manifest, 'Library-Report')).toBeNull()
  })

  it('does not let a surface value collide with an adjacent key field', () => {
    // Guards the same injectivity property as the space-joiner test above, now that
    // `surface` is part of the key tuple.
    const manifest = buildWith([
      GENERIC,
      { source_scenario_id: 'scenario-04', dimension: 'metric-data-type-columns', value: 'Integer', surface: 'Library-Report', fixture_name: 'DSH_ColMetricAllDataTypes' },
    ])
    expect(fixtureFor(manifest, 'Library-Report')).toBe('DSH_ColMetricAllDataTypes')
  })
})

// Fix A3 part 2 (Task 7): schema-2's tagged check union — every existing (iteration)
// check gains `check_kind: 'iteration'`, unchanged otherwise.
describe('buildManifest — tagged check union (Task 7)', () => {
  it('tags every iteration check with check_kind: "iteration"', () => {
    const manifest = build()
    expect(manifest.checks.length).toBeGreaterThan(0)
    expect(manifest.checks.every((c) => c.check_kind === 'iteration')).toBe(true)
  })

  it('buildManifestLegacy NEVER carries check_kind on any check (frozen, untagged shape)', async () => {
    const { buildManifestLegacy } = await import('../../lib/coverage-contract/manifestBuilder.mjs')
    const manifest = buildManifestLegacy({
      parsedPlan: PARSED_PLAN, objectsToCreate: OBJECTS_TO_CREATE,
      envBuildIdentity: {}, policy: {}, contractVersion: 2,
    })
    expect(manifest.checks.every((c) => c.check_kind === undefined)).toBe(true)
    expect(manifest.expected_counts.acceptance_checks).toBeUndefined()
  })
})

// Fix A3 part 2 (Task 7): acceptance-check generation for ZERO-iteration source
// scenarios — one acceptance check per expected-bearing step per browser unit;
// setup-only (empty expected) steps generate no check at all.
describe('buildManifest — acceptance check generation for zero-iteration scenarios (Task 7)', () => {
  // 3 expected-bearing steps + 2 setup-only steps; 2 browser units (Library-Report
  // authoring=master [declared authoring wins], consumption=secondary) + no iterates.
  const ZERO_ITERATION_SCENARIO = {
    id: 'scenario-05',
    title: 'Prompted dossier import',
    priority: 'P1',
    matrix: [
      { surface: 'Library-Report', mode: 'authoring' },
      { surface: 'Library-Report', mode: 'consumption' },
    ],
    iterates: [],
    steps: [
      { action: 'Open the prompted dossier with category filter', expected: 'The prompt panel appears' },
      { action: 'Select "Books" from the category prompt', expected: 'The grid filters to Books rows only' },
      { action: 'Click Run', expected: 'The dossier renders the filtered grid' },
      { action: 'Given a Library report bound to the fixture', expected: '' },
      { action: 'Navigate to the Filters panel', expected: '' },
    ],
  }

  function buildAcceptanceManifest(objectsToCreate = {}) {
    return buildManifest({
      parsedPlan: { scenarios: [ZERO_ITERATION_SCENARIO] },
      objectsToCreate,
      envBuildIdentity: {},
      policy: {},
      contractVersion: 2,
    })
  }

  // The scenario's `consumption` unit is SECONDARY — buildManifestBody's shared,
  // frozen-for-legacy secondary-candidate machinery (buildSecondaryCandidates) always
  // emits ONE representative iteration check per secondary unit as a parity canary, even
  // when the scenario declares zero Iterates members (member falls back to
  // `{ dimension: null, value: null }`). That single extra `check_kind: 'iteration'`
  // check is pre-existing behavior, orthogonal to acceptance-check generation — the
  // assertions below filter to `check_kind === 'acceptance'` so they exercise ONLY what
  // Task 7 adds, and a separate assertion proves the two kinds coexist without conflict.
  function acceptanceChecksFor(manifest, unitId) {
    return manifest.checks.filter((c) => c.unit_id === unitId && c.check_kind === 'acceptance')
  }

  it('emits exactly 3 acceptance checks per browser unit (3 expected-bearing steps, 2 setup-only steps generate none)', () => {
    const manifest = buildAcceptanceManifest()
    const authoringChecks = acceptanceChecksFor(manifest, 'scenario-05--Library-Report--authoring')
    const consumptionChecks = acceptanceChecksFor(manifest, 'scenario-05--Library-Report--consumption')
    expect(authoringChecks).toHaveLength(3)
    expect(consumptionChecks).toHaveLength(3)
  })

  it('coexists with the pre-existing secondary parity-canary iteration check without conflict', () => {
    const manifest = buildAcceptanceManifest()
    const consumptionChecks = manifest.checks.filter((c) => c.unit_id === 'scenario-05--Library-Report--consumption')
    expect(consumptionChecks).toHaveLength(4) // 3 acceptance + 1 pre-existing iteration canary
    expect(consumptionChecks.filter((c) => c.check_kind === 'iteration')).toHaveLength(1)
  })

  it('every acceptance check carries check_kind, action, expected, status_kind:"required", and its unit\'s coverage_depth', () => {
    const manifest = buildAcceptanceManifest()
    const authoringChecks = acceptanceChecksFor(manifest, 'scenario-05--Library-Report--authoring')
    const consumptionChecks = acceptanceChecksFor(manifest, 'scenario-05--Library-Report--consumption')
    for (const check of authoringChecks) {
      expect(check.check_kind).toBe('acceptance')
      expect(check.source_scenario_id).toBe('scenario-05')
      expect(check.status_kind).toBe('required')
      expect(check.coverage_depth).toBe('master')
      expect(check.action.length).toBeGreaterThan(0)
      expect(check.expected.length).toBeGreaterThan(0)
      expect(check.check_id).toMatch(/^[0-9a-f]{64}$/)
    }
    for (const check of consumptionChecks) {
      expect(check.coverage_depth).toBe('secondary')
    }
  })

  it('never emits a check for a setup-only (empty expected) step', () => {
    const manifest = buildAcceptanceManifest()
    expect(manifest.checks.some((c) => c.action === 'Given a Library report bound to the fixture')).toBe(false)
    expect(manifest.checks.some((c) => c.action === 'Navigate to the Filters panel')).toBe(false)
  })

  it('gives the same (action, expected) pair on two different units two DIFFERENT check_ids', () => {
    const manifest = buildAcceptanceManifest()
    const authoringOpen = manifest.checks.find((c) => c.unit_id === 'scenario-05--Library-Report--authoring' && c.action === 'Click Run')
    const consumptionOpen = manifest.checks.find((c) => c.unit_id === 'scenario-05--Library-Report--consumption' && c.action === 'Click Run')
    expect(authoringOpen.check_id).not.toBe(consumptionOpen.check_id)
  })

  it('rolls acceptance checks into expected_counts.checks and the new acceptance_checks field', () => {
    const manifest = buildAcceptanceManifest()
    // 6 acceptance checks (3 per unit x 2 units) + 1 pre-existing secondary parity canary.
    expect(manifest.expected_counts.acceptance_checks).toBe(6)
    expect(manifest.expected_counts.checks).toBe(7)
  })

  it('a scenario declaring Iterates gets iteration checks only — never acceptance checks, even with expected-bearing steps', () => {
    const manifest = buildManifest({
      parsedPlan: {
        scenarios: [{
          ...ZERO_ITERATION_SCENARIO,
          id: 'scenario-06',
          matrix: [{ surface: 'Library-Report', mode: 'authoring' }],
          iterates: [{ dimension: 'metric-data-type', values: ['Date'] }],
        }],
      },
      objectsToCreate: {},
      envBuildIdentity: {}, policy: {}, contractVersion: 2,
    })
    expect(manifest.checks.every((c) => c.check_kind === 'iteration')).toBe(true)
    expect(manifest.expected_counts.acceptance_checks).toBe(0)
  })

  it('resolves fixture_name from an explicit acceptance_fixture_bindings entry, and null when unbound (both legal)', () => {
    const bound = buildAcceptanceManifest({
      acceptance_fixture_bindings: [{ source_scenario_id: 'scenario-05', fixture_name: 'QA-Prompted-Dossier' }],
    })
    const boundAcceptanceChecks = bound.checks.filter((c) => c.check_kind === 'acceptance')
    expect(boundAcceptanceChecks.length).toBeGreaterThan(0)
    expect(boundAcceptanceChecks.every((c) => c.fixture_name === 'QA-Prompted-Dossier')).toBe(true)

    const unbound = buildAcceptanceManifest()
    expect(unbound.checks.filter((c) => c.check_kind === 'acceptance').every((c) => c.fixture_name === null)).toBe(true)
  })

  it('a surface-scoped acceptance binding wins over the surface-blind fallback for its own surface only', () => {
    const manifest = buildAcceptanceManifest({
      acceptance_fixture_bindings: [
        { source_scenario_id: 'scenario-05', fixture_name: 'QA-Blind-Fixture' },
        { source_scenario_id: 'scenario-05', surface: 'Library-Report', fixture_name: 'QA-Scoped-Fixture' },
      ],
    })
    // Both units share the SAME surface ('Library-Report') here — the scoped binding
    // wins for every check on that surface, leaving nothing resolved by the blind one.
    const acceptanceChecks = manifest.checks.filter((c) => c.check_kind === 'acceptance')
    expect(acceptanceChecks.length).toBeGreaterThan(0)
    expect(acceptanceChecks.every((c) => c.fixture_name === 'QA-Scoped-Fixture')).toBe(true)
  })

  it('never infers a fixture identity from anything but an explicit binding — no bindings at all means every check is unbound', () => {
    const manifest = buildAcceptanceManifest({ standalone_files: [{ name: 'QA-Prompted-Dossier' }] })
    expect(manifest.checks.filter((c) => c.check_kind === 'acceptance').every((c) => c.fixture_name === null)).toBe(true)
  })

  // Two identical (action, expected) steps declared once each within the SAME scenario
  // collapse to a single check per unit, plus a duplicate_acceptance_step warning —
  // mirrors collectMembers' duplicate_declaration pattern for Iterates members.
  it('collapses two identical steps in one scenario to ONE check per unit, plus a duplicate_acceptance_step warning', () => {
    const scenario = {
      id: 'scenario-07',
      title: 'Duplicate step scenario',
      priority: 'P1',
      matrix: [{ surface: 'Library-Report', mode: 'authoring' }],
      iterates: [],
      steps: [
        { action: 'Open the dossier', expected: 'It opens' },
        { action: 'Open the dossier', expected: 'It opens' }, // exact duplicate
        { action: 'Click Export', expected: 'A file downloads' },
      ],
    }
    const manifest = buildManifest({
      parsedPlan: { scenarios: [scenario] }, objectsToCreate: {}, envBuildIdentity: {}, policy: {}, contractVersion: 2,
    })
    expect(manifest.checks).toHaveLength(2)
    expect(manifest.checks.map((c) => c.action).sort()).toEqual(['Click Export', 'Open the dossier'])
    expect(manifest.warnings).toEqual([
      { kind: 'duplicate_acceptance_step', source_scenario_id: 'scenario-07', action: 'Open the dossier', expected: 'It opens' },
    ])
  })

  it('does not mutate its inputs', () => {
    const objects = { acceptance_fixture_bindings: [{ source_scenario_id: 'scenario-05', fixture_name: 'QA-Prompted-Dossier' }] }
    const objectsCopy = JSON.parse(JSON.stringify(objects))
    const planCopy = JSON.parse(JSON.stringify({ scenarios: [ZERO_ITERATION_SCENARIO] }))
    buildAcceptanceManifest(objects)
    expect(objects).toEqual(objectsCopy)
    expect(ZERO_ITERATION_SCENARIO).toEqual(planCopy.scenarios[0])
  })
})
