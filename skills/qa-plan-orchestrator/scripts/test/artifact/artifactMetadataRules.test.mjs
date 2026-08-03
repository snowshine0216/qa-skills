// Characterization test for the artifact-metadata classification rules
// extracted out of artifactLookup.mjs (module decomposition batch 1b).
// Pins detectArtifactMetadata's behavior through its own public export
// surface — the rule table, source-phase inference, and requirement-id /
// phase-required-by lookups that were previously private helpers inline in
// artifactLookup.mjs.
import { describe, it, expect } from 'vitest'
import { detectArtifactMetadata } from '../../lib/artifact/artifactMetadataRules.mjs'

describe('detectArtifactMetadata', () => {
  it('classifies a jira artifact filename as jira_issue/primary', () => {
    const metadata = detectArtifactMetadata('jira_issue_BCIN-7289.md', {})
    expect(metadata.artifactKey).toBe('jira_context')
    expect(metadata.artifactKind).toBe('jira_issue')
    expect(metadata.sourceFamily).toBe('jira')
    expect(metadata.policyTag).toBe('primary')
  })

  it('classifies a confluence design artifact', () => {
    const metadata = detectArtifactMetadata('confluence_design_BCIN-7289.md', {})
    expect(metadata.artifactKind).toBe('confluence_design')
    expect(metadata.sourceFamily).toBe('confluence')
  })

  it('infers Phase 3 for a coverage ledger artifact', () => {
    const metadata = detectArtifactMetadata('coverage_ledger_BCIN-7289.md', {})
    expect(metadata.sourcePhase).toBe('Phase 3')
  })

  it('falls back to Phase 1 for an unrecognized filename', () => {
    const metadata = detectArtifactMetadata('unrelated_artifact_BCIN-7289.md', {})
    expect(metadata.sourcePhase).toBe('Phase 1')
    expect(metadata.sourceFamily).toBe('workflow')
    expect(metadata.policyTag).toBe('context')
  })

  it('reports requirementIds and satisfiesUserRequest when task.request_requirements references the artifact', () => {
    const task = {
      request_requirements: [
        { requirement_id: 'RQ1', required_artifacts: ['context/jira_issue_BCIN-7289.md'], required_phase: 'phase1' },
      ],
    }
    const metadata = detectArtifactMetadata('jira_issue_BCIN-7289.md', task)
    expect(metadata.requirementIds).toBe('RQ1')
    expect(metadata.satisfiesUserRequest).toBe('yes')
    expect(metadata.phaseRequiredBy).toBe('phase1')
  })

  it('reports em-dash placeholders when no requirement references the artifact', () => {
    const metadata = detectArtifactMetadata('jira_issue_BCIN-7289.md', {})
    expect(metadata.requirementIds).toBe('—')
    expect(metadata.satisfiesUserRequest).toBe('no')
    expect(metadata.phaseRequiredBy).toBe('—')
  })

  it.each([
    ['context/sibling_plans_BCIN-1/generations/p/g/plan.xmind', 'sibling XMind source binary'],
    ['context/sibling_plans_BCIN-1/generations/p/g/plan.xmind.md', 'sibling XMind derived Markdown'],
    ['context/sibling_plans_BCIN-1/generations/p/g/42.page.md', 'sibling page body'],
    ['qa_plan_final.xmind', 'Phase 7 final-plan XMind'],
  ])('distinguishes %s as %s', (filename, artifactKind) => {
    expect(detectArtifactMetadata(filename, {}).artifactKind).toBe(artifactKind)
  })
})
