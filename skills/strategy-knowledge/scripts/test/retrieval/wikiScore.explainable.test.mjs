import { describe, expect, it } from 'vitest'
import { rankExplainableEntries } from '../../lib/retrieval/wikiScore.mjs'

const entry = (slug, title, tags = [], searchText = title) => ({
  slug, title, tags, search_text: searchText, source: 'manual',
})

describe('rankExplainableEntries', () => {
  it('keeps a one-term exact tag query functional', () => {
    const rows = rankExplainableEntries([
      entry('direct', 'Delivery behavior', ['webhook']),
      entry('noise', 'Generic delivery behavior'),
    ], [{ source: 'operator_topic', text: 'webhook' }])
    expect(rows.find((row) => row.entry.slug === 'direct').acceptanceGate).toMatchObject({
      accepted: true, gate: 'single_term_exact_or_rare',
    })
  })

  it('rejects a generic one-term body-only overlap', () => {
    const rows = rankExplainableEntries([
      entry('a', 'Alpha', [], 'option alpha'),
      entry('b', 'Beta', [], 'option beta'),
      entry('c', 'Gamma', [], 'option gamma'),
    ], [{ source: 'operator_topic', text: 'option' }])
    expect(rows.every((row) => row.acceptanceGate.accepted === false)).toBe(true)
    expect(rows.every((row) => row.rejectionReason === 'generic_single_term')).toBe(true)
  })

  it('breaks equal scores by slug for deterministic output', () => {
    const rows = rankExplainableEntries([
      entry('z-last', 'Rare signal'),
      entry('a-first', 'Rare signal'),
    ], [{ source: 'operator_topic', text: 'rare' }])
    expect(rows.map((row) => row.entry.slug)).toEqual(['a-first', 'z-last'])
  })

  it('returns per-field contributions, document frequency, coverage, and a gate reason', () => {
    const [row] = rankExplainableEntries([
      entry('snapshot-email', 'Snapshot email notification', ['subscription']),
    ], [{ source: 'jira_summary', text: 'snapshot email subscription' }])
    expect(row).toMatchObject({
      distinctMatchedTerms: 3,
      coverageRatio: 1,
      documentFrequency: { snapshot: 1, email: 1, subscription: 1 },
      acceptanceGate: { accepted: true },
    })
    expect(row.scoreContributions).toEqual(expect.arrayContaining([
      expect.objectContaining({ term: 'snapshot', field: 'title' }),
      expect.objectContaining({ term: 'subscription', field: 'tag' }),
    ]))
  })
})
