import { describe, it, expect } from 'vitest'
import { deriveSiblingMatchTerms } from '../lib/runPhase.mjs'

describe('deriveSiblingMatchTerms (pure, phase-1 sibling lane)', () => {
  it('combines jira_labels with feature_summary words >= 4 chars, lower-cased and deduped', () => {
    const out = deriveSiblingMatchTerms({ feature_summary: 'Advanced Sort Editor', jira_labels: ['Report', 'Report'] })
    expect(out.sort()).toEqual(['advanced', 'editor', 'report', 'sort'])
  })
  it('drops short words and returns [] for empty input', () => {
    expect(deriveSiblingMatchTerms({})).toEqual([])
    expect(deriveSiblingMatchTerms({ feature_summary: 'a to of', jira_labels: [] })).toEqual([])
  })
})
