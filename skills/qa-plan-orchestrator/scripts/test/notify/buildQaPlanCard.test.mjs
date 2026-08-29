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

  const WARN_ATOMS = [
    { change_id: 'PR-9999', kind: 'named-coordinate-drop', subject: 'Library-Report/authoring' },
    { change_id: 'PR-9999', kind: 'unexercised-fallback', subject: 'pause mode still returns before that branch' },
  ]

  describe('Change-impact findings warn TextBlock', () => {
    it('keeps the QA Plan Ready heading', () => {
      const result = buildQaPlanCard({ issueKey: 'X-1', summaryContent: 'ok', planUrl: '', warnFindings: WARN_ATOMS })
      expect(JSON.stringify(result.body[0])).toContain('QA Plan Ready — X-1')
    })

    it('renders a dedicated warning TextBlock with the same atoms before pending-review', () => {
      const PENDING = { slug: 'capability-matrix-advanced-sort-a1b2c3d4', path: 'knowledge/domain/capability-matrix-advanced-sort-a1b2c3d4.md' }
      const result = buildQaPlanCard({
        issueKey: 'BCIN-8337',
        summaryContent: 'ok',
        planUrl: '',
        pendingReview: PENDING,
        warnFindings: WARN_ATOMS,
      })
      expect(result.body).toHaveLength(5)
      const warnBlock = result.body[3]
      const pendingBlock = result.body[4]
      expect(warnBlock.type).toBe('TextBlock')
      expect(warnBlock.color).toBe('Warning')
      expect(warnBlock.text).toContain('2 unmet on open PRs')
      expect(warnBlock.text).toContain('PR-9999 · named-coordinate-drop · Library-Report/authoring')
      expect(warnBlock.text).toContain('PR-9999 · unexercised-fallback · pause mode still returns before that branch')
      expect(pendingBlock.text).toContain('UNREVIEWED draft')
    })

    it('omits the warn TextBlock when warnFindings is empty', () => {
      const result = buildQaPlanCard({ issueKey: 'X-1', summaryContent: 'ok', planUrl: '' })
      expect(result.body).toHaveLength(3)
      expect(JSON.stringify(result.body)).not.toContain('0 unmet')
      expect(JSON.stringify(result.body)).not.toContain('Change-impact findings')
    })
  })
})
