import { describe, expect, it } from 'vitest'
import {
  INSTANCE_REQUIREMENTS,
  resolveInstanceRequirement,
} from '../../lib/coverage-contract/instanceRequirement.mjs'

describe('resolveInstanceRequirement', () => {
  it('defaults to saved_object when the unit has no live-state or clean-oracle checks', () => {
    expect(resolveInstanceRequirement({ id: 'scenario-01--Library-Report--consumption' }))
      .toBe(INSTANCE_REQUIREMENTS.SAVED)
    expect(resolveInstanceRequirement({ id: 'u1', checks: [{ check_id: 'c1', action: 'Open the report' }] }))
      .toBe('saved_object')
  })

  it('is retained_live_instance when checks require view filters, prompt answers, or unsaved grid state', () => {
    expect(resolveInstanceRequirement({
      id: 's11-consumption',
      checks: [{ check_id: 'c-filter', instance_state: 'view_filter' }],
    })).toBe('retained_live_instance')
    expect(resolveInstanceRequirement({
      checks: [{ check_id: 'c-prompt', instance_state: 'prompt_answer' }],
    })).toBe('retained_live_instance')
    expect(resolveInstanceRequirement({
      checks: [{ check_id: 'c-grid', instance_state: 'unsaved_grid_manipulation' }],
    })).toBe('retained_live_instance')
  })

  it('is fresh_instance when the unit oracle is a clean prompt or filter', () => {
    expect(resolveInstanceRequirement({
      checks: [{ check_id: 'c-clean', oracle: 'clean_filter' }],
    })).toBe('fresh_instance')
    expect(resolveInstanceRequirement({
      checks: [{ check_id: 'c-prompt', oracle: 'clean_prompt' }],
    })).toBe('fresh_instance')
  })

  it('honors an explicit unit.instance_requirement over inferred checks', () => {
    expect(resolveInstanceRequirement({
      instance_requirement: 'fresh_instance',
      checks: [{ instance_state: 'view_filter' }],
    })).toBe('fresh_instance')
  })

  it('does not mutate the unit argument', () => {
    const unit = { checks: [{ instance_state: 'view_filter' }] }
    const copy = JSON.parse(JSON.stringify(unit))
    resolveInstanceRequirement(unit)
    expect(unit).toEqual(copy)
  })
})
