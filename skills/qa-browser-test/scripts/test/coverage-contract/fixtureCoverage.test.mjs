import { describe, it, expect } from 'vitest'
import { validateFixtureCoverage } from '../../lib/coverage-contract/fixtureCoverage.mjs'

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
