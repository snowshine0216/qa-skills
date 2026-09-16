// S2.2: exclusive clone planning — alias shape, owners, missing-base skip,
// forced-shared mutators. Imports exclusiveClones.mjs which does not exist yet (RED).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { cloneAlias, planExclusiveClones, surfaceSlug } from '../../lib/object-provisioning/exclusiveClones.mjs'

const FIXTURE_DIR = new URL('../fixtures/bcin9446-shared-fixture/', import.meta.url)
const readFixture = (name) => JSON.parse(readFileSync(new URL(name, FIXTURE_DIR), 'utf8'))

const PER_BASE_COUNTS = {
  RPT_NormalObjectPrompt: 22,
  RPT_TemplatePrompt: 4,
  RPT_SqlView: 3,
  RPT_FlatGrid: 2,
  RPT_Static: 1,
  RPT_NotInUserLibrary: 1,
}

const mutateScenario = (id, extras = {}) => ({
  id,
  steps: [{ action: 'Save the report', expected: 'stays saved' }],
  ...extras,
})

const readScenario = (id) => ({
  id,
  steps: [{ action: 'Open the report', expected: 'grid renders' }],
})

function aggregateOf({ objects = [], iteration = [], acceptance = [], files = [] } = {}) {
  return {
    strategy_objects: objects.map((entry) => (typeof entry === 'string' ? { name: entry } : entry)),
    standalone_files: files,
    iteration_fixture_bindings: iteration,
    acceptance_fixture_bindings: acceptance,
  }
}

function countByBase(clones) {
  return clones.reduce((counts, clone) => ({
    ...counts,
    [clone.base]: (counts[clone.base] ?? 0) + 1,
  }), {})
}

describe('cloneAlias', () => {
  it('cloneAlias is base__xNN and gains a surface slug only for multi-surface same-base owners', () => {
    expect(cloneAlias({ baseAlias: 'RPT_NormalObjectPrompt', scenarioId: 'scenario-36', surface: null }))
      .toBe('RPT_NormalObjectPrompt__x36')
    expect(cloneAlias({ baseAlias: 'RPT_NormalObjectPrompt', scenarioId: 'scenario-01', surface: null }))
      .toBe('RPT_NormalObjectPrompt__x01')
    expect(cloneAlias({ baseAlias: 'RPT_X', scenarioId: 'scenario-1' })).toBe('RPT_X__x01')
    expect(surfaceSlug('Library-Report')).toBe('library-report')
    expect(cloneAlias({
      baseAlias: 'RPT_NormalObjectPrompt',
      scenarioId: 'scenario-36',
      surface: 'Library-Report',
    })).toBe('RPT_NormalObjectPrompt__x36-library-report')

    const multiSurface = planExclusiveClones({
      scenarios: [mutateScenario('scenario-36')],
      aggregate: aggregateOf({
        objects: ['RPT_X'],
        iteration: [
          {
            fixture_name: 'RPT_X',
            source_scenario_id: 'scenario-36',
            surface: 'Library-Report',
            dimension: 'd',
            value: 'v',
          },
          {
            fixture_name: 'RPT_X',
            source_scenario_id: 'scenario-36',
            surface: 'Library-Dashboard',
            dimension: 'd',
            value: 'v',
          },
        ],
      }),
    })
    expect(multiSurface.clones.map((clone) => clone.alias).sort()).toEqual([
      'RPT_X__x36-library-dashboard',
      'RPT_X__x36-library-report',
    ])
    for (const alias of [
      'RPT_NormalObjectPrompt__x36',
      'RPT_NormalObjectPrompt__x01',
      'RPT_X__x36-library-report',
    ]) {
      expect(alias).toMatch(/^[A-Za-z0-9_-]+$/)
    }
  })
})

