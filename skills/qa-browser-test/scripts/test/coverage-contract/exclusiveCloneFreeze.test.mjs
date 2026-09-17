// S2.2 freeze proof (OD-1): clones are minted by rewriting objects_to_create
// bindings, then the UNCHANGED buildManifest consumes the rewritten aggregate.
// Do not edit manifestBuilder / fixtureGroups / frozen_manifest_legacy.json.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { applyExclusiveClones } from '../../lib/object-provisioning/exclusiveCloneApply.mjs'
import { cloneAlias } from '../../lib/object-provisioning/exclusiveClones.mjs'
import { deriveAccessMode } from '../../lib/object-provisioning/accessMode.mjs'
import { buildManifest } from '../../lib/coverage-contract/manifestBuilder.mjs'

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

const CLONE_GROUP_FIXTURES = [
  'RPT_NormalObjectPrompt__x36',
  'RPT_NormalObjectPrompt__x37',
  'RPT_NormalObjectPrompt__x38',
  'RPT_NormalObjectPrompt__x40',
]

describe('exclusive clone freeze', () => {
  it('applying exclusive clones to the bcin9446 aggregate leaves units untouched and removes every shared mutated fixture from the frozen manifest', () => {
    const scenarios = readFixture('scenarios.json')
    const aggregate = readFixture('objects_aggregate.json')
    const before = buildManifest({ parsedPlan: { scenarios }, objectsToCreate: aggregate })
    const { aggregate: applied, plan } = applyExclusiveClones({
      aggregate,
      scenarios,
      buildCreationSteps: () => 'stub',
    })
    const after = buildManifest({ parsedPlan: { scenarios }, objectsToCreate: applied })

    expect(after.execution_units).toEqual(before.execution_units)
    expect(after.expected_counts).toEqual(before.expected_counts)
    expect(after.checks).toHaveLength(245)

    const cloneAliases = [...new Set(
      after.checks.map((check) => check.fixture_name).filter((name) => typeof name === 'string' && name.includes('__x')),
    )]
    expect(cloneAliases).toHaveLength(33)
    for (const alias of cloneAliases) expect(alias).toMatch(/__x\d{2}$/)

    const scenariosById = new Map(scenarios.map((scenario) => [scenario.id, scenario]))
    const boundScenarios = after.checks.reduce((acc, check) => {
      const fixture = check.fixture_name
      const ids = acc.get(fixture) ?? new Set()
      ids.add(check.source_scenario_id)
      acc.set(fixture, ids)
      return acc
    }, new Map())
    for (const [fixture, ids] of boundScenarios) {
      if (fixture == null || ids.size === 1) continue
      const anyMutate = [...ids].some((id) => deriveAccessMode({ scenario: scenariosById.get(id) }) === 'mutate')
      expect(anyMutate, `shared mutated fixture ${fixture}`).toBe(false)
    }

    expect(new Set(after.checks.map((check) => check.fixture_name)).size).toBe(56)
    expect(after.fixture_groups).toHaveLength(5)
    const cloneGroups = after.fixture_groups.filter((group) => /__x/.test(group.fixture ?? ''))
    expect(cloneGroups).toHaveLength(4)
    for (const group of cloneGroups) {
      expect(group.requiredCheckIds).toHaveLength(1)
      expect(group.conditionalCheckIds).toHaveLength(0)
      expect(CLONE_GROUP_FIXTURES).toContain(group.fixture)
    }

    expect(plan.clones).toHaveLength(33)
    const perBase = plan.clones.reduce((counts, clone) => ({
      ...counts,
      [clone.base]: (counts[clone.base] ?? 0) + 1,
    }), {})
    expect(perBase).toEqual(PER_BASE_COUNTS)

    const originalCount = aggregate.strategy_objects.length
    const clones = applied.strategy_objects.filter((entry) => entry.source === 'clone')
    expect(applied.strategy_objects).toHaveLength(originalCount + 33)
    expect(clones).toHaveLength(33)
    for (const clone of clones) {
      expect(clone.source).toBe('clone')
      expect(clone.clone_of).toBeTruthy()
      expect(clone.name).toBe(cloneAlias({
        baseAlias: clone.clone_of,
        scenarioId: clone.clone_owner.scenario_id,
        surface: clone.clone_owner.surface,
      }))
      expect(clone.status).toBe('pending')
      expect(clone.depends_on).toEqual([clone.clone_of])
      expect(clone.physical_base).toBe(clone.name)
      expect(clone.aliases).toEqual([])
    }
  })
})
