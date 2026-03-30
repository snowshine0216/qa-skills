import { describe, it, expect } from 'vitest'
import { normalizeIssue, buildSearchBody } from '../lib/fetch_defects.mjs'

describe('buildSearchBody', () => {
  it('includes jql, startAt, maxResults, and fields', () => {
    const body = buildSearchBody('type = Defect', 0, 50)
    expect(body.jql).toBe('type = Defect')
    expect(body.startAt).toBe(0)
    expect(body.maxResults).toBe(50)
    expect(body.fields).toEqual(['*all'])
  })

  it('passes startAt and maxResults through unchanged', () => {
    const body = buildSearchBody('jql', 50, 100)
    expect(body.startAt).toBe(50)
    expect(body.maxResults).toBe(100)
  })
})

describe('normalizeIssue', () => {
  const makeIssue = (overrides = {}) => ({
    key: 'ABC-123',
    fields: {
      summary: 'Login fails on mobile',
      status: { name: 'In Testing' },
      priority: { name: 'High' },
      assignee: { emailAddress: 'dev@example.com', displayName: 'Dev User' },
      reporter: { emailAddress: 'reporter@example.com', displayName: 'Reporter' },
      description: { version: 1, content: [] },
      updated: '2026-03-30T10:00:00.000Z',
      created: '2026-03-28T08:00:00.000Z',
      components: [{ name: 'Auth' }, { name: 'Mobile' }],
      labels: ['regression', 'login'],
    },
    ...overrides,
  })

  it('extracts key from issue', () => {
    expect(normalizeIssue(makeIssue()).key).toBe('ABC-123')
  })

  it('extracts summary from fields', () => {
    expect(normalizeIssue(makeIssue()).summary).toBe('Login fails on mobile')
  })

  it('extracts status name from nested fields.status', () => {
    expect(normalizeIssue(makeIssue()).status).toBe('In Testing')
  })

  it('extracts priority name from fields', () => {
    expect(normalizeIssue(makeIssue()).priority).toBe('High')
  })

  it('extracts assignee emailAddress preferring email over displayName', () => {
    expect(normalizeIssue(makeIssue()).assignee).toBe('dev@example.com')
  })

  it('falls back to displayName when emailAddress is absent for assignee', () => {
    const issue = makeIssue()
    issue.fields.assignee = { displayName: 'Dev User' }
    expect(normalizeIssue(issue).assignee).toBe('Dev User')
  })

  it('extracts components as array of names', () => {
    expect(normalizeIssue(makeIssue()).components).toEqual(['Auth', 'Mobile'])
  })

  it('extracts labels array', () => {
    expect(normalizeIssue(makeIssue()).labels).toEqual(['regression', 'login'])
  })

  it('handles null assignee gracefully', () => {
    const issue = makeIssue()
    issue.fields.assignee = null
    expect(normalizeIssue(issue).assignee).toBe('')
  })

  it('defaults priority to "Medium" when absent', () => {
    const issue = makeIssue()
    issue.fields.priority = null
    expect(normalizeIssue(issue).priority).toBe('Medium')
  })

  it('defaults status to empty string when absent', () => {
    const issue = makeIssue()
    issue.fields.status = null
    expect(normalizeIssue(issue).status).toBe('')
  })

  it('defaults components to empty array when absent', () => {
    const issue = makeIssue()
    issue.fields.components = null
    expect(normalizeIssue(issue).components).toEqual([])
  })

  it('handles missing fields gracefully', () => {
    const issue = { key: 'XY-1', fields: {} }
    const result = normalizeIssue(issue)
    expect(result.key).toBe('XY-1')
    expect(result.summary).toBe('')
    expect(result.status).toBe('')
    expect(result.priority).toBe('Medium')
    expect(result.components).toEqual([])
    expect(result.labels).toEqual([])
  })
})
