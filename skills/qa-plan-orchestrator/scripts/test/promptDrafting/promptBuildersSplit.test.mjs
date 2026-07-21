// Batch-5 decomposition: promptBuilders.mjs (968 lines, 3 oversized functions) splits into
// 10 domain leaves. This is the focused new-module test required before extraction (TDD red
// -> green) -- it imports each leaf from its own physical home (never through the
// promptBuilders.mjs compatibility facade) and pins one behavior per leaf. The full
// behavioral surface stays covered by the existing promptBuilders.*.test.mjs /
// phaseDescriptions.byteIdentical.test.mjs suites, repointed to the same new homes, plus a
// 1015-case differential harness run against the pre-batch module (see batch-5-report.md).
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getPhaseReferenceInstructions } from '../../lib/promptDrafting/phaseReferenceInstructions.mjs'
import { buildPhase1ArtifactRequirements } from '../../lib/promptDrafting/phase1ArtifactRequirements.mjs'
import { buildUxAccessProbePrompt, UX_MARKER_SNIPPET } from '../../lib/promptDrafting/uxAccessProbePrompt.mjs'
import { buildPhase1Request, buildPhase1Agents, buildFigmaRecapturePrompt } from '../../lib/promptDrafting/phase1RequestBuilders.mjs'
import { buildSupportingIssueSpawnRequest, buildDeepResearchSpawnRequest } from '../../lib/promptDrafting/supplementalSpawnRequests.mjs'
import {
  collectFeatureScopedTokens,
  formatFeatureScopedTokenBlock,
  collectDraftScenariosForDuplicateGate,
  FIXTURE_NAMING_BLOCK,
} from '../../lib/promptDrafting/authoringPromptBlocks.mjs'
import { resolvePhasePaths, resolvePhaseSpawnOutputFiles, assertPhasePrerequisites } from '../../lib/promptDrafting/phasePaths.mjs'
import { buildSingleRequest } from '../../lib/promptDrafting/phaseTaskPrompt.mjs'
import { buildSinglePhaseAgent, buildSinglePhaseReviewAgent } from '../../lib/promptDrafting/phaseAgentBuilders.mjs'
import { getSourceFamilyArtifactPaths, getApprovedSkillForFamily, getDisallowedToolsForFamily } from '../../lib/promptDrafting/sourceFamilyPolicy.mjs'

let toCleanup = []
function makeRunDir(featureId) {
  const dir = mkdtempSync(join(tmpdir(), 'pb-split-test-'))
  mkdirSync(join(dir, 'context'), { recursive: true })
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'context', `artifact_lookup_${featureId}.md`), '# lookup\n')
  writeFileSync(join(dir, 'context', `review_notes_${featureId}.md`), '# rn\n')
  writeFileSync(join(dir, 'context', `review_delta_${featureId}.md`), '# rd\n')
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4a_r1.md'), '- <P1> Scenario one\n    - step\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: featureId }))
  toCleanup.push(dir)
  return dir
}

afterEach(() => {
  while (toCleanup.length) rmSync(toCleanup.pop(), { recursive: true, force: true })
})

