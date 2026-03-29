import { describe, it, expect } from 'vitest'
import { buildQaPlanCard } from '../lib/buildQaPlanCard.mjs'

describe('buildQaPlanCard', () => {
  it('returns body, actions, mentionEntities', () => {
    const result = buildQaPlanCard({ issueKey: 'BCIN-1', summaryContent: 'Summary', planUrl: '' })
    expect(result).toHaveProperty('body')
    expect(result).toHaveProperty('actions')
    expect(result.mentionEntities).toEqual([])
  })

  it('body contains issue key in heading and fact set', () => {
    const result = buildQaPlanCard({ issueKey: 'BCIN-42', summaryContent: 'ok', planUrl: '' })
    const heading = result.body[0]
    expect(JSON.stringify(heading)).toContain('BCIN-42')
    const facts = result.body[2]
    expect(JSON.stringify(facts)).toContain('BCIN-42')
  })

  it('truncates summaryContent to 500 chars', () => {
    const long = 'x'.repeat(600)
    const result = buildQaPlanCard({ issueKey: 'X-1', summaryContent: long, planUrl: '' })
    const summaryBlock = result.body[1]
    expect(JSON.stringify(summaryBlock)).not.toContain('x'.repeat(501))
  })

  it('includes View QA Plan action when planUrl provided', () => {
    const result = buildQaPlanCard({ issueKey: 'X-1', summaryContent: 'ok', planUrl: 'https://example.com/plan' })
    expect(result.actions).toHaveLength(1)
    expect(JSON.stringify(result.actions[0])).toContain('https://example.com/plan')
  })

  it('has no actions when planUrl is empty', () => {
    const result = buildQaPlanCard({ issueKey: 'X-1', summaryContent: 'ok', planUrl: '' })
    expect(result.actions).toHaveLength(0)
  })

  it('uses — for scenarioCount when undefined', () => {
    const result = buildQaPlanCard({ issueKey: 'X-1', summaryContent: 'ok', planUrl: '' })
    expect(JSON.stringify(result.body[2])).toContain('—')
  })

  it('includes scenarioCount when provided', () => {
    const result = buildQaPlanCard({ issueKey: 'X-1', summaryContent: 'ok', planUrl: '', scenarioCount: 12 })
    expect(JSON.stringify(result.body[2])).toContain('12')
  })
})
