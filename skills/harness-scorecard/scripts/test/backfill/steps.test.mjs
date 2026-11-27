import { describe, expect, it } from 'vitest'
import { NOT_RECORDED, groupOfStep, notRecordedStep, recordStepsOf } from '../../lib/backfill/steps.mjs'

const raw = (name, status, usd, extra = {}) => ({ name, status, usd, tokens: 100, aiMs: 1500, wallMs: 60_400, ...extra })

describe('groupOfStep', () => {
  it.each([
    ['owner-review', 'gate'], ['model-author', 'tla'], ['model-run', 'tla'], ['coverage', 'tla'], ['pbt', 'pbt'],
    ['sources', 'agent'], ['verdict', 'agent'],
  ])('%s → %s', (name, group) => {
    expect(groupOfStep(name)).toBe(group)
  })
})

describe('recordStepsOf', () => {
  it('maps raw run-cost steps to record steps with seconds and a valid status', () => {
    expect(recordStepsOf([raw('sources', 'ok', 1.5), raw('model-run', 'failed', 0.25, { aiMs: null, wallMs: null })])).toEqual([
      { name: 'sources', group: 'agent', llm_cost_usd: 1.5, tokens: 100, ai_seconds: 2, wall_seconds: 60, machine_seconds: null, status: 'ok' },
      { name: 'model-run', group: 'tla', llm_cost_usd: 0.25, tokens: 100, ai_seconds: null, wall_seconds: null, machine_seconds: null, status: 'failed' },
    ])
  })

  it('keeps the (between steps) convention: group unrecorded, no status', () => {
    expect(recordStepsOf([raw('(between steps)', 'between', 0.5)])).toEqual([
      { name: '(between steps)', group: 'unrecorded', llm_cost_usd: 0.5, tokens: 100, ai_seconds: 2, wall_seconds: 60, machine_seconds: null },
    ])
  })

  it('drops a status outside ok|failed|skipped|open', () => {
    expect(recordStepsOf([raw('draft', 'running', 1)])[0]).not.toHaveProperty('status')
  })

  it('nulls every step cost on an unavailable record, keeping tokens', () => {
    expect(recordStepsOf([raw('sources', 'ok', 1.5)], { unavailable: true })[0]).toMatchObject({ llm_cost_usd: null, tokens: 100 })
  })
})

describe('notRecordedStep', () => {
  it('is one unrecorded step holding the whole cost and tokens', () => {
    expect(notRecordedStep({ usd: 3.25, tokens: 900 })).toEqual({
      name: NOT_RECORDED, group: 'unrecorded', llm_cost_usd: 3.25, tokens: 900, ai_seconds: null, wall_seconds: null, machine_seconds: null,
    })
    expect(NOT_RECORDED).toBe('(not recorded)')
  })
})
