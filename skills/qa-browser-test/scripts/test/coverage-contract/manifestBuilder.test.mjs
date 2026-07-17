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
      source_scenarios: 0, browser_units: 0, unsupported_units: 0, master_units: 0, secondary_units: 0, checks: 0,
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
