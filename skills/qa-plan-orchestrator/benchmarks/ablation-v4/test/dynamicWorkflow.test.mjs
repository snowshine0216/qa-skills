import { describe, expect, it } from 'vitest'
import { assertScoreReady, nextDynamicAction, recordDynamicCompletion } from '../lib/dynamicWorkflow.mjs'

const EMPTY = Object.freeze({ calls: [], validation: null, review: null, max_calls: 4 })

describe('dynamic-lt5 adaptive workflow', () => {
  it('uses two mandatory calls and stops when deterministic validation passes', () => {
    const analyzed = recordDynamicCompletion(EMPTY, { action: 'analyze', output_path: 'analysis.md' })
    const drafted = recordDynamicCompletion(analyzed, { action: 'draft', output_path: 'qa_plan.md' })
    const passed = { ...drafted, validation: { blocking_gaps: [] } }
    expect(nextDynamicAction(EMPTY).action).toBe('analyze')
    expect(nextDynamicAction(analyzed).action).toBe('draft')
    expect(nextDynamicAction(passed)).toMatchObject({ action: 'complete', calls_used: 2, calls_remaining: 2 })
  })

  it('routes review and refactor only when their gates require them', () => {
    const twoCalls = {
      ...EMPTY,
      calls: [{ action: 'analyze' }, { action: 'draft' }],
      validation: { blocking_gaps: ['missing AC4'] },
    }
    expect(nextDynamicAction(twoCalls)).toMatchObject({ action: 'review', reason: expect.stringContaining('missing AC4') })
    const reviewed = { ...twoCalls, calls: [...twoCalls.calls, { action: 'review' }], review: { blocking_findings: ['add recovery'] } }
    expect(nextDynamicAction(reviewed)).toMatchObject({ action: 'refactor', calls_used: 3 })
    const noRewrite = { ...twoCalls, calls: [...twoCalls.calls, { action: 'review' }], review: { blocking_findings: [] } }
    expect(nextDynamicAction(noRewrite).action).toBe('complete')
  })

  it('refuses a fifth planner dispatch', () => {
    const exhausted = { ...EMPTY, calls: ['analyze', 'draft', 'review', 'refactor'].map((action) => ({ action })) }
    expect(() => recordDynamicCompletion(exhausted, { action: 'review' })).toThrow('subagent budget exhausted')
  })

  it('refuses scoring while a call is pending or another adaptive action is selected', () => {
    expect(() => assertScoreReady({ armId: 'dynamic-lt5', task: { pending_action: { action: 'draft' }, dynamic_state: EMPTY } })).toThrow(/pending/i)
    expect(() => assertScoreReady({ armId: 'dynamic-lt5', task: { pending_action: null, dynamic_state: EMPTY } })).toThrow(/not complete/i)
    const finished = { ...EMPTY, calls: [{ action: 'analyze' }, { action: 'draft' }], validation: { blocking_gaps: [] } }
    expect(assertScoreReady({ armId: 'dynamic-lt5', task: { pending_action: null, dynamic_state: finished } })).toBe(true)
  })
})
