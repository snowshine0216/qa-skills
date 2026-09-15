import { describe, expect, it } from 'vitest'
import { bundleAvailability, runIngestCohort } from '../../lib/runtime/ingestCohort.mjs'

describe('bundleAvailability', () => {
  it('requires explicit complete discovery and an explicit Feature inventory', () => {
    expect(bundleAvailability({})).toBe('partial')
    expect(bundleAvailability({ acquisition: { status: 'complete' } })).toBe('partial')
    expect(bundleAvailability({ features: [] })).toBe('partial')
  })

  it('does not publish an acquisition failure as a full inventory', () => {
    expect(bundleAvailability({
      acquisition: { status: 'partial', failures: [{ source: 'github-search' }] },
      evidenceReceipts: [],
    })).toBe('partial')
    expect(bundleAvailability({
      acquisition: { status: 'failed', failures: [{ source: 'github-search' }] },
      evidenceReceipts: [],
    })).toBe('failed')
  })

  it('marks captured PR inventory partial when a requested diff failed', () => {
    expect(bundleAvailability({
      acquisition: { status: 'complete', failures: [] },
      evidenceReceipts: [{ capture: { status: 'failed' } }],
    })).toBe('partial')
  })

  it('requires complete acquisition receipts even when every search has a known-zero result', () => {
    expect(bundleAvailability({ acquisition: { status: 'complete' }, features: [{ prs: [] }], evidenceReceipts: [] }))
      .toBe('partial')
    expect(bundleAvailability({
      acquisition: {
        status: 'complete',
        receipts: [
          { source: 'jira-release-search', query: 'feature', pageCount: 1, itemCount: 0, status: 'complete' },
          { source: 'github-pr-search', query: 'FEAT-1@mstr-kiai', pageCount: 1, itemCount: 0, status: 'complete' },
        ],
      },
      features: [{ prs: [] }], evidenceReceipts: [],
    })).toBe('full-inventory')
    expect(bundleAvailability({
      acquisition: { status: 'complete' }, features: [{ prs: [{ owner: 'o', repo: 'r', number: 1 }] }], evidenceReceipts: [],
    })).toBe('partial')
    expect(bundleAvailability({
      acquisition: { status: 'complete' }, features: [{ prs: [{ owner: 'o', repo: 'r', number: 1 }] }],
      evidenceReceipts: [{ pr: { owner: 'o', repo: 'r', number: 1 }, capture: { status: 'unavailable' }, completeness: { status: 'unknown' } }],
    })).toBe('partial')
  })

  it('republishes tests from pinned retained census without provider crawling', async () => {
    const journal = []
    const adapter = {
      search: async () => { journal.push('jira'); throw new Error('provider recrawl forbidden') },
    }
    const github = {
      searchPulls: async () => { journal.push('github'); throw new Error('provider recrawl forbidden') },
    }
    await expect(runIngestCohort({
      outputRoot: '/tmp/cdt-republish-unused',
      adapter,
      github,
      republishFrom: {
        release: '25.11',
        retainedVersion: 'bundle-a',
        caseRefs: [{ caseKey: 'BCIN-6936', caseRevision: 'a'.repeat(64) }],
      },
    })).resolves.toMatchObject({ crawled: false })
    expect(journal).toEqual([])
  })
})
