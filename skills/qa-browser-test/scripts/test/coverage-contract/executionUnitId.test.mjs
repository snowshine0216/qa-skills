import { describe, it, expect } from 'vitest'
import { buildExecutionUnitId } from '../../lib/coverage-contract/executionUnitId.mjs'

describe('buildExecutionUnitId', () => {
  it('joins sourceId, surface, and mode with "--"', () => {
    expect(buildExecutionUnitId('scenario-04', 'Library-Report', 'authoring'))
      .toBe('scenario-04--Library-Report--authoring')
  })

  it('is filesystem-safe: surfaces never contain "/" so the joined id has no path separators', () => {
    const id = buildExecutionUnitId('scenario-12', 'BIWeb-Dashboard-GridViz', 'consumption')
    expect(id).toBe('scenario-12--BIWeb-Dashboard-GridViz--consumption')
    expect(id).not.toMatch(/\//)
  })

  it('remains stable regardless of unrelated plan insertions (pure function of its own inputs)', () => {
    const first = buildExecutionUnitId('scenario-01', 'Library-Report', 'authoring')
    const second = buildExecutionUnitId('scenario-01', 'Library-Report', 'authoring')
    expect(first).toBe(second)
  })
})
