import { describe, it, expect } from 'vitest'
import { buildDefectContext, extractPrUrls } from '../scripts/lib/fetch-defect-context.mjs'

const makeIssue = (overrides = {}) => ({
  key: 'TEST-123',
  fields: {
    summary: 'Button crashes on click',
    status: { name: 'Open' },
    priority: { name: 'High' },
    assignee: { displayName: 'Alice' },
    reporter: { displayName: 'Bob' },
    labels: ['ui', 'regression'],
    components: [{ name: 'Frontend' }],
    description: null,
    ...overrides.fields,
  },
  ...overrides,
})

describe('buildDefectContext', () => {
  it('maps issue fields to context shape', () => {
    const ctx = buildDefectContext(makeIssue(), [], [])
    expect(ctx.issueKey).toBe('TEST-123')
    expect(ctx.summary).toBe('Button crashes on click')
    expect(ctx.status).toBe('Open')
    expect(ctx.priority).toBe('High')
    expect(ctx.assignee).toBe('Alice')
    expect(ctx.reporter).toBe('Bob')
    expect(ctx.labels).toEqual(['ui', 'regression'])
    expect(ctx.components).toEqual(['Frontend'])
  })

  it('defaults assignee to Unassigned when null', () => {
    const ctx = buildDefectContext(makeIssue({ fields: { assignee: null } }), [], [])
    expect(ctx.assignee).toBe('Unassigned')
  })

  it('returns empty comments array when no comments', () => {
    const ctx = buildDefectContext(makeIssue(), [], [])
    expect(ctx.comments).toEqual([])
  })

  it('maps comment author and body', () => {
    const comments = [{ author: { displayName: 'Carol' }, created: '2024-01-01', body: { type: 'doc', content: [] } }]
    const ctx = buildDefectContext(makeIssue(), comments, [])
    expect(ctx.comments[0].author).toBe('Carol')
    expect(ctx.comments[0].created).toBe('2024-01-01')
  })

  it('filters remote links to GitHub PR URLs only', () => {
    const remoteLinks = [
      { object: { url: 'https://github.com/org/repo/pull/42', title: 'fix: stuff' } },
      { object: { url: 'https://confluence.example.com/page/123', title: 'docs' } },
      { object: { url: 'https://github.com/org/repo/issues/7', title: 'issue' } },
    ]
    const ctx = buildDefectContext(makeIssue(), [], remoteLinks)
    expect(ctx.prLinks).toHaveLength(1)
    expect(ctx.prLinks[0].url).toBe('https://github.com/org/repo/pull/42')
    expect(ctx.prLinks[0].title).toBe('fix: stuff')
  })

  it('returns empty prLinks when no GitHub PR remote links', () => {
    const ctx = buildDefectContext(makeIssue(), [], [])
    expect(ctx.prLinks).toEqual([])
  })

  it('handles missing fields gracefully (labels, components)', () => {
    const issue = makeIssue({ fields: { labels: undefined, components: undefined } })
    const ctx = buildDefectContext(issue, [], [])
    expect(ctx.labels).toEqual([])
    expect(ctx.components).toEqual([])
  })
})

describe('extractPrUrls', () => {
  it('extracts GitHub PR URLs from text', () => {
    const text = 'Fixed in https://github.com/org/repo/pull/99 and https://github.com/org2/r2/pull/1'
    expect(extractPrUrls(text)).toEqual([
      'https://github.com/org/repo/pull/99',
      'https://github.com/org2/r2/pull/1',
    ])
  })

  it('deduplicates repeated URLs', () => {
    const text = 'https://github.com/a/b/pull/1 and https://github.com/a/b/pull/1'
    expect(extractPrUrls(text)).toHaveLength(1)
  })

  it('returns empty array when no PR URLs found', () => {
    expect(extractPrUrls('no links here')).toEqual([])
    expect(extractPrUrls(null)).toEqual([])
    expect(extractPrUrls(undefined)).toEqual([])
  })

  it('ignores GitHub issue URLs (not PRs)', () => {
    const text = 'see https://github.com/org/repo/issues/5'
    expect(extractPrUrls(text)).toEqual([])
  })
})
