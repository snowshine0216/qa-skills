import { describe, it, expect } from 'vitest'
import { buildFeishuDefectAlertCard } from './defect-alert.mjs'

const sampleDefects = [
  { issueKey: 'QA-1', summary: 'Login crash', status: 'Open' },
  { issueKey: 'QA-2', summary: 'Payment timeout', status: 'In Progress' },
]

describe('buildFeishuDefectAlertCard', () => {
  it('returns header and elements', () => {
    const result = buildFeishuDefectAlertCard({ defects: sampleDefects, priority: 'Critical', jiraBaseUrl: 'https://jira.example.com' })
    expect(result).toHaveProperty('header')
    expect(result).toHaveProperty('elements')
    expect(Array.isArray(result.elements)).toBe(true)
  })

  it('includes priority and defect count in elements', () => {
    const result = buildFeishuDefectAlertCard({ defects: sampleDefects, priority: 'High', jiraBaseUrl: 'https://jira.example.com' })
    expect(JSON.stringify(result.elements)).toContain('High')
    expect(JSON.stringify(result.elements)).toContain('2')
  })

  it('sets header title with priority', () => {
    const result = buildFeishuDefectAlertCard({ defects: sampleDefects, priority: 'Critical', jiraBaseUrl: 'https://jira.example.com' })
    expect(result.header.title.content).toContain('Critical')
  })

  it('uses red template for Critical priority', () => {
    const result = buildFeishuDefectAlertCard({ defects: sampleDefects, priority: 'Critical', jiraBaseUrl: 'https://jira.example.com' })
    expect(result.header.template).toBe('red')
  })

  it('uses grey template for unknown priority', () => {
    const result = buildFeishuDefectAlertCard({ defects: sampleDefects, priority: 'Unknown', jiraBaseUrl: 'https://jira.example.com' })
    expect(result.header.template).toBe('grey')
  })

  it('includes defect summaries in elements', () => {
    const result = buildFeishuDefectAlertCard({ defects: sampleDefects, priority: 'High', jiraBaseUrl: 'https://jira.example.com' })
    const text = JSON.stringify(result.elements)
    expect(text).toContain('Login crash')
    expect(text).toContain('Payment timeout')
  })

  it('includes Jira links for each defect', () => {
    const result = buildFeishuDefectAlertCard({ defects: sampleDefects, priority: 'High', jiraBaseUrl: 'https://jira.example.com' })
    const text = JSON.stringify(result.elements)
    expect(text).toContain('https://jira.example.com/browse/QA-1')
    expect(text).toContain('https://jira.example.com/browse/QA-2')
  })

  it('shows Open as default status when status is absent', () => {
    const defects = [{ issueKey: 'QA-X', summary: 'Bug' }]
    const result = buildFeishuDefectAlertCard({ defects, priority: 'Low', jiraBaseUrl: 'https://jira.example.com' })
    expect(JSON.stringify(result.elements)).toContain('Open')
  })

  it('is pure — same input produces same output', () => {
    const input = { defects: sampleDefects, priority: 'High', jiraBaseUrl: 'https://jira.example.com' }
    expect(buildFeishuDefectAlertCard(input)).toEqual(buildFeishuDefectAlertCard(input))
  })
})
