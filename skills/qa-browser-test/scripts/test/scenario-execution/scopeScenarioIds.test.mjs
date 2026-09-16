import { describe, expect, it } from 'vitest'
import {
  scenarioIdOfUnitId,
  scenarioIdsForExpression,
} from '../../lib/scenario-execution/scopeScenarioIds.mjs'

const scenarios = [
  { id: 'scenario-01', priority: 'P0' },
  { id: 'scenario-02', priority: ' p1 ' },
  { id: 'scenario-03', priority: 'P2' },
]

describe('scope scenario ids', () => {
  it('scenarioIdsForExpression maps unit ids and priorities to plan scenario ids and returns null for all', () => {
    expect(scenarioIdOfUnitId('scenario-01--Library-Report--consumption')).toBe('scenario-01')
    expect(scenarioIdOfUnitId('scenario-01')).toBe('scenario-01')
    expect(scenarioIdsForExpression({ expression: null, scenarios })).toBe(null)
    expect(scenarioIdsForExpression({ expression: '', scenarios })).toBe(null)
    expect(scenarioIdsForExpression({ expression: 'priority:P0', scenarios })).toEqual(['scenario-01'])
    expect(scenarioIdsForExpression({ expression: 'priority:P1', scenarios })).toEqual(['scenario-02'])
    expect(scenarioIdsForExpression({
      expression: 'scenario-02--Library-Report--consumption,scenario-01--Library-Report--authoring,unknown',
      scenarios,
    })).toEqual(['scenario-01', 'scenario-02', 'unknown'])
    expect(scenarioIdsForExpression({ expression: 'scenario-03', scenarios })).toEqual(['scenario-03'])
  })
})
