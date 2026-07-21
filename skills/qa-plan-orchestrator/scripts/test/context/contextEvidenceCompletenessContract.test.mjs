import { describe, it, expect } from 'vitest'
import { evaluateSourceArtifactCompleteness, evaluateEvidenceCompleteness } from '../../lib/context/contextEvidenceCompletenessContract.mjs'

describe('evaluateSourceArtifactCompleteness', () => {
  it('requires jira_issue_ and jira_related_issues_ artifacts for jira', () => {
    const result = evaluateSourceArtifactCompleteness({ sourceFamily: 'jira', artifactPaths: ['output/context/jira_issue_BCIN-1.md'] })
    expect(result.ok).toBe(false)
    expect(result.failures).toContain('Jira evidence must include jira_related_issues_<FEATURE_ID>.md.')
  })

  it('passes when both required jira artifacts are present', () => {
    const result = evaluateSourceArtifactCompleteness({
      sourceFamily: 'jira',
      artifactPaths: ['jira_issue_BCIN-1.md', 'jira_related_issues_BCIN-1.md'],
    })
    expect(result).toEqual({ ok: true, failures: [] })
  })

  it('requires a source family and at least one artifact path', () => {
    expect(evaluateSourceArtifactCompleteness({ sourceFamily: '', artifactPaths: [] }).ok).toBe(false)
    expect(evaluateSourceArtifactCompleteness({ sourceFamily: 'jira', artifactPaths: [] }).ok).toBe(false)
  })

  it('checks confluence_design_, github_diff_/github_traceability_, and figma_metadata_ conventions', () => {
    expect(evaluateSourceArtifactCompleteness({ sourceFamily: 'confluence', artifactPaths: ['confluence_design_X.md'] }).ok).toBe(true)
    expect(evaluateSourceArtifactCompleteness({ sourceFamily: 'github', artifactPaths: ['github_diff_X.md'] }).failures)
      .toContain('GitHub evidence must include github_traceability_<FEATURE_ID>.md.')
    expect(evaluateSourceArtifactCompleteness({ sourceFamily: 'figma', artifactPaths: ['figma_metadata_X.md'] }).ok).toBe(true)
  })
})

describe('evaluateEvidenceCompleteness', () => {
  it('passes when every requested source has exactly one spawn with complete artifacts', () => {
    const result = evaluateEvidenceCompleteness({
      requestedSourceFamilies: ['jira'],
      spawnHistory: [{ source_family: 'jira', artifact_paths: ['jira_issue_X.md', 'jira_related_issues_X.md'] }],
    })
    expect(result).toEqual({ ok: true, failures: [] })
  })

  it('flags when a requested source has zero or multiple spawn entries', () => {
    const zero = evaluateEvidenceCompleteness({ requestedSourceFamilies: ['jira'], spawnHistory: [] })
    expect(zero.failures.some((f) => /expected exactly one spawn entry, got 0/.test(f))).toBe(true)

    const two = evaluateEvidenceCompleteness({
      requestedSourceFamilies: ['jira'],
      spawnHistory: [{ source_family: 'jira', artifact_paths: [] }, { source_family: 'jira', artifact_paths: [] }],
    })
    expect(two.failures.some((f) => /expected exactly one spawn entry, got 2/.test(f))).toBe(true)
  })

  it('requires a supporting_issue_summary artifact when hasSupportingArtifacts is true', () => {
    const missing = evaluateEvidenceCompleteness({ requestedSourceFamilies: [], spawnHistory: [], hasSupportingArtifacts: true, contextArtifactPaths: [] })
    expect(missing.failures).toContain('Supporting artifacts were declared, so evidence must include supporting_issue_summary_<FEATURE_ID>.md.')

    const present = evaluateEvidenceCompleteness({
      requestedSourceFamilies: [],
      spawnHistory: [],
      hasSupportingArtifacts: true,
      contextArtifactPaths: ['supporting_issue_summary_X.md'],
    })
    expect(present.ok).toBe(true)
  })
})
