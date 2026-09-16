// S2.2: mint clone entries and rewrite exclusive bindings. Does not mutate
// the input aggregate; base strategy_objects stay reference-equal.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { applyExclusiveClones } from '../../lib/object-provisioning/exclusiveCloneApply.mjs'
import { cloneAlias } from '../../lib/object-provisioning/exclusiveClones.mjs'

const FIXTURE_DIR = new URL('../fixtures/bcin9446-shared-fixture/', import.meta.url)
const readFixture = (name) => JSON.parse(readFileSync(new URL(name, FIXTURE_DIR), 'utf8'))

const stubSteps = () => 'stub'

function loadCorpus() {
  return {
    aggregate: readFixture('objects_aggregate.json'),
    scenarios: readFixture('scenarios.json'),
  }
}

function changedNames(before, after) {
  return after
    .map((binding, index) => ({ before: before[index], after: binding }))
    .filter(({ before, after }) => before.fixture_name !== after.fixture_name)
}

describe('applyExclusiveClones', () => {
  it('applyExclusiveClones appends 33 clone entries, rewrites 65 bindings (36 iteration + 29 acceptance) and leaves base entries reference-equal', () => {
    const { aggregate, scenarios } = loadCorpus()
    const original = aggregate
    const snapshot = structuredClone(aggregate)
    const { aggregate: applied, plan, changes } = applyExclusiveClones({
      aggregate,
      scenarios,
      buildCreationSteps: stubSteps,
    })

    expect(plan.clones).toHaveLength(33)
    expect(changes.minted).toHaveLength(33)
    expect(changes.rewritten_bindings).toBe(65)
    expect(applied.strategy_objects).toHaveLength(original.strategy_objects.length + 33)

    original.strategy_objects.forEach((entry, index) => {
      expect(applied.strategy_objects[index]).toBe(entry)
    })

    const clones = applied.strategy_objects.slice(original.strategy_objects.length)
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
      expect(clone.created).toBe(false)
      expect(clone.reused_from_inventory).toBe(false)
      expect(clone.depends_on).toEqual([clone.clone_of])
      expect(clone.physical_base).toBe(clone.name)
      expect(clone.aliases).toEqual([])
      expect(clone.creation_steps).toBe('stub')
      expect(clone.kind).toBe('strategy_object')
    }

    const iterationChanged = changedNames(original.iteration_fixture_bindings, applied.iteration_fixture_bindings)
    const acceptanceChanged = changedNames(original.acceptance_fixture_bindings, applied.acceptance_fixture_bindings)
    expect(iterationChanged).toHaveLength(36)
    expect(acceptanceChanged).toHaveLength(29)
    for (const { before, after } of [...iterationChanged, ...acceptanceChanged]) {
      expect({ ...after, fixture_name: before.fixture_name }).toEqual(before)
      expect(after).not.toBe(before)
    }

    expect(aggregate).toEqual(snapshot)
    expect(applied).not.toBe(aggregate)
  })

  it('applyExclusiveClones is idempotent over its own output and returns the input reference-equal when there are no owners', () => {
    const { aggregate, scenarios } = loadCorpus()
    const first = applyExclusiveClones({
      aggregate,
      scenarios,
      buildCreationSteps: stubSteps,
    })
    const stamped = {
      ...first.aggregate,
      strategy_objects: first.aggregate.strategy_objects.map((entry) => (
        entry.source === 'clone' && entry.name === 'RPT_NormalObjectPrompt__x36'
          ? { ...entry, status: 'created' }
          : entry
      )),
    }
    const second = applyExclusiveClones({
      aggregate: stamped,
      scenarios,
      buildCreationSteps: stubSteps,
    })
    expect(second.changes.minted).toEqual([])
    expect(second.changes.rewritten_bindings).toBe(0)
    expect(second.changes.reused).toHaveLength(33)
    expect([...second.changes.reused].sort()).toEqual([...first.changes.minted].sort())
    expect(second.plan.clones).toEqual([])
    expect(second.aggregate).toEqual(stamped)
    expect(second.aggregate.strategy_objects.find((entry) => entry.name === 'RPT_NormalObjectPrompt__x36').status)
      .toBe('created')

    const idleAggregate = {
      strategy_objects: [{ name: 'RPT_Idle' }],
      standalone_files: [],
      iteration_fixture_bindings: [],
      acceptance_fixture_bindings: [],
    }
    const idleScenarios = [{
      id: 'scenario-01',
      steps: [{ action: 'Open the report', expected: 'grid renders' }],
    }]
    const idle = applyExclusiveClones({
      aggregate: idleAggregate,
      scenarios: idleScenarios,
      buildCreationSteps: stubSteps,
    })
    expect(idle.aggregate).toBe(idleAggregate)
    expect(idle.changes).toEqual({ minted: [], reused: [], rewritten_bindings: 0 })
    expect(idle.plan.clones).toEqual([])
  })
})
