import { describe, expect, it } from 'vitest'

const loadSubject = async () => import('../lib/workflow.mjs').catch(() => ({
  nextAction: () => ({ action: 'missing' }),
  recordCompletion: () => { throw new Error('module missing') },
}))

const complete = (calls, validation = { blocking_gaps: [] }, review = { blocking_findings: [] }) => ({
  calls, validation, review, max_calls: 4,
})

describe('dynamic v5 workflow', () => {
  it('requires analysis and drafting before any quality route', async () => {
    const { nextAction } = await loadSubject()

    expect(nextAction(complete([])).action).toBe('analyze')
    expect(nextAction(complete([{ action: 'analyze' }])).action).toBe('draft')
  })

  it('finishes in two calls when the draft contract passes', async () => {
    const { nextAction } = await loadSubject()
    const decision = nextAction(complete([{ action: 'analyze' }, { action: 'draft' }]))

    expect(decision).toMatchObject({ action: 'complete', selected: false, calls_used: 2, calls_remaining: 2 })
  })

  it('routes a contract gap through review and blocking findings through refactor', async () => {
    const { nextAction } = await loadSubject()
    const calls = [{ action: 'analyze' }, { action: 'draft' }]

    expect(nextAction(complete(calls, { blocking_gaps: ['missing lens'] })).action).toBe('review')
    expect(nextAction(complete([...calls, { action: 'review' }], { blocking_gaps: ['missing lens'] }, { blocking_findings: ['restore lens'] })).action).toBe('refactor')
  })

  it('refuses a fifth completion instead of silently widening the budget', async () => {
    const { recordCompletion } = await loadSubject()
    const state = complete([{ action: 'analyze' }, { action: 'draft' }, { action: 'review' }, { action: 'refactor' }])

    expect(() => recordCompletion(state, { action: 'review' })).toThrow('subagent budget exhausted: 4/4')
  })
})
