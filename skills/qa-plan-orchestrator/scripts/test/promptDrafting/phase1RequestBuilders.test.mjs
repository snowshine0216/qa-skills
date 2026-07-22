import { describe, it, expect } from 'vitest'
import { buildPhase1Request, buildPhase1Agents, buildFigmaRecapturePrompt } from '../../lib/promptDrafting/phase1RequestBuilders.mjs'

// Batch-5 fix (Finding 2): moved out of the promptBuildersSplit.test.mjs aggregate so this
// leaf has its own mirrored test file (lib/promptDrafting/phase1RequestBuilders.mjs ->
// test/promptDrafting/phase1RequestBuilders.test.mjs). Assertion unchanged. (The AC-11
// sentinel-specific coverage for this same module lives separately in
// promptBuilders.figmaSentinel.test.mjs -- pre-existing, out of this finding's scope.)
describe('phase1RequestBuilders.mjs (batch-5 leaf)', () => {
  it('builds a phase1 request and agent list', async () => {
    const req = buildPhase1Request('jira', 'FEAT1', '/rd', { has_supporting_artifacts: false }, {})
    expect(req.source.source_family).toBe('jira')
    const agents = await buildPhase1Agents('FEAT1', '/rd', { has_supporting_artifacts: false }, { requested_source_families: ['jira'] })
    expect(agents.length).toBe(1)
    expect(buildFigmaRecapturePrompt('FEAT1', '/rd', {}, {})).toContain('figma evidence sub-agent')
  })
})
