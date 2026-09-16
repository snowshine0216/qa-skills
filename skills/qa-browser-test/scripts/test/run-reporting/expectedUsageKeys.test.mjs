import { describe, it, expect } from 'vitest'
import {
  deriveExpectedUsageKeys,
  deriveScenarioCoverage,
  deriveUnitCoverage,
  objectCreationSkipped,
} from '../../lib/run-reporting/expectedUsageKeys.mjs'

describe('deriveScenarioCoverage', () => {
  it('uses selected_ids when present and marks other task scenarios N/A', () => {
    const result = deriveScenarioCoverage({
      scenarios: [{ id: 's-keep' }, { id: 's-excluded' }],
      executionScope: { selected_ids: ['s-keep'] },
    })
    expect(result.expectedKeys).toEqual(['scenario:s-keep'])
    expect(result.notApplicableKeys).toEqual(['scenario:s-excluded'])
  })

  it('falls back to every task scenario when execution_scope is absent', () => {
    const result = deriveScenarioCoverage({
      scenarios: [{ id: 's-keep' }, { id: 's-excluded' }],
    })
    expect(result.expectedKeys).toEqual(['scenario:s-keep', 'scenario:s-excluded'])
    expect(result.notApplicableKeys).toEqual([])
  })
})

describe('objectCreationSkipped', () => {
  it('is true for skipped inventory reuse with zero expected LLM calls', () => {
    expect(objectCreationSkipped({
      stages: {
        object_creation: {
          status: 'skipped',
          expected_llm_calls: 0,
          execution_mode: 'inventory_reuse_skipped',
        },
      },
    })).toBe(true)
  })

  it('is false when object creation was dispatched', () => {
    expect(objectCreationSkipped({
      stages: { object_creation: { status: 'complete', expected_llm_calls: 2, execution_mode: 'agent_dispatch' } },
    })).toBe(false)
  })
})

describe('deriveExpectedUsageKeys', () => {
  it('marks skipped object-creation units N/A and keeps dispatched objects expected', () => {
    const skipped = deriveExpectedUsageKeys({
      task: {
        scenarios: [{ id: 's-keep' }],
        stages: { object_creation: { status: 'skipped', expected_llm_calls: 0, execution_mode: 'inventory_reuse_skipped' } },
      },
      executionScope: { selected_ids: ['s-keep'] },
      manifest: { strategy_objects: [{ name: 'ReusedDash' }], standalone_files: [] },
    })
    expect(skipped.expectedKeys).toEqual(['scenario:s-keep'])
    expect(skipped.notApplicableKeys).toEqual(['object:ReusedDash'])

    const dispatched = deriveExpectedUsageKeys({
      task: { stages: { object_creation: { status: 'complete', expected_llm_calls: 2, execution_mode: 'agent_dispatch' } } },
      manifest: { strategy_objects: [{ name: 'A' }, { name: 'B' }], standalone_files: [] },
    })
    expect(dispatched.expectedKeys).toEqual(['object:A', 'object:B'])
    expect(dispatched.notApplicableKeys).toEqual([])
  })
})

describe('deriveUnitCoverage', () => {
  it('deriveUnitCoverage classifies out_of_scope entries as not applicable and an undeferred created clone as expected', () => {
    const result = deriveUnitCoverage({
      manifest: {
        strategy_objects: [
          { name: 'RPT_Deferred__x36', status: 'out_of_scope', source: 'clone' },
          { name: 'RPT_Created__x37', status: 'created', created: true, source: 'clone' },
        ],
        standalone_files: [],
      },
    })
    expect(result.notApplicableKeys).toEqual(['object:RPT_Deferred__x36'])
    expect(result.expectedKeys).toEqual(['object:RPT_Created__x37'])
  })
})
