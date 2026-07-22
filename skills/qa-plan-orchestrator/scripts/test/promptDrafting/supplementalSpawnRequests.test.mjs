import { describe, it, expect } from 'vitest'
import { buildSupportingIssueSpawnRequest, buildDeepResearchSpawnRequest } from '../../lib/promptDrafting/supplementalSpawnRequests.mjs'

// Batch-5 fix (Finding 2): moved out of the promptBuildersSplit.test.mjs aggregate so this
// leaf has its own mirrored test file (lib/promptDrafting/supplementalSpawnRequests.mjs ->
// test/promptDrafting/supplementalSpawnRequests.test.mjs). Assertion unchanged.
describe('supplementalSpawnRequests.mjs (batch-5 leaf)', () => {
  it('builds supporting-issue and deep-research requests', () => {
    const req = buildSupportingIssueSpawnRequest({ featureId: 'FEAT1', supportingIssueKey: 'BCIN-1', runDir: '/rd' })
    expect(req.source.supporting_issue_key).toBe('BCIN-1')
    const dr = buildDeepResearchSpawnRequest({ featureId: 'FEAT1', topicSlug: 'x', runDir: '/rd', deepResearchPolicy: 'tavily_first_confluence_second' })
    expect(dr.source.topic_slug).toBe('x')
  })
})
