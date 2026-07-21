import { describe, it, expect } from 'vitest'
import { validateResearchOrder, validateSupportingContextIntegrity } from '../../lib/context/contextResearchIntegrityContract.mjs'

describe('validateResearchOrder', () => {
  it('passes when tavily runs before the confluence fallback for a topic', () => {
    const doc = { steps: [{ topic_slug: 't1', tool: 'tavily-search' }, { topic_slug: 't1', tool: 'confluence' }] }
    expect(validateResearchOrder(doc)).toEqual({ ok: true, failures: [] })
  })

  it('flags confluence run before (or without) tavily for the same topic', () => {
    const withoutTavily = validateResearchOrder({ steps: [{ topic_slug: 't1', tool: 'confluence' }] })
    expect(withoutTavily.failures).toContain('Tavily must run before Confluence fallback for t1.')

    const wrongOrder = validateResearchOrder({ steps: [{ topic_slug: 't1', tool: 'confluence' }, { topic_slug: 't1', tool: 'tavily' }] })
    expect(wrongOrder.failures).toContain('Tavily must run before Confluence fallback for t1.')
  })

  it('falls back to request_execution_log when steps is absent', () => {
    const doc = { request_execution_log: [{ topic_slug: 't1', tool: 'confluence' }] }
    expect(validateResearchOrder(doc).ok).toBe(false)
  })
})

describe('validateSupportingContextIntegrity', () => {
  it('requires at least one supporting_issue_summary artifact', () => {
    const result = validateSupportingContextIntegrity({ requirements: [{ required_artifacts: ['x.md'] }] })
    expect(result.ok).toBe(false)
    expect(result.failures).toContain('Supporting context integrity requires at least one supporting_issue_summary artifact.')
  })

  it('passes when a supporting_issue_summary artifact is present and no defect_analysis path leaks in', () => {
    const result = validateSupportingContextIntegrity({ requirements: [{ required_artifacts: ['supporting_issue_summary_X.md'] }] })
    expect(result).toEqual({ ok: true, failures: [] })
  })

  it('flags a defect_analysis artifact path as a policy violation', () => {
    const result = validateSupportingContextIntegrity({
      requirements: [{ required_artifacts: ['supporting_issue_summary_X.md', 'defect_analysis_X.md'] }],
    })
    expect(result.failures.some((f) => /violates non-defect policy/.test(f))).toBe(true)
  })
})
