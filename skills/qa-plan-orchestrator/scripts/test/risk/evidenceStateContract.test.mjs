// Task 2 (change-impact evidence): pure classification of GitHub (and, for Phase 0's
// tool-availability slice, any source family's) change-impact evidence into the
// four-state contract from .superpowers/sdd/plan-constraints.md ("Evidence states,
// precedence, and surface scope"): available | legitimately_empty | pre_implementation
// | unavailable. Auth/network/tool failure must classify as unavailable — never
// collapsed into an empty result.
import { describe, it, expect } from 'vitest'
import {
  classifyEvidenceState,
  isNonterminalEvidenceStatus,
  isEvidenceArtifactStale,
  shouldRetryEvidenceOnRefine,
  isFinalizationBlockedByGithubEvidence,
  classifySetupEntryEvidenceState,
  buildEvidenceStateDocument,
} from '../../lib/risk/evidenceStateContract.mjs'

describe('classifyEvidenceState', () => {
  // Brief Step 1's exact assertion: a fetch/auth failure is unavailable even when
  // linkedChanges is non-empty (e.g. a partial page fetched before the 401 hit).
  it('classifies a fetch/auth failure as unavailable, never legitimately_empty, even with linked changes present', () => {
    expect(classifyEvidenceState({ linkedChanges: ['PR-1'], fetchError: '401' }).status).toBe('unavailable')
  })

  it('classifies a network/tool failure as unavailable regardless of linkedChanges', () => {
    expect(classifyEvidenceState({ linkedChanges: [], fetchError: 'ENOTFOUND' }).status).toBe('unavailable')
  })

  it('classifies a search that could not run at all as unavailable', () => {
    expect(classifyEvidenceState({ searchExecuted: false }).status).toBe('unavailable')
  })

  it('classifies a successful exact-key search with results as available', () => {
    const result = classifyEvidenceState({ linkedChanges: ['PR-42', 'PR-43'] })
    expect(result).toEqual({ status: 'available', reason: null })
  })

  it('classifies a successful exact-key search with zero results as legitimately_empty', () => {
    const result = classifyEvidenceState({ linkedChanges: [] })
    expect(result).toEqual({ status: 'legitimately_empty', reason: null })
  })

  it('classifies a plan authored before implementation as pre_implementation, not legitimately_empty', () => {
    const result = classifyEvidenceState({ linkedChanges: [], preImplementation: true })
    expect(result.status).toBe('pre_implementation')
  })

  it('a fetch error takes precedence over a pre_implementation signal', () => {
    expect(classifyEvidenceState({ linkedChanges: [], preImplementation: true, fetchError: 'timeout' }).status)
      .toBe('unavailable')
  })
})

describe('isNonterminalEvidenceStatus', () => {
  it('unavailable and pre_implementation are nonterminal (always retried on refine)', () => {
    expect(isNonterminalEvidenceStatus('unavailable')).toBe(true)
    expect(isNonterminalEvidenceStatus('pre_implementation')).toBe(true)
  })

  it('available and legitimately_empty are terminal', () => {
    expect(isNonterminalEvidenceStatus('available')).toBe(false)
    expect(isNonterminalEvidenceStatus('legitimately_empty')).toBe(false)
  })
})

describe('isEvidenceArtifactStale', () => {
  it('is not stale when there is no update marker to compare against', () => {
    expect(isEvidenceArtifactStale({ artifactGeneratedAt: '2026-01-01T00:00:00.000Z' })).toBe(false)
  })

  it('is stale when the artifact predates the update marker', () => {
    expect(isEvidenceArtifactStale({
      artifactGeneratedAt: '2026-01-01T00:00:00.000Z',
      updateMarker: '2026-02-01T00:00:00.000Z',
    })).toBe(true)
  })

  it('is not stale when the artifact postdates the update marker', () => {
    expect(isEvidenceArtifactStale({
      artifactGeneratedAt: '2026-03-01T00:00:00.000Z',
      updateMarker: '2026-02-01T00:00:00.000Z',
    })).toBe(false)
  })

  it('treats a missing artifact fingerprint against a present update marker as stale', () => {
    expect(isEvidenceArtifactStale({ updateMarker: '2026-02-01T00:00:00.000Z' })).toBe(true)
  })
})

