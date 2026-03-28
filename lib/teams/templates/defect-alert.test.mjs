import { describe, it, expect } from 'vitest'
import { buildDefectAlertCard } from './defect-alert.mjs'

const sampleDefects = [
  { issueKey: 'QA-1', summary: 'Login crash', component: 'Auth', status: 'Open' },
  { issueKey: 'QA-2', summary: 'Payment timeout', component: 'Billing', status: 'In Progress' },
]

describe('buildDefectAlertCard', () => {
  it('returns body, actions, and empty mentionEntities', () => {
    const result = buildDefectAlertCard({ defects: sampleDefects, priority: 'Critical', jiraBaseUrl: 'https://jira.example.com' })
    expect(Array.isArray(result.body)).toBe(true)
    expect(Array.isArray(result.actions)).toBe(true)
    expect(result.mentionEntities).toEqual([])
  })

  it('includes priority in the card body title', () => {
    const result = buildDefectAlertCard({ defects: sampleDefects, priority: 'High', jiraBaseUrl: 'https://jira.example.com' })
    expect(JSON.stringify(result.body)).toContain('High')
  })

  it('includes defect count in body', () => {
    const result = buildDefectAlertCard({ defects: sampleDefects, priority: 'Critical', jiraBaseUrl: 'https://jira.example.com' })
    expect(JSON.stringify(result.body)).toContain('2')
  })

  it('includes defect summaries in body', () => {
    const result = buildDefectAlertCard({ defects: sampleDefects, priority: 'Critical', jiraBaseUrl: 'https://jira.example.com' })
    const bodyText = JSON.stringify(result.body)
    expect(bodyText).toContain('Login crash')
    expect(bodyText).toContain('Payment timeout')
  })

  it('adds a View action per defect with issueKey', () => {
    const result = buildDefectAlertCard({ defects: sampleDefects, priority: 'Critical', jiraBaseUrl: 'https://jira.example.com' })
    expect(result.actions).toHaveLength(2)
    expect(result.actions[0].url).toBe('https://jira.example.com/browse/QA-1')
    expect(result.actions[1].url).toBe('https://jira.example.com/browse/QA-2')
  })

  it('skips action for defect without issueKey', () => {
    const defects = [{ summary: 'No key defect' }]
    const result = buildDefectAlertCard({ defects, priority: 'Low', jiraBaseUrl: 'https://jira.example.com' })
    expect(result.actions).toHaveLength(0)
  })

  it('falls back to Default color for unknown priority', () => {
    expect(() => buildDefectAlertCard({ defects: sampleDefects, priority: 'Unknown', jiraBaseUrl: 'https://jira.example.com' })).not.toThrow()
  })

  it('uses Unknown for missing component', () => {
    const defects = [{ issueKey: 'QA-3', summary: 'Bug' }]
    const result = buildDefectAlertCard({ defects, priority: 'Medium', jiraBaseUrl: 'https://jira.example.com' })
    expect(JSON.stringify(result.body)).toContain('Unknown')
  })

  it('is pure — same input produces same output', () => {
    const a = buildDefectAlertCard({ defects: sampleDefects, priority: 'High', jiraBaseUrl: 'https://jira.example.com' })
    const b = buildDefectAlertCard({ defects: sampleDefects, priority: 'High', jiraBaseUrl: 'https://jira.example.com' })
    expect(a).toEqual(b)
  })
})
