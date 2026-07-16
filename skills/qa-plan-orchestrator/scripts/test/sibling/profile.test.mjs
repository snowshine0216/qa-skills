import { describe, it, expect } from 'vitest'
import { buildRetrievalProfile, profileHash } from '../../lib/sibling/profile.mjs'

// Real BCIN-8171 values (output/qa-plan-orchestrator/BCIN-8171/context/jira_issue_BCIN-8171.md).
const BCIN_8171_SUMMARY = 'Ability to display the objects information in Library Report object browser.'
const BCIN_8171_LABELS = [
  'Committed',
  'InternalUXReviewed_PendoEmbeddingReviewed',
  'Library_Report',
  'Library_and_Dashboards',
  'WorkstationWeb',
]

describe('buildRetrievalProfile', () => {
  it('produces the exact public shape (spec §4) with BCIN-8171 real values', () => {
    const profile = buildRetrievalProfile({
      currentKey: 'BCIN-8171',
      summary: BCIN_8171_SUMMARY,
      labels: BCIN_8171_LABELS,
      components: [],
      childSummaries: [],
    })

    expect(Object.keys(profile).sort()).toEqual(
      ['child_phrases', 'current_key', 'distinctive_tokens', 'generic_tokens', 'phrases', 'surface_tokens'].sort(),
    )
    expect(profile.current_key).toBe('BCIN-8171')

    // Literal contiguous phrases from the real summary text (no stemming: the
    // summary reads "...the objects information in Library Report object
    // browser." — "objects" is plural, "object browser" is the trailing pair).
    expect(profile.phrases).toContain('objects information')
    expect(profile.phrases).toContain('object browser')

    expect(profile.distinctive_tokens).toContain('browser')
    expect(profile.distinctive_tokens).toContain('information')

    expect(profile.generic_tokens).toContain('ability')
    expect(profile.generic_tokens).toContain('report')
    expect(profile.generic_tokens).toContain('library')
    expect(profile.generic_tokens).toContain('display')
  })

  it('builds surface_tokens from normalized label/component values', () => {
    const profile = buildRetrievalProfile({
      currentKey: 'BCIN-8171',
      summary: BCIN_8171_SUMMARY,
      labels: BCIN_8171_LABELS,
      components: [],
      childSummaries: [],
    })
    expect(profile.surface_tokens).toContain('library-report')
    expect(profile.surface_tokens).toContain('library-and-dashboards')
  })

  it('extracts child_phrases from child-story summaries, separate from phrases', () => {
    const profile = buildRetrievalProfile({
      currentKey: 'BCIN-8171',
      summary: BCIN_8171_SUMMARY,
      labels: [],
      components: [],
      childSummaries: [
        '[SgC-BICL] Ability to display the meta information of all objects in Library Report editor',
      ],
    })
    expect(profile.child_phrases).toContain('meta information')
    expect(profile.child_phrases).not.toEqual(profile.phrases)
  })

  it('empty summary/labels/components/childSummaries yields empty phrases and distinctive_tokens', () => {
    const profile = buildRetrievalProfile({
      currentKey: 'BCIN-0000',
      summary: null,
      labels: [],
      components: [],
      childSummaries: [],
    })
    expect(profile.phrases).toEqual([])
    expect(profile.distinctive_tokens).toEqual([])
    expect(profile.child_phrases).toEqual([])
    expect(profile.surface_tokens).toEqual([])
  })

  it('does not mutate its input arrays', () => {
    const labels = [...BCIN_8171_LABELS]
    const components = ['Foo_Bar']
    const childSummaries = ['Child one']
    const labelsSnapshot = [...labels]
    const componentsSnapshot = [...components]
    const childSnapshot = [...childSummaries]

    buildRetrievalProfile({
      currentKey: 'BCIN-8171',
      summary: BCIN_8171_SUMMARY,
      labels,
      components,
      childSummaries,
    })

    expect(labels).toEqual(labelsSnapshot)
    expect(components).toEqual(componentsSnapshot)
    expect(childSummaries).toEqual(childSnapshot)
  })
})

describe('profileHash', () => {
  it('is stable regardless of key order in the profile object (relies on canonical JSON)', () => {
    const profileA = {
      current_key: 'BCIN-8171',
      phrases: ['object browser'],
      distinctive_tokens: ['browser'],
      surface_tokens: ['library-report'],
      generic_tokens: ['ability'],
      child_phrases: [],
    }
    const profileB = {
      child_phrases: [],
      generic_tokens: ['ability'],
      surface_tokens: ['library-report'],
      distinctive_tokens: ['browser'],
      phrases: ['object browser'],
      current_key: 'BCIN-8171',
    }
    expect(profileHash(profileA, { schemaVersion: 1 })).toBe(profileHash(profileB, { schemaVersion: 1 }))
  })

  it('returns a 64-char lowercase hex sha256 digest', () => {
    const profile = buildRetrievalProfile({
      currentKey: 'BCIN-8171',
      summary: BCIN_8171_SUMMARY,
      labels: BCIN_8171_LABELS,
      components: [],
      childSummaries: [],
    })
    expect(profileHash(profile, { schemaVersion: 1 })).toMatch(/^[0-9a-f]{64}$/)
  })

  it('changes when the schema version changes (schema version is part of the hash input)', () => {
    const profile = buildRetrievalProfile({
      currentKey: 'BCIN-8171',
      summary: BCIN_8171_SUMMARY,
      labels: [],
      components: [],
      childSummaries: [],
    })
    expect(profileHash(profile, { schemaVersion: 1 })).not.toBe(profileHash(profile, { schemaVersion: 2 }))
  })

  it('changes when profile content changes', () => {
    const profileA = buildRetrievalProfile({
      currentKey: 'BCIN-8171',
      summary: 'Ability to sort a report',
      labels: [],
      components: [],
      childSummaries: [],
    })
    const profileB = buildRetrievalProfile({
      currentKey: 'BCIN-8171',
      summary: 'Ability to filter a dashboard',
      labels: [],
      components: [],
      childSummaries: [],
    })
    expect(profileHash(profileA, { schemaVersion: 1 })).not.toBe(profileHash(profileB, { schemaVersion: 1 }))
  })

  it('contains no timestamp or local-path fields in its hash input (profile shape has none)', () => {
    const profile = buildRetrievalProfile({
      currentKey: 'BCIN-8171',
      summary: BCIN_8171_SUMMARY,
      labels: [],
      components: [],
      childSummaries: [],
    })
    expect(Object.keys(profile)).not.toContain('created_at')
    expect(Object.keys(profile)).not.toContain('timestamp')
    expect(Object.keys(profile)).not.toContain('path')
  })
})
