import { describe, it, expect } from 'vitest'
import { normalizeIssue, searchJiraScript } from '../lib/fetch_defects.mjs'
import { resolve } from 'node:path'

describe('searchJiraScript', () => {
  it('resolves to jira-cli search script path', () => {
    expect(searchJiraScript()).toBe(
      resolve(process.cwd(), 'skills/jira-cli/scripts/search-jira.sh'),
    )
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

  it('extracts reporter emailAddress preferring email over displayName', () => {
    expect(normalizeIssue(makeIssue()).reporter).toBe('reporter@example.com')
  })

  it('serializes description as JSON string', () => {
    expect(normalizeIssue(makeIssue()).description).toBe('{"version":1,"content":[]}')
  })

  it('handles null assignee gracefully', () => {
    const issue = makeIssue()
    issue.fields.assignee = null
    expect(normalizeIssue(issue).assignee).toBe('')
  })

  it('falls back to displayName when emailAddress is absent for reporter', () => {
    const issue = makeIssue()
    issue.fields.reporter = { displayName: 'Reporter' }
    expect(normalizeIssue(issue).reporter).toBe('Reporter')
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
    expect(result.assignee).toBe('')
    expect(result.reporter).toBe('')
    expect(result.description).toBe('""')
    expect(result.updated).toBe('')
    expect(result.created).toBe('')
    expect(result.components).toEqual([])
    expect(result.labels).toEqual([])
  })
})
