import { describe, it, expect } from 'vitest'
import { buildRcaContext, extractAllPrUrls } from '../scripts/lib/fetch-rca-context.mjs'

const makeIssue = (overrides = {}) => ({
  key: 'BUG-99',
  fields: {
    summary: 'Payment fails at checkout for international cards',
    status: { name: 'Closed' },
    priority: { name: 'Critical' },
    assignee: { displayName: 'Frank' },
    reporter: { displayName: 'Grace' },
    labels: ['payment', 'regression'],
    components: [{ name: 'Checkout' }],
    description: null,
    ...overrides.fields,
  },
  ...overrides,
})

describe('buildRcaContext', () => {
  it('maps issue key and summary', () => {
    const ctx = buildRcaContext(makeIssue(), [], [], [])
    expect(ctx.issueKey).toBe('BUG-99')
    expect(ctx.summary).toBe('Payment fails at checkout for international cards')
  })

  it('includes comments with author and text', () => {
    const comments = [{ author: { displayName: 'Henry' }, created: '2024-02-15', body: null }]
    const ctx = buildRcaContext(makeIssue(), comments, [], [])
    expect(ctx.comments[0].author).toBe('Henry')
  })

  it('collects PR links from remote links', () => {
    const remoteLinks = [{ object: { url: 'https://github.com/org/r/pull/10', title: 'hotfix' } }]
    const ctx = buildRcaContext(makeIssue(), [], remoteLinks, [])
    expect(ctx.prLinks).toHaveLength(1)
    expect(ctx.prLinks[0].url).toBe('https://github.com/org/r/pull/10')
  })

  it('merges remote PR links with extracted PR links from comments', () => {
    const comments = [{
      author: { displayName: 'Ivan' },
      created: '2024-03-01',
      body: null,
      bodyText: 'see https://github.com/org/repo/pull/55',
    }]
    const ctx = buildRcaContext(makeIssue(), comments, [], [])
    // extractAllPrUrls from comments should find PR #55
    expect(ctx.prUrls).toContain('https://github.com/org/repo/pull/55')
  })

  it('deduplicates PR URLs across sources', () => {
    const remoteLinks = [{ object: { url: 'https://github.com/org/r/pull/10', title: 'fix' } }]
    const comments = [{
      author: { displayName: 'Ivan' },
      created: '2024-03-01',
      body: null,
      bodyText: 'check https://github.com/org/r/pull/10',
    }]
    const ctx = buildRcaContext(makeIssue(), comments, remoteLinks, [])
    const count = ctx.prUrls.filter(u => u === 'https://github.com/org/r/pull/10').length
    expect(count).toBe(1)
  })

  it('includes fetched PR data in prDetails', () => {
    const prDetails = [{ url: 'https://github.com/org/r/pull/10', title: 'hotfix', body: 'fixes payment', changedFiles: [] }]
    const ctx = buildRcaContext(makeIssue(), [], [], prDetails)
    expect(ctx.prDetails[0].title).toBe('hotfix')
  })
})

describe('extractAllPrUrls', () => {
  it('extracts from description text', () => {
    const urls = extractAllPrUrls('Fixed via https://github.com/o/r/pull/3', [], [])
    expect(urls).toContain('https://github.com/o/r/pull/3')
  })

  it('extracts from comment body texts', () => {
    const comments = [{ bodyText: 'Related: https://github.com/o/r/pull/7' }]
    const urls = extractAllPrUrls('', comments, [])
    expect(urls).toContain('https://github.com/o/r/pull/7')
  })

  it('includes remote link URLs', () => {
    const remoteLinks = [{ object: { url: 'https://github.com/o/r/pull/11', title: '' } }]
    const urls = extractAllPrUrls('', [], remoteLinks)
    expect(urls).toContain('https://github.com/o/r/pull/11')
  })

  it('deduplicates across all sources', () => {
    const remoteLinks = [{ object: { url: 'https://github.com/o/r/pull/5', title: '' } }]
    const urls = extractAllPrUrls('https://github.com/o/r/pull/5', [], remoteLinks)
    expect(urls.filter(u => u === 'https://github.com/o/r/pull/5')).toHaveLength(1)
  })
})
