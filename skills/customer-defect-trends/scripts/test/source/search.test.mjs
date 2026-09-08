import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getAllIssueComments } from '../../../../../lib/jira/client.mjs'
import { createFixtureAdapter } from '../../lib/source/fixture.mjs'
import {
  CHANGELOG_CONCURRENCY,
  COMMENT_CONCURRENCY,
  createLiveAdapter,
  fetchChangelogs,
  fetchComments,
  searchPopulation,
} from '../../lib/source/search.mjs'

const config = JSON.parse(readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../../../config/jira-source.json'),
  'utf8',
))

describe('createLiveAdapter', () => {
  it('exposes getAllIssueComments for full comment pagination', () => {
    expect(createLiveAdapter().getAllIssueComments).toBe(getAllIssueComments)
  })
})

describe('searchPopulation', () => {
  it('searches with population JQL, index-only customer columns, and summary for the preview', async () => {
    const calls = []
    const issues = [{ key: 'BCFR-S001', fields: {} }]
    const adapter = {
      searchJqlPages: async (jiraConfig, body) => {
        calls.push({ jiraConfig, body })
        return { issues, pageCount: 2 }
      },
    }
    const result = await searchPopulation({
      adapter,
      config,
      jiraConfig: { fixture: true },
      now: () => '2026-05-01T00:00:00.000Z',
    })
    expect(result.issues).toEqual(issues)
    expect(result.receipt).toMatchObject({
      schemaVersion: 'customer-defect-trends-source-receipt/v1',
      kind: 'jira-search',
      key: null,
      complete: true,
      pageCount: 2,
      itemCount: issues.length,
      retrievedAt: '2026-05-01T00:00:00.000Z',
      failure: null,
    })
    expect(calls).toHaveLength(1)
    expect(calls[0].jiraConfig).toEqual({ fixture: true })
    expect(calls[0].body.jql).toContain('cf[10355] IS NOT EMPTY')
    expect(calls[0].body.fields).toContain('customfield_10355')
    expect(calls[0].body.fields).toContain('customfield_10454')
    expect(calls[0].body.fields).toContain('customfield_10040')
    expect(calls[0].body.fields).toContain('summary')
    expect(calls[0].body.fields).not.toContain('description')
    expect(calls[0].body.fields).not.toContain('comment')
  })

  it('fails closed when the adapter omits the issues array', async () => {
    const adapter = { searchJqlPages: async () => ({ pageCount: 1 }) }
    await expect(searchPopulation({ adapter, config })).rejects.toThrow(
      'Jira search response field issues must be an array',
    )
  })
})

describe('fetchChangelogs', () => {
  it('caps concurrent changelog walks at 4', async () => {
    expect(CHANGELOG_CONCURRENCY).toBe(4)
    const keys = ['BCFR-S001', 'BCFR-S002', 'BCFR-S003', 'BCED-S002', 'BCDA-S001', 'BCVE-S001']
    let inflight = 0
    let maxInflight = 0
    const adapter = {
      getAllIssueChangelog: async (_config, key) => {
        inflight += 1
        maxInflight = Math.max(maxInflight, inflight)
        await new Promise((resolve) => setTimeout(resolve, 20))
        inflight -= 1
        return [{ created: '2026-01-12T00:00:00.000Z', items: [{ field: 'status', toString: 'Done' }], key }]
      },
    }
    const { changelogs, receipts } = await fetchChangelogs({ adapter, keys, jiraConfig: {} })
    expect(Object.keys(changelogs).sort()).toEqual([...keys].sort())
    expect(receipts).toHaveLength(keys.length)
    expect(receipts.every((receipt) => receipt.kind === 'jira-changelog' && receipt.complete)).toBe(true)
    expect(maxInflight).toBeLessThanOrEqual(4)
    expect(maxInflight).toBe(4)
  })
})

describe('fetchComments', () => {
  it('EVD-01 Decisive comment after item 100', async () => {
    expect(COMMENT_CONCURRENCY).toBe(4)
    const comments = Array.from({ length: 101 }, (_, index) => ({
      body: index === 100 ? 'decisive-after-100' : `comment-${index + 1}`,
    }))
    const adapter = createFixtureAdapter({
      issues: [{ key: 'BCFR-S001', fields: {} }],
      comments: { 'BCFR-S001': comments },
    })
    const getIssueComments = vi.fn(adapter.getIssueComments)
    const result = await fetchComments({
      adapter: {
        getAllIssueComments: adapter.getAllIssueComments,
        getIssueComments,
      },
      keys: ['BCFR-S001'],
      now: () => '2026-05-01T00:00:00.000Z',
    })
    expect(getIssueComments).not.toHaveBeenCalled()
    expect(result.comments['BCFR-S001']).toHaveLength(101)
    expect(result.comments['BCFR-S001'].at(-1).body).toBe('decisive-after-100')
    expect(result.receipts).toEqual([{
      schemaVersion: 'customer-defect-trends-source-receipt/v1',
      kind: 'jira-comments',
      key: 'BCFR-S001',
      complete: true,
      pageCount: null,
      itemCount: 101,
      retrievedAt: '2026-05-01T00:00:00.000Z',
      failure: null,
    }])
  })
})
