import { describe, it, expect } from 'vitest'
import { buildTypedDependencies, assertAcyclic } from '../../lib/coverage-contract/typedDependencies.mjs'

describe('buildTypedDependencies', () => {
  it('one requires_artifact edge from an authoring unit to a consumption unit of the same fixture chain', () => {
    const units = [
      { unitId: 'scenario-01--Library-Report--authoring', sourceScenarioId: 'scenario-01', mode: 'authoring', kind: 'browser' },
      { unitId: 'scenario-01--Library-Report--consumption', sourceScenarioId: 'scenario-01', mode: 'consumption', kind: 'browser' },
    ]
    const deps = buildTypedDependencies(units)
    expect(deps).toEqual([{
      from: 'scenario-01--Library-Report--authoring',
      to: 'scenario-01--Library-Report--consumption',
      type: 'requires_artifact',
    }])
  })

  it('excludes unsupported units from the dependency graph', () => {
    const units = [
      { unitId: 'scenario-01--Library-Report--authoring', sourceScenarioId: 'scenario-01', mode: 'authoring', kind: 'browser' },
      { unitId: 'scenario-01--Workstation-Report--authoring', sourceScenarioId: 'scenario-01', mode: 'authoring', kind: 'unsupported' },
      { unitId: 'scenario-01--Library-Report--consumption', sourceScenarioId: 'scenario-01', mode: 'consumption', kind: 'browser' },
    ]
    const deps = buildTypedDependencies(units)
    expect(deps).toHaveLength(1)
    expect(deps[0].from).toBe('scenario-01--Library-Report--authoring')
  })

  it('produces no edges when a scenario has only one mode', () => {
    const units = [
      { unitId: 'scenario-02--Library-Report--consumption', sourceScenarioId: 'scenario-02', mode: 'consumption', kind: 'browser' },
    ]
    expect(buildTypedDependencies(units)).toEqual([])
  })

  it('does not link units across different source scenarios', () => {
    const units = [
      { unitId: 'scenario-01--Library-Report--authoring', sourceScenarioId: 'scenario-01', mode: 'authoring', kind: 'browser' },
      { unitId: 'scenario-02--Library-Report--consumption', sourceScenarioId: 'scenario-02', mode: 'consumption', kind: 'browser' },
    ]
    expect(buildTypedDependencies(units)).toEqual([])
  })

  it('does not mutate its input array', () => {
    const units = [
      { unitId: 'scenario-01--Library-Report--authoring', sourceScenarioId: 'scenario-01', mode: 'authoring', kind: 'browser' },
      { unitId: 'scenario-01--Library-Report--consumption', sourceScenarioId: 'scenario-01', mode: 'consumption', kind: 'browser' },
    ]
    const copy = JSON.parse(JSON.stringify(units))
    buildTypedDependencies(units)
    expect(units).toEqual(copy)
  })
})

describe('assertAcyclic', () => {
  it('does not throw for an acyclic edge set', () => {
    expect(() => assertAcyclic([{ from: 'A', to: 'B' }, { from: 'B', to: 'C' }])).not.toThrow()
  })

  it('throws for a synthetic cycle', () => {
    expect(() => assertAcyclic([{ from: 'A', to: 'B' }, { from: 'B', to: 'A' }])).toThrow(/cycle/)
  })

  it('throws for a longer synthetic cycle', () => {
    expect(() => assertAcyclic([
      { from: 'A', to: 'B' },
      { from: 'B', to: 'C' },
      { from: 'C', to: 'A' },
    ])).toThrow(/cycle/)
  })
})