describe('promptBuilders.mjs split into domain leaves (batch-5)', () => {
  it('phaseReferenceInstructions.mjs: returns the phase3 reference block', () => {
    expect(getPhaseReferenceInstructions('phase3', '/skill/root')).toContain('phase3-contract.md')
  })
  it('phase1ArtifactRequirements.mjs: dispatches per source family', () => {
    expect(buildPhase1ArtifactRequirements('jira', 'FEAT1', '/rd', false)).toContain('jira_issue_FEAT1.md')
    expect(buildPhase1ArtifactRequirements('unknown', 'FEAT1', '/rd', false)).toBe('Save required artifacts under context/ per the context-coverage-contract.')
  })
  it('uxAccessProbePrompt.mjs: builds the probe prompt and exports the marker snippet', () => {
    expect(UX_MARKER_SNIPPET).toContain('hasEmailInput')
    expect(buildUxAccessProbePrompt({ figmaUrl: 'https://figma.com/x', outputPath: '/out.json', profileDir: '/p' })).toContain('UX access probe')
  })
  it('phase1RequestBuilders.mjs: builds a phase1 request and agent list', async () => {
    const req = buildPhase1Request('jira', 'FEAT1', '/rd', { has_supporting_artifacts: false }, {})
    expect(req.source.source_family).toBe('jira')
    const agents = await buildPhase1Agents('FEAT1', '/rd', { has_supporting_artifacts: false }, { requested_source_families: ['jira'] })
    expect(agents.length).toBe(1)
    expect(buildFigmaRecapturePrompt('FEAT1', '/rd', {}, {})).toContain('figma evidence sub-agent')
  })
  it('supplementalSpawnRequests.mjs: builds supporting-issue and deep-research requests', () => {
    const req = buildSupportingIssueSpawnRequest({ featureId: 'FEAT1', supportingIssueKey: 'BCIN-1', runDir: '/rd' })
    expect(req.source.supporting_issue_key).toBe('BCIN-1')
    const dr = buildDeepResearchSpawnRequest({ featureId: 'FEAT1', topicSlug: 'x', runDir: '/rd', deepResearchPolicy: 'tavily_first_confluence_second' })
    expect(dr.source.topic_slug).toBe('x')
  })
  it('authoringPromptBlocks.mjs: formats the feature-scoped token block and exports FIXTURE_NAMING_BLOCK', () => {
    const tokens = collectFeatureScopedTokens('FEAT1', '/nonexistent', {})
    expect(formatFeatureScopedTokenBlock(tokens)).toBe('')
    expect(FIXTURE_NAMING_BLOCK).toContain('FIXTURE NAMING')
    expect(collectDraftScenariosForDuplicateGate('/nonexistent')).toEqual([])
  })
  it('phasePaths.mjs: resolves phase paths and spawn output files', () => {
    const paths = resolvePhasePaths('phase4b', 'FEAT1', '/rd', {})
    expect(paths.inputDraftPath).toContain('qa_plan_phase4a_r1.md')
    expect(resolvePhaseSpawnOutputFiles('phase3', 'FEAT1', '/rd', {})).toEqual(['/rd/phase3_output.md'])
  })
  it('phaseTaskPrompt.mjs / phaseAgentBuilders.mjs: build a full phase3 agent descriptor', async () => {
    const dir = makeRunDir('FEAT1')
    const request = await buildSingleRequest('phase3', 'FEAT1', dir, { feature_id: 'FEAT1' })
    expect(request.source.phase).toBe('phase3')
    const agent = await buildSinglePhaseAgent('phase3', 'FEAT1', dir, { feature_id: 'FEAT1' })
    expect(agent.agentId).toBe('phase3')
    writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '- <P1> Scenario one\n    - step\n')
    writeFileSync(join(dir, 'drafts', 'qa_plan_phase5a_r1.md'), '- <P1> Scenario one\n    - step\n')
    writeFileSync(join(dir, 'context', `checkpoint_audit_FEAT1.md`), '# ca\n')
    writeFileSync(join(dir, 'context', `checkpoint_delta_FEAT1.md`), '# cd\n')
    const review = await buildSinglePhaseReviewAgent('phase5b', 'FEAT1', dir, { feature_id: 'FEAT1' })
    expect(review.agentName).toBe('qa-reviewer')
  })
  it('sourceFamilyPolicy.mjs: returns per-family artifact paths and policy', () => {
    expect(getSourceFamilyArtifactPaths('jira', 'FEAT1')).toContain('context/jira_issue_FEAT1.md')
    expect(getApprovedSkillForFamily('jira')).toBe('jira-cli')
    expect(getDisallowedToolsForFamily('jira')).toContain('browser')
  })
})
