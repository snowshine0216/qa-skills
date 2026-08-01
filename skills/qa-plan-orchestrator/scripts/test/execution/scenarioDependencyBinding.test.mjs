import { describe, expect, it } from 'vitest'
import {
  combineScenarioDependencies,
  indexScenarioDependencies,
} from '../../lib/execution/scenarioDependencyBinding.mjs'

describe('scenario dependency binding', () => {
  it('derives a typed environment binding from the exact scenario title', () => {
    const resolve = indexScenarioDependencies({
      fixturesRequired: true,
      prerequisites: [{ name: 'BUILD_Current', kind: 'build', scenarios: ['Validate current build'] }],
    })
    expect(resolve('Validate current build')).toEqual({
      status: 'bound',
      prerequisites: [{ name: 'BUILD_Current', kind: 'build' }],
      reason: 'typed prerequisite references resolve for every scenario',
    })
  })

  it('honors explicit none_required even when another scenario uses Form-A prerequisites', () => {
    const resolve = indexScenarioDependencies({
      fixturesRequired: true,
      prerequisites: [{ name: 'RPT_A', kind: 'strategy_object', scenarios: ['Uses report'] }],
      scenarioDependencies: [{ scenario: 'Needs no fixture', status: 'none_required', prerequisites: [] }],
    })
    expect(resolve('Needs no fixture').status).toBe('none_required')
  })

  it('fails a bound disposition closed when its typed reference does not resolve', () => {
    const resolve = indexScenarioDependencies({
      fixturesRequired: true,
      prerequisites: [],
      scenarioDependencies: [{
        scenario: 'Missing account', status: 'bound', prerequisites: [{ name: 'AUTH_Missing', kind: 'account' }],
      }],
    })
    expect(resolve('Missing account').status).toBe('unbound')
  })

  it('fails Form-B dependencies closed after classification when no disposition resolves', () => {
    const resolve = indexScenarioDependencies({
      fixturesRequired: false,
      dependencyClassification: 'available',
    })
    expect(resolve('Missing classification')).toEqual({
      status: 'unbound',
      prerequisites: [],
      reason: 'no typed prerequisite or explicit none_required disposition resolves',
    })
  })

  it('ignores stale manifest bindings when dependency classification failed', () => {
    const resolve = indexScenarioDependencies({
      fixturesRequired: false,
      dependencyClassification: 'failed',
      prerequisites: [{ name: 'AUTH_Editor', kind: 'account', scenarios: ['Edit subscription'] }],
      scenarioDependencies: [{
        scenario: 'Edit subscription',
        status: 'bound',
        prerequisites: [{ name: 'AUTH_Editor', kind: 'account' }],
      }],
    })
    expect(resolve('Edit subscription').status).toBe('unbound')
  })

  it('treats duplicate scenario dispositions as ambiguous', () => {
    const resolve = indexScenarioDependencies({
      fixturesRequired: false,
      dependencyClassification: 'available',
      prerequisites: [{ name: 'AUTH_Editor', kind: 'account' }],
      scenarioDependencies: [
        { scenario: 'Edit subscription', status: 'bound', prerequisites: [{ name: 'AUTH_Editor', kind: 'account' }] },
        { scenario: 'Edit subscription', status: 'none_required', prerequisites: [] },
      ],
    })
    expect(resolve('Edit subscription')).toEqual({
      status: 'unbound',
      prerequisites: [],
      reason: 'multiple classifier dependency dispositions are ambiguous',
    })
  })

  it('preserves legacy Form-B none_required when classification was not requested', () => {
    const resolve = indexScenarioDependencies({ fixturesRequired: false })
    expect(resolve('Legacy scenario').status).toBe('none_required')
  })

  it('keeps a grouped campaign unbound when any member lacks a disposition', () => {
    expect(combineScenarioDependencies([
      { status: 'bound', prerequisites: [{ name: 'RPT_A', kind: 'strategy_object' }] },
      { status: 'unbound', prerequisites: [] },
    ])).toEqual({
      status: 'unbound',
      prerequisites: [{ name: 'RPT_A', kind: 'strategy_object' }],
      reason: 'at least one scenario lacks a resolved dependency disposition',
    })
  })
})