describe('shouldRetryEvidenceOnRefine', () => {
  it('always retries unavailable, regardless of freshness', () => {
    expect(shouldRetryEvidenceOnRefine({
      status: 'unavailable',
      artifactGeneratedAt: '2026-03-01T00:00:00.000Z',
      updateMarker: '2026-01-01T00:00:00.000Z',
    })).toBe(true)
  })

  it('always retries pre_implementation, regardless of freshness', () => {
    expect(shouldRetryEvidenceOnRefine({
      status: 'pre_implementation',
      artifactGeneratedAt: '2026-03-01T00:00:00.000Z',
      updateMarker: '2026-01-01T00:00:00.000Z',
    })).toBe(true)
  })

  it('retries a terminal state only when the artifact fingerprint is older than the update marker', () => {
    expect(shouldRetryEvidenceOnRefine({
      status: 'available',
      artifactGeneratedAt: '2026-01-01T00:00:00.000Z',
      updateMarker: '2026-02-01T00:00:00.000Z',
    })).toBe(true)
    expect(shouldRetryEvidenceOnRefine({
      status: 'available',
      artifactGeneratedAt: '2026-03-01T00:00:00.000Z',
      updateMarker: '2026-02-01T00:00:00.000Z',
    })).toBe(false)
  })
})

describe('isFinalizationBlockedByGithubEvidence', () => {
  it('blocks P0/P1 finalization when Jira names implementation changes and GitHub is unavailable', () => {
    expect(isFinalizationBlockedByGithubEvidence({
      jiraNamesImplementationChanges: true,
      githubStatus: 'unavailable',
    })).toBe(true)
  })

  it('does not block when GitHub evidence is available', () => {
    expect(isFinalizationBlockedByGithubEvidence({
      jiraNamesImplementationChanges: true,
      githubStatus: 'available',
    })).toBe(false)
  })

  it('does not block when Jira does not name implementation changes', () => {
    expect(isFinalizationBlockedByGithubEvidence({
      jiraNamesImplementationChanges: false,
      githubStatus: 'unavailable',
    })).toBe(false)
  })
})

describe('classifySetupEntryEvidenceState — Phase 0 tool/auth availability slice', () => {
  it('maps a blocked runtime-setup entry to unavailable, carrying the blockers as the reason', () => {
    expect(classifySetupEntryEvidenceState({ status: 'blocked', blockers: 'not logged in' }))
      .toEqual({ status: 'unavailable', reason: 'not logged in' })
  })

  it('maps a passing runtime-setup entry to available', () => {
    expect(classifySetupEntryEvidenceState({ status: 'pass' })).toEqual({ status: 'available', reason: null })
  })
})

describe('buildEvidenceStateDocument', () => {
  it('builds a per-source-family document keyed by source_family, carrying cutoff and failure reason', () => {
    const doc = buildEvidenceStateDocument({
      featureId: 'BCIN-1',
      generatedAt: '2026-07-23T00:00:00.000Z',
      setupEntries: [
        { source_family: 'jira', status: 'pass' },
        { source_family: 'github', status: 'blocked', blockers: 'gh auth status failed' },
      ],
    })
    expect(doc).toEqual({
      feature_id: 'BCIN-1',
      generated_at: '2026-07-23T00:00:00.000Z',
      sources: {
        jira: { status: 'available', cutoff: '2026-07-23T00:00:00.000Z', update_marker: null, artifact_digest: null, failure_reason: null },
        github: { status: 'unavailable', cutoff: '2026-07-23T00:00:00.000Z', update_marker: null, artifact_digest: null, failure_reason: 'gh auth status failed' },
      },
    })
  })

  it('ignores setup entries missing a source_family rather than throwing', () => {
    const doc = buildEvidenceStateDocument({ featureId: 'BCIN-2', generatedAt: null, setupEntries: [{ status: 'pass' }] })
    expect(doc.sources).toEqual({})
  })
})
