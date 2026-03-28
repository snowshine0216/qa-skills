import { describe, it, expect } from 'vitest'
import { buildRcaCard } from './rca-notification.mjs'

const sampleIssues = [
  {
    issueKey: 'QA-123',
    rootCause: 'Null pointer in payment service',
    impact: 'Checkout failed for 5% of users',
    recommendation: 'Add null check before payment.process()',
    jiraUrl: 'https://jira.example.com/browse/QA-123',
    assignee: 'dev@company.com',
  },
]

describe('buildRcaCard', () => {
  it('returns body, actions, and mentionEntities', () => {
    const result = buildRcaCard({ title: 'Daily RCA', issues: sampleIssues })
    expect(result).toHaveProperty('body')
    expect(result).toHaveProperty('actions')
    expect(result).toHaveProperty('mentionEntities')
    expect(Array.isArray(result.body)).toBe(true)
    expect(Array.isArray(result.actions)).toBe(true)
    expect(Array.isArray(result.mentionEntities)).toBe(true)
  })

  it('includes title in body', () => {
    const result = buildRcaCard({ title: 'Daily RCA', issues: sampleIssues })
    const bodyText = JSON.stringify(result.body)
    expect(bodyText).toContain('Daily RCA')
  })

  it('includes issue key in body', () => {
    const result = buildRcaCard({ title: 'Daily RCA', issues: sampleIssues })
    const bodyText = JSON.stringify(result.body)
    expect(bodyText).toContain('QA-123')
  })

  it('includes root cause in body', () => {
    const result = buildRcaCard({ title: 'Daily RCA', issues: sampleIssues })
    const bodyText = JSON.stringify(result.body)
    expect(bodyText).toContain('Null pointer in payment service')
  })

  it('adds a View in Jira action', () => {
    const result = buildRcaCard({ title: 'Daily RCA', issues: sampleIssues })
    const hasJiraAction = result.actions.some(
      (a) => a.url === 'https://jira.example.com/browse/QA-123'
    )
    expect(hasJiraAction).toBe(true)
  })

  it('creates mention entity for assignee', () => {
    const result = buildRcaCard({ title: 'Daily RCA', issues: sampleIssues })
    expect(result.mentionEntities).toHaveLength(1)
    expect(result.mentionEntities[0].mentioned.id).toBe('dev@company.com')
  })

  it('handles multiple issues in card', () => {
    const multiIssues = [
      { ...sampleIssues[0] },
      { ...sampleIssues[0], issueKey: 'QA-456', jiraUrl: 'https://jira.example.com/browse/QA-456', assignee: 'dev2@company.com' },
    ]
    const result = buildRcaCard({ title: 'Multi RCA', issues: multiIssues })
    const bodyText = JSON.stringify(result.body)
    expect(bodyText).toContain('QA-123')
    expect(bodyText).toContain('QA-456')
    expect(result.mentionEntities).toHaveLength(2)
    expect(result.actions).toHaveLength(2)
  })

  it('handles issue without assignee', () => {
    const issueNoAssignee = [{ ...sampleIssues[0], assignee: undefined }]
    expect(() => buildRcaCard({ title: 'RCA', issues: issueNoAssignee })).not.toThrow()
    const result = buildRcaCard({ title: 'RCA', issues: issueNoAssignee })
    expect(result.mentionEntities).toHaveLength(0)
  })
})