describe('planExclusiveClones', () => {
  it('planExclusiveClones over the bcin9446 fixture yields 33 clones with the known per-base counts and no warnings', () => {
    const scenarios = readFixture('scenarios.json')
    const aggregate = readFixture('objects_aggregate.json')
    const before = structuredClone({ scenarios, aggregate })
    const plan = planExclusiveClones({ scenarios, aggregate })

    expect(plan.clones).toHaveLength(33)
    expect(countByBase(plan.clones)).toEqual(PER_BASE_COUNTS)
    expect(plan.warnings).toEqual([])
    expect(plan.clones[0]).toMatchObject({
      alias: 'RPT_NormalObjectPrompt__x01',
      base: 'RPT_NormalObjectPrompt',
      scenario_id: 'scenario-01',
      surface: null,
      isolation_source: 'derived',
    })
    expect([...new Set(plan.clones.map((clone) => clone.base))]).toEqual([
      'RPT_NormalObjectPrompt',
      'RPT_TemplatePrompt',
      'RPT_Static',
      'RPT_FlatGrid',
      'RPT_SqlView',
      'RPT_NotInUserLibrary',
    ])
    expect(plan.clones.at(-1)).toMatchObject({
      alias: 'RPT_NotInUserLibrary__x39',
      base: 'RPT_NotInUserLibrary',
      scenario_id: 'scenario-39',
    })
    expect(scenarios).toEqual(before.scenarios)
    expect(aggregate).toEqual(before.aggregate)
  })

  it('planExclusiveClones gives plain __xNN aliases for a scenario whose surface-null and surface-scoped bindings hit different bases', () => {
    const plan = planExclusiveClones({
      scenarios: [mutateScenario('scenario-01')],
      aggregate: aggregateOf({
        objects: ['RPT_A', 'RPT_B'],
        acceptance: [
          { fixture_name: 'RPT_A', source_scenario_id: 'scenario-01' },
          { fixture_name: 'RPT_B', source_scenario_id: 'scenario-01', surface: 'Library-Dashboard' },
        ],
      }),
    })
    expect(plan.clones).toHaveLength(2)
    expect(plan.clones.map((clone) => clone.alias).sort()).toEqual(['RPT_A__x01', 'RPT_B__x01'])
    expect(plan.clones.every((clone) => !clone.alias.includes('library'))).toBe(true)
  })

  it('planExclusiveClones skips a binding whose base is absent with CLONE_BASE_MISSING', () => {
    const plan = planExclusiveClones({
      scenarios: [mutateScenario('scenario-36'), mutateScenario('scenario-01')],
      aggregate: aggregateOf({
        objects: ['RPT_Present'],
        acceptance: [
          { fixture_name: 'RPT_Missing', source_scenario_id: 'scenario-36' },
          { fixture_name: 'RPT_Present', source_scenario_id: 'scenario-01' },
        ],
      }),
    })
    expect(plan.clones.map((clone) => clone.alias)).toEqual(['RPT_Present__x01'])
    expect(plan.warnings).toEqual([expect.objectContaining({
      code: 'CLONE_BASE_MISSING',
      alias: 'RPT_Missing',
      scenario_id: 'scenario-36',
    })])
  })

  it('planExclusiveClones counts a mutating scenario declared shared under forced_shared_mutators and mints nothing for it', () => {
    const plan = planExclusiveClones({
      scenarios: [
        mutateScenario('scenario-36', { fixture_isolation: 'shared' }),
        readScenario('scenario-02'),
      ],
      aggregate: aggregateOf({
        objects: ['RPT_SharedMutator'],
        acceptance: [
          { fixture_name: 'RPT_SharedMutator', source_scenario_id: 'scenario-36' },
          { fixture_name: 'RPT_SharedMutator', source_scenario_id: 'scenario-02' },
        ],
      }),
    })
    expect(plan.clones).toEqual([])
    const row = plan.bases.find((base) => base.alias === 'RPT_SharedMutator')
    expect(row).toMatchObject({
      alias: 'RPT_SharedMutator',
      clone_count: 0,
      forced_shared_mutators: ['scenario-36'],
    })
    expect(row.shared_reader_count).toBeGreaterThanOrEqual(1)
  })
})
