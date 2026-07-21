import { describe, it, expect } from 'vitest'
import { buildQaPlanCard } from '../../lib/notify/buildQaPlanCard.mjs'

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

  describe('pending-review warning element (Item 5.5)', () => {
    const PENDING = { slug: 'capability-matrix-advanced-sort-a1b2c3d4', path: 'knowledge/domain/capability-matrix-advanced-sort-a1b2c3d4.md' }

    it('renders no extra body element when pendingReview is absent (backward compatible)', () => {
      const result = buildQaPlanCard({ issueKey: 'X-1', summaryContent: 'ok', planUrl: '' })
      expect(result.body).toHaveLength(3)
    })

    it('renders a DEDICATED warning TextBlock naming the real slug, independent of summaryContent length', () => {
      const longSummary = 'x'.repeat(600) // would otherwise be truncated away at 500 chars
      const result = buildQaPlanCard({ issueKey: 'BCIN-8337', summaryContent: longSummary, planUrl: '', pendingReview: PENDING })
      expect(result.body).toHaveLength(4)
      const warningBlock = result.body[3]
      expect(warningBlock.type).toBe('TextBlock')
      expect(warningBlock.color).toBe('Warning')
      expect(warningBlock.text).toContain(PENDING.slug)
      expect(warningBlock.text).toContain('UNREVIEWED draft')
      expect(warningBlock.text).toContain('node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs promote --feature BCIN-8337 --slug ' + PENDING.slug)
    })
  })
})
