// A task-metric record's steps read as the record says (SPEC-records-only, T38). Pure.
import { describe, expect, it } from 'vitest'
import { NOT_RECORDED, isTraced, stepView } from '../../lib/metrics/recordSteps.mjs'

const step = (name, group, patch = {}) => ({ name, group, llm_cost_usd: 1, tokens: 100, ai_seconds: 2, wall_seconds: 5, machine_seconds: null, ...patch })

describe('isTraced', () => {
  it('a record with a recorded step is traced; one with only "(not recorded)" or no steps is not', () => {
    expect(isTraced([step('sources', 'agent'), step('(between steps)', 'unrecorded')])).toBe(true)
    expect(isTraced([step(NOT_RECORDED, 'unrecorded')])).toBe(false)
    expect(isTraced(null)).toBe(false)
    expect(isTraced([])).toBe(false)
  })
})

describe('stepView', () => {
  it('seconds become ms; the USD carries the record\'s cost source', () => {
    expect(stepView(step('sources', 'agent', { status: 'ok' }), 'transcript')).toEqual({
      name: 'sources', status: 'ok', group: 'agent', phase: null, usd: 1, usdSource: 'transcript', tokens: 100, aiMs: 2000, wallMs: 5000, gateWaitMs: 0, shared: false,
      model: null, effort: null,
    })
  })
  // SPEC defect-verify-auto-mode C6: a step's model and thinking effort, else the record's (fallback), else null.
  it('keeps the step model and effort, else the fallback, else null', () => {
    expect(stepView(step('verdict', 'agent', { model: 'claude-opus-5-5', effort: 'high' }), 'transcript')).toMatchObject({ model: 'claude-opus-5-5', effort: 'high' })
    expect(stepView(step('verdict', 'agent'), 'transcript', { model: 'gpt-6.2-sol', effort: 'medium' })).toMatchObject({ model: 'gpt-6.2-sol', effort: 'medium' })
    expect(stepView(step('verdict', 'agent', { effort: 'low' }), 'transcript', { model: null, effort: 'high' })).toMatchObject({ model: null, effort: 'low' })
  })
  it('a gate step\'s wall time is its gate wait', () => {
    expect(stepView(step('owner-review', 'gate', { wall_seconds: 4200 }), 'transcript')).toMatchObject({ wallMs: 4_200_000, gateWaitMs: 4_200_000 })
  })
  it('unknown stays null: no USD has no source, no time is null, never 0', () => {
    expect(stepView(step(NOT_RECORDED, 'unrecorded', { llm_cost_usd: null, tokens: null, ai_seconds: null, wall_seconds: null }), 'unavailable'))
      .toMatchObject({ usd: null, usdSource: null, tokens: null, aiMs: null, wallMs: null })
  })
})
