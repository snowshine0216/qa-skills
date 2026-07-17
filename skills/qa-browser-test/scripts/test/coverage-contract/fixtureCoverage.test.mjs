import { describe, it, expect } from 'vitest'
import { validateFixtureCoverage } from '../../lib/coverage-contract/fixtureCoverage.mjs'
// The gate and the manifest builder must agree on what "covered" means — the invariant test
// below asserts that coupling directly rather than trusting the two to stay in sync.
import { buildManifest } from '../../lib/coverage-contract/manifestBuilder.mjs'

// Pure fixtures: a single scenario declaring a 3-member Iterates dimension, and a
// single strategy object whose covers_iterates[] + bindings claim all three members.
const PARSED_PLAN = {
  scenarios: [
    {
      id: 'scenario-01',
      iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String', 'Char'] }],
    },
  ],
}

function objectsToCreateWithBindings(bindings) {
  return {
    standalone_files: [],
    strategy_objects: [
      {
        name: 'QA-MetricType-Report',
        object_type: 'report',
        covers_iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String', 'Char'] }],
      },
    ],
    iteration_fixture_bindings: bindings,
  }
}

const FULL_BINDINGS = [
  { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report' },
  { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'String', fixture_name: 'QA-MetricType-Report' },
  { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Char', fixture_name: 'QA-MetricType-Report' },
]

describe('validateFixtureCoverage', () => {
  it('is ok with empty missing/dangling when every declared member has a valid binding', () => {
    const result = validateFixtureCoverage(PARSED_PLAN, objectsToCreateWithBindings(FULL_BINDINGS))
    expect(result).toEqual({ ok: true, missing: [], dangling: [] })
  })

  it('reports a missing member when its binding is absent entirely', () => {
    const partialBindings = FULL_BINDINGS.filter((b) => b.value !== 'Char')
    const result = validateFixtureCoverage(PARSED_PLAN, objectsToCreateWithBindings(partialBindings))
    expect(result.ok).toBe(false)
    expect(result.missing).toEqual([{ source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Char' }])
    expect(result.dangling).toEqual([])
  })

  it('reports a dangling entry when a binding names a fixture that does not exist', () => {
    const danglingBindings = FULL_BINDINGS.map((b) =>
      b.value === 'Char' ? { ...b, fixture_name: 'QA-Ghost-Fixture' } : b,
    )
    const result = validateFixtureCoverage(PARSED_PLAN, objectsToCreateWithBindings(danglingBindings))
    expect(result.ok).toBe(false)
    expect(result.dangling).toEqual([
      { binding: danglingBindings.find((b) => b.value === 'Char'), reason: expect.stringContaining('QA-Ghost-Fixture') },
    ])
    // A binding that points nowhere leaves the declared value effectively unbound —
    // the completeness gate must still surface it as missing.
    expect(result.missing).toEqual([{ source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Char' }])
  })

  it('reports a dangling entry when the named fixture exists but does not advertise the exact (dimension, value)', () => {
    const objects = objectsToCreateWithBindings(FULL_BINDINGS)
    // Fixture stops advertising 'Char' coverage even though a binding still claims it.
    objects.strategy_objects[0].covers_iterates = [{ dimension: 'metric-data-type', values: ['Date', 'String'] }]
    const result = validateFixtureCoverage(PARSED_PLAN, objects)
    expect(result.ok).toBe(false)
    expect(result.dangling).toHaveLength(1)
    expect(result.dangling[0].binding.value).toBe('Char')
    expect(result.missing).toEqual([{ source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Char' }])
  })

  it('does no fuzzy matching — a differently-cased value is not a match', () => {
    const objects = objectsToCreateWithBindings(FULL_BINDINGS)
    objects.strategy_objects[0].covers_iterates = [{ dimension: 'metric-data-type', values: ['Date', 'String', 'char'] }]
    const result = validateFixtureCoverage(PARSED_PLAN, objects)
    expect(result.ok).toBe(false)
    expect(result.missing).toEqual([{ source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Char' }])
  })

  it('allows one fixture to cover many values across scenarios (many-to-one)', () => {
    const multiScenarioPlan = {
      scenarios: [
        { id: 'scenario-01', iterates: [{ dimension: 'metric-data-type', values: ['Date'] }] },
        { id: 'scenario-02', iterates: [{ dimension: 'metric-data-type', values: ['String'] }] },
      ],
    }
    const objects = {
      standalone_files: [],
      strategy_objects: [
        { name: 'QA-Shared-Fixture', object_type: 'report', covers_iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String'] }] },
      ],
      iteration_fixture_bindings: [
        { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-Shared-Fixture' },
        { source_scenario_id: 'scenario-02', dimension: 'metric-data-type', value: 'String', fixture_name: 'QA-Shared-Fixture' },
      ],
    }
    const result = validateFixtureCoverage(multiScenarioPlan, objects)
    expect(result).toEqual({ ok: true, missing: [], dangling: [] })
  })

  it('handles a plan with no iterates declarations as trivially ok', () => {
    const plan = { scenarios: [{ id: 'scenario-01', iterates: [] }] }
    const objects = { standalone_files: [], strategy_objects: [], iteration_fixture_bindings: [] }
    expect(validateFixtureCoverage(plan, objects)).toEqual({ ok: true, missing: [], dangling: [] })
  })

  it('reports a dangling duplicate_binding entry when a declared member has two valid bindings to two different fixtures', () => {
    const plan = {
      scenarios: [
        { id: 'scenario-01', iterates: [{ dimension: 'metric-data-type', values: ['Date'] }] },
      ],
    }
    const objects = {
      standalone_files: [],
      strategy_objects: [
        { name: 'QA-Seed-Fixture', object_type: 'report', covers_iterates: [{ dimension: 'metric-data-type', values: ['Date'] }] },
        { name: 'QA-Audit-Fixture', object_type: 'report', covers_iterates: [{ dimension: 'metric-data-type', values: ['Date'] }] },
      ],
      iteration_fixture_bindings: [
        { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-Seed-Fixture' },
        { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-Audit-Fixture' },
      ],
    }
    const result = validateFixtureCoverage(plan, objects)
    expect(result.ok).toBe(false)
    expect(result.dangling).toHaveLength(1)
    expect(result.dangling[0].reason).toContain('duplicate_binding')
    expect(result.dangling[0].reason).toContain('QA-Seed-Fixture')
    expect(result.dangling[0].reason).toContain('QA-Audit-Fixture')
  })

  it('does not collide two distinct members whose values contain spaces (unambiguous member key)', () => {
    // (dimension="metric-type", value="Big Decimal") and (dimension="metric-type Big", value="Decimal")
    // would collapse onto the same space-joined string key; each must be validated independently.
    const plan = {
      scenarios: [
        {
          id: 'scenario-01',
          iterates: [
            { dimension: 'metric-type', values: ['Big Decimal'] },
            { dimension: 'metric-type Big', values: ['Decimal'] },
          ],
        },
      ],
    }
    const objects = {
      standalone_files: [],
      strategy_objects: [
        { name: 'QA-Fixture-A', object_type: 'report', covers_iterates: [{ dimension: 'metric-type', values: ['Big Decimal'] }] },
        // QA-Fixture-B intentionally does NOT cover ('metric-type Big', 'Decimal') — it must
        // surface as missing rather than being masked by the sibling member's valid binding.
      ],
      iteration_fixture_bindings: [
        { source_scenario_id: 'scenario-01', dimension: 'metric-type', value: 'Big Decimal', fixture_name: 'QA-Fixture-A' },
      ],
    }
    const result = validateFixtureCoverage(plan, objects)
    expect(result.ok).toBe(false)
    expect(result.missing).toEqual([
      { source_scenario_id: 'scenario-01', dimension: 'metric-type Big', value: 'Decimal' },
    ])
  })
})

// "Exactly one binding per member" (ADR 0024 decision 3 / plan D3) is scoped per SURFACE
// once bindings carry an optional `surface`: a surface-blind binding and a surface-scoped
// one describe different units, so they are not in conflict. Without this, the very
// binding pair that fixes dashboard coverage trips duplicate_binding and throws the run.
describe('validateFixtureCoverage — surface-scoped bindings', () => {
  const PLAN = {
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
  const OBJECTS = (bindings) => ({
    standalone_files: [],
    strategy_objects: [
      { name: 'RPT_ColMetricAllDataTypes', object_type: 'report', covers_iterates: COVERS },
      { name: 'DSH_ColMetricAllDataTypes', object_type: 'dashboard', covers_iterates: COVERS },
    ],
    iteration_fixture_bindings: bindings,
  })
  const GENERIC = { source_scenario_id: 'scenario-04', dimension: 'metric-data-type-columns', value: 'Integer', fixture_name: 'RPT_ColMetricAllDataTypes' }
  const DASHBOARD_SCOPED = { source_scenario_id: 'scenario-04', dimension: 'metric-data-type-columns', value: 'Integer', surface: 'Library-Dashboard-ModernGridViz', fixture_name: 'DSH_ColMetricAllDataTypes' }

  it('accepts a surface-blind binding alongside a surface-scoped one for the same member', () => {
    const result = validateFixtureCoverage(PLAN, OBJECTS([GENERIC, DASHBOARD_SCOPED]))
    expect(result.dangling).toEqual([])
    expect(result.ok).toBe(true)
  })

  it('still rejects two bindings that share BOTH the member and the surface', () => {
    const conflicting = { ...DASHBOARD_SCOPED, fixture_name: 'RPT_ColMetricAllDataTypes' }
    const result = validateFixtureCoverage(PLAN, OBJECTS([DASHBOARD_SCOPED, conflicting]))
    expect(result.ok).toBe(false)
    expect(result.dangling.map((d) => d.reason).join(' ')).toContain('duplicate_binding')
  })

  it('still rejects two surface-blind bindings for the same member', () => {
    const conflicting = { ...GENERIC, fixture_name: 'DSH_ColMetricAllDataTypes' }
    const result = validateFixtureCoverage(PLAN, OBJECTS([GENERIC, conflicting]))
    expect(result.ok).toBe(false)
    expect(result.dangling.map((d) => d.reason).join(' ')).toContain('duplicate_binding')
  })

  it('still flags a surface-scoped binding whose fixture does not advertise the value', () => {
    const notAdvertised = { ...DASHBOARD_SCOPED, value: 'Double' }
    const result = validateFixtureCoverage(PLAN, OBJECTS([GENERIC, notAdvertised]))
    expect(result.ok).toBe(false)
    expect(result.dangling.map((d) => d.reason).join(' ')).toContain('does not advertise coverage')
  })

  // THE LOAD-BEARING INVARIANT: `ok === true` must mean every check buildManifest emits
  // carries a fixture. Resolution is per-surface, so completeness must be too — otherwise a
  // scoped-only binding satisfies the gate while units on every OTHER surface resolve to
  // `fixture_name: null`. Nothing downstream hard-fails on null (testPlanBuilder renders it
  // as "(none)"), so the executor would get a REQUIRED check naming no fixture and improvise
  // — the false-coverage class this contract exists to prevent.
  it('reports a member as missing when only a surface-scoped binding exists and another surface is left unbound', () => {
    const result = validateFixtureCoverage(PLAN, OBJECTS([DASHBOARD_SCOPED]))
    expect(result.ok).toBe(false)
    expect(result.missing).toEqual([
      { source_scenario_id: 'scenario-04', dimension: 'metric-data-type-columns', value: 'Integer' },
    ])
  })

  it('holds the invariant: ok === true implies every master check resolves a non-null fixture', () => {
    const objects = OBJECTS([GENERIC, DASHBOARD_SCOPED])
    expect(validateFixtureCoverage(PLAN, objects).ok).toBe(true)
    const manifest = buildManifest({ parsedPlan: PLAN, objectsToCreate: objects, envBuildIdentity: {}, policy: {}, contractVersion: 2 })
    const unbound = manifest.checks.filter((c) => c.fixture_name == null)
    expect(unbound).toEqual([])
  })

  // A `surface` that names no execution surface of its scenario is inert: it silently
  // degrades to the surface-blind fallback, binding a REPORT fixture to a dashboard unit —
  // exactly the failure the surface field exists to prevent. A typo must fail loudly.
  it('flags a binding whose surface matches no execution surface of its scenario', () => {
    const typo = { ...DASHBOARD_SCOPED, surface: 'Library-Dashboard' } // real registry name, not in this matrix
    const result = validateFixtureCoverage(PLAN, OBJECTS([GENERIC, typo]))
    expect(result.ok).toBe(false)
    expect(result.dangling.map((d) => d.reason).join(' ')).toMatch(/surface/i)
  })

  it('flags an empty-string surface rather than leaving the binding silently dead', () => {
    const blank = { ...DASHBOARD_SCOPED, surface: '' }
    const result = validateFixtureCoverage(PLAN, OBJECTS([GENERIC, blank]))
    expect(result.ok).toBe(false)
    expect(result.dangling.map((d) => d.reason).join(' ')).toMatch(/surface/i)
  })

  it('does not require a fixture for a non-browser (manual) surface, which carries no checks', () => {
    const planWithManual = {
      scenarios: [{
        ...PLAN.scenarios[0],
        matrix: [...PLAN.scenarios[0].matrix, { surface: 'Workstation-Report', mode: 'authoring' }],
      }],
    }
    // GENERIC + DASHBOARD_SCOPED cover the two browser surfaces; Workstation is manual.
    expect(validateFixtureCoverage(planWithManual, OBJECTS([GENERIC, DASHBOARD_SCOPED])).ok).toBe(true)
  })
})
