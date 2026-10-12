import { describe, expect, it, vi } from 'vitest'
import { createReadOnlyJiraAdapter } from '../../lib/owner/jiraAdapter.mjs'
import { EXACT_PROJECTS } from './fixtures.mjs'

const sourceConfig = {
  issueType: 'Defect',
  projects: [...EXACT_PROJECTS],
  requiredFields: {
    affectedCustomers: { catalogName: 'Affected Customers', jqlName: 'cf[10355]' },
    latestStatus: { catalogName: 'Latest Status', jqlName: 'cf[10050]' },
    release: { catalogName: 'Release', jqlName: 'cf[10422]' },
    executiveEscalation: { catalogName: 'Executive Escalation', jqlName: 'cf[10126]' },
    caseStatusCandidate: { catalogName: 'Case Status', fieldId: 'customfield_10128' },
  },
  unscheduledRelease: 'Unscheduled',
}

describe('createReadOnlyJiraAdapter', () => {
  it('allows exact five-project reads and refuses writes', async () => {
    const request = vi.fn(async (_config, method, path) => {
      if (path === '/rest/api/3/field') {
        return [
          { id: 'customfield_10355', name: 'Affected Customers' },
          { id: 'customfield_10050', name: 'Latest Status' },
          { id: 'customfield_10422', name: 'Release' },
          { id: 'customfield_10126', name: 'Executive Escalation' },
          { id: 'customfield_10128', name: 'Case Status' },
        ]
      }
      if (path === '/rest/api/3/search/jql') return { issues: [] }
      return { total: 0, comments: [], values: [] }
    })
    const adapter = createReadOnlyJiraAdapter({ request })
    const result = await adapter.fetchCompleteIssues({ timeZone: 'UTC' }, sourceConfig, {
      since: '2026-08-03T00:00:00.000Z',
    })

    expect(result.queryEvidence.distinctKeys).toBe(0)
    expect(request.mock.calls.every(([, method, path]) =>
      method === 'GET' || path === '/rest/api/3/search/jql')).toBe(true)
    await expect(adapter.addComment({}, 'BCDA-10700', { type: 'doc' }))
      .rejects.toThrow('Read-only Jira adapter refuses writes')
    await expect(adapter.updateIssue({}, 'BCDA-10700', { fields: {} }))
      .rejects.toThrow('Read-only Jira adapter refuses writes')
    await expect(adapter.request({}, 'POST', '/rest/api/3/issue/BCDA-10700/comment', {}))
      .rejects.toThrow('Read-only Jira adapter refuses writes')
  })

  it('rejects BCEN, BHDE, and any non-exact project list before calling Jira', async () => {
    const request = vi.fn()
    const adapter = createReadOnlyJiraAdapter({ request })
    await expect(adapter.fetchCompleteIssues({}, {
      ...sourceConfig,
      projects: [...EXACT_PROJECTS, 'BCEN'],
    }, { since: '2026-08-03T00:00:00.000Z' })).rejects.toThrow('Source scope must be exactly')
    await expect(adapter.fetchCompleteIssues({}, {
      ...sourceConfig,
      projects: ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BHDE'],
    }, { since: '2026-08-03T00:00:00.000Z' })).rejects.toThrow('Source scope must be exactly')
    expect(request).not.toHaveBeenCalled()
  })
})
