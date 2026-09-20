// New coverage (batch-7, step 5: spine refresh) — buildRefineSpineResolvePrompt
// previously had NO direct unit test anywhere in the suite (only indirect
// exercise via the subprocess dispatch tests in refine.spineResolve.test.mjs,
// which inspect the SPAWN_MANIFEST/prompt sidecar, unchanged by this move).
// Characterizes the current, real behavior before/after the pure move out of
// refine.mjs.
import { describe, it, expect } from 'vitest'
import { join } from 'node:path'
import { buildRefineSpineResolvePrompt } from '../../lib/refine/spineRefreshPrompt.mjs'
import { getSkillRoot } from '../../lib/workflowState/runStateIO.mjs'

const BASE_ARGS = {
  featureId: 'BCIN-9600',
  runDir: '/run',
  decision: { feature_type: 'parity-port', capability_applicability: 'not-applicable', legacy_reference: null, source: 'declared' },
  resolutionPath: '/run/refine_spine_resolution.json',
}

describe('buildRefineSpineResolvePrompt', () => {
  it('names the prior spine, jira/confluence context, and the resolution output path', () => {
    const prompt = buildRefineSpineResolvePrompt(BASE_ARGS)
    expect(prompt).toContain('Re-resolve the coverage spine for BCIN-9600')
    expect(prompt).toContain(join('/run', 'coverage_spine.json'))
    expect(prompt).toContain(join('/run', 'context', 'jira_issue_BCIN-9600.md'))
    expect(prompt).toContain(join('/run', 'context', 'confluence_design_BCIN-9600.md'))
    expect(prompt).toContain('Write the refreshed coverage spine (same schema as coverage_spine.json) to: /run/refine_spine_resolution.json')
  })

  it('surfaces the feature decision fields verbatim, with null/unknown fallbacks when decision is absent', () => {
    const prompt = buildRefineSpineResolvePrompt({ ...BASE_ARGS, decision: null })
    expect(prompt).toContain('feature_type: null')
    expect(prompt).toContain('capability_applicability: null')
    expect(prompt).toContain('legacy_reference: null')
    expect(prompt).toContain('source: unknown')
  })

  it('omits the capability-matrix citation lines when capabilityMatrixPaths is empty or capabilitySlug is null', () => {
    const prompt = buildRefineSpineResolvePrompt(BASE_ARGS)
    expect(prompt).not.toContain('Capability-matrix article')
    expect(prompt).not.toContain('Citing the capability matrix')
  })

  it('includes the capability-matrix citation contract (article path + source-token rule) when both are supplied', () => {
    const prompt = buildRefineSpineResolvePrompt({
      ...BASE_ARGS,
      capabilityMatrixPaths: ['/kb/capability-matrix-advanced-sort.md'],
      capabilitySlug: 'capability-matrix-advanced-sort',
    })
    expect(prompt).toContain('/kb/capability-matrix-advanced-sort.md (Capability-matrix article')
    expect(prompt).toContain('capability:capability-matrix-advanced-sort#<stanza-id>')
  })

  it('references the skill-root surface-coordinates and interrogation-taxonomy references', () => {
    const prompt = buildRefineSpineResolvePrompt(BASE_ARGS)
    expect(prompt).toContain(join(getSkillRoot(), 'references', 'surface-coordinates.md'))
    expect(prompt).toContain(join(getSkillRoot(), 'references', 'interrogation-taxonomy.md'))
  })

  it('writes refreshed bindings to the review attempt path', () => {
    const prompt = buildRefineSpineResolvePrompt(BASE_ARGS)
    expect(prompt).toContain('spine_obligation_bindings.review-attempt.json')
    expect(prompt).not.toMatch(/Write refreshed exact obligation bindings to: .*spine_obligation_bindings\.json$/m)
  })
})
