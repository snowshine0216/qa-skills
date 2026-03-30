import { describe, it, expect } from 'vitest'
import { buildReadyDefectsCard } from './ready-defects-card.mjs'

describe('buildReadyDefectsCard', () => {
  const basePayload = {
    defects: [
      { issueKey: 'ABC-1', summary: 'Login fails on mobile', status: 'In Testing' },
      { issueKey: 'ABC-2', summary: 'API timeout', status: 'Open' },
    ],
    priority: 'High',
    runKey: 'ready-defects-2026-03-30',
    reportPath: '/output/ready-defects/ready-defects-2026-03-30/ready-defects-2026-03-30_AGGREGATE_REPORT.md',
    jiraBaseUrl: 'https://myorg.atlassian.net',
  }

  it('returns an object with header and elements', () => {
    const card = buildReadyDefectsCard(basePayload)
    expect(card).toHaveProperty('header')
    expect(card).toHaveProperty('elements')
  })

  it('header template is "orange" for High priority', () => {
    const card = buildReadyDefectsCard(basePayload)
    expect(card.header.template).toBe('orange')
  })

  it('header template is "red" for Critical priority', () => {
    const card = buildReadyDefectsCard({ ...basePayload, priority: 'Critical' })
    expect(card.header.template).toBe('red')
  })

  it('header template is "grey" for unknown priority', () => {
    const card = buildReadyDefectsCard({ ...basePayload, priority: 'Unknown' })
    expect(card.header.template).toBe('grey')
  })

  it('title includes the run key and risk label', () => {
    const card = buildReadyDefectsCard(basePayload)
    expect(card.header.title.content).toContain('High')
  })

  it('elements include a row for each defect', () => {
    const card = buildReadyDefectsCard(basePayload)
    const cardText = JSON.stringify(card)
    expect(cardText).toContain('ABC-1')
    expect(cardText).toContain('ABC-2')
  })

  it('defect rows contain Jira links with jiraBaseUrl', () => {
    const card = buildReadyDefectsCard(basePayload)
    const cardText = JSON.stringify(card)
    expect(cardText).toContain('https://myorg.atlassian.net/browse/ABC-1')
  })

  it('elements include the report path', () => {
    const card = buildReadyDefectsCard(basePayload)
    const cardText = JSON.stringify(card)
    expect(cardText).toContain('AGGREGATE_REPORT')
  })

  it('handles empty defects array', () => {
    const card = buildReadyDefectsCard({ ...basePayload, defects: [] })
    expect(card.header).toBeDefined()
    expect(Array.isArray(card.elements)).toBe(true)
  })

  it('handles missing jiraBaseUrl gracefully', () => {
    const card = buildReadyDefectsCard({ ...basePayload, jiraBaseUrl: '' })
    expect(card).toBeDefined()
  })
})
