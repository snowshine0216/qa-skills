import { describe, expect, it } from 'vitest'
import {
  INSTANCE_REQUIREMENTS,
  resolveInstanceRequirement,
  stampUnitInstanceRequirement,
  stampExecutionUnits,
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

  it('reads unit.required_initial_state: fresh oracles win, then live-state names', () => {
    expect(resolveInstanceRequirement({
      required_initial_state: ['clean_filter'],
    })).toBe('fresh_instance')
    expect(resolveInstanceRequirement({
      required_initial_state: ['view_filter'],
    })).toBe('retained_live_instance')
    expect(resolveInstanceRequirement({
      required_initial_state: ['user-capability:subscription-full-privilege'],
    })).toBe('saved_object')
  })
})

describe('stampUnitInstanceRequirement', () => {
  it('stamps retained_live_instance on persist-list consumption titles', () => {
    const stamped = stampUnitInstanceRequirement(
      { id: 's11--Library-Report--consumption', mode: 'consumption' },
      { title: 'Edit with current selections remains visible' },
    )
    expect(stamped.instance_requirement).toBe('retained_live_instance')
  })

  it('stamps retained_live_instance when a check action is remain-visible', () => {
    const stamped = stampUnitInstanceRequirement(
      { id: 's03--Library-Report--consumption', mode: 'consumption' },
      { checks: [{ action: 'Confirm the Keep Only filter remain visible' }] },
    )
    expect(stamped.instance_requirement).toBe('retained_live_instance')
  })

  it('leaves authoring saved_object even when the scenario title is persist-list', () => {
    const stamped = stampUnitInstanceRequirement(
      { id: 's11--Library-Report--authoring', mode: 'authoring' },
      { title: 'Edit with current selections remains visible' },
    )
    expect(stamped.instance_requirement).toBe('saved_object')
  })

  it('stamps saved_object on a boring unit with no live signals', () => {
    const stamped = stampUnitInstanceRequirement(
      { id: 's01--Library-Report--consumption', mode: 'consumption' },
      { title: 'Open the saved report', checks: [{ action: 'Open the report' }] },
    )
    expect(stamped.instance_requirement).toBe('saved_object')
  })

  it('honors an explicit instance_requirement over title heuristics', () => {
    const stamped = stampUnitInstanceRequirement(
      {
        id: 's11--Library-Report--consumption',
        mode: 'consumption',
        instance_requirement: 'fresh_instance',
      },
      { title: 'Edit with current selections remains visible' },
    )
    expect(stamped.instance_requirement).toBe('fresh_instance')
  })

  it('does not mutate the unit argument', () => {
    const unit = { id: 'u1', mode: 'consumption' }
    const copy = JSON.parse(JSON.stringify(unit))
    stampUnitInstanceRequirement(unit, { title: 'Edit with current selections' })
    expect(unit).toEqual(copy)
  })
})

describe('stampExecutionUnits', () => {
  it('applies persist-list titles from the source scenario onto consumption units only', () => {
    const units = stampExecutionUnits(
      [
        { id: 's11--Library-Report--authoring', source_scenario_id: 'scenario-11', mode: 'authoring' },
        { id: 's11--Library-Report--consumption', source_scenario_id: 'scenario-11', mode: 'consumption' },
      ],
      {
        scenarios: [{ id: 'scenario-11', title: 'Edit with current selections on the producer instance' }],
        checks: [],
      },
    )
    expect(units[0].instance_requirement).toBe('saved_object')
    expect(units[1].instance_requirement).toBe('retained_live_instance')
  })
})
