import { describe, it, expect } from 'vitest'
import { buildFeishuRcaCard } from './rca-notification.mjs'

const sampleIssues = [
  {
    issueKey: 'QA-123',
    rootCause: 'Null pointer in payment service',
    impact: 'Checkout failed for 5% of users',
    recommendation: 'Add null check before payment.process()',
    jiraUrl: 'https://jira.example.com/browse/QA-123',
    assignee: 'u_abc123',
  },
]

describe('buildFeishuRcaCard', () => {
  it('returns header and elements', () => {
    const result = buildFeishuRcaCard({ title: 'Daily RCA', issues: sampleIssues })
    expect(result).toHaveProperty('header')
    expect(result).toHaveProperty('elements')
    expect(Array.isArray(result.elements)).toBe(true)
  })

  it('sets header title to the provided title', () => {
    const result = buildFeishuRcaCard({ title: 'Daily RCA', issues: sampleIssues })
    expect(result.header.title.content).toBe('Daily RCA')
  })

  it('uses blue template for header', () => {
    const result = buildFeishuRcaCard({ title: 'RCA', issues: sampleIssues })
    expect(result.header.template).toBe('blue')
  })

  it('includes issue key in elements', () => {
    const result = buildFeishuRcaCard({ title: 'RCA', issues: sampleIssues })
    expect(JSON.stringify(result.elements)).toContain('QA-123')
  })

  it('includes root cause and recommendation in elements', () => {
    const result = buildFeishuRcaCard({ title: 'RCA', issues: sampleIssues })
    const text = JSON.stringify(result.elements)
    expect(text).toContain('Null pointer in payment service')
    expect(text).toContain('Add null check before payment.process()')
  })

  it('includes a Jira link button', () => {
    const result = buildFeishuRcaCard({ title: 'RCA', issues: sampleIssues })
    expect(JSON.stringify(result.elements)).toContain('https://jira.example.com/browse/QA-123')
  })

  it('mentions assignee when provided', () => {
    const result = buildFeishuRcaCard({ title: 'RCA', issues: sampleIssues })
    expect(JSON.stringify(result.elements)).toContain('u_abc123')
  })

  it('shows Unassigned when assignee is absent', () => {
    const issues = [{ ...sampleIssues[0], assignee: undefined }]
    const result = buildFeishuRcaCard({ title: 'RCA', issues })
    expect(JSON.stringify(result.elements)).toContain('Unassigned')
  })

  it('handles multiple issues', () => {
    const multiIssues = [
      { ...sampleIssues[0] },
      { ...sampleIssues[0], issueKey: 'QA-456', jiraUrl: 'https://jira.example.com/browse/QA-456' },
    ]
    const result = buildFeishuRcaCard({ title: 'Multi RCA', issues: multiIssues })
    const text = JSON.stringify(result.elements)
    expect(text).toContain('QA-123')
    expect(text).toContain('QA-456')
  })

  it('is pure — same input produces same output', () => {
    const a = buildFeishuRcaCard({ title: 'RCA', issues: sampleIssues })
    const b = buildFeishuRcaCard({ title: 'RCA', issues: sampleIssues })
    expect(a).toEqual(b)
  })
})
