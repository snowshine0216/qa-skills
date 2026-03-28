import { describe, it, expect } from 'vitest'
import { buildQaSummaryCard } from './qa-summary.mjs'

describe('buildQaSummaryCard', () => {
  it('returns body, empty actions, and empty mentionEntities', () => {
    const result = buildQaSummaryCard({ date: '2026-03-28', totalIssues: 10, resolved: 5, newDefects: 3, rcaCount: 2 })
    expect(Array.isArray(result.body)).toBe(true)
    expect(result.actions).toEqual([])
    expect(result.mentionEntities).toEqual([])
  })

  it('includes date in the title block', () => {
    const result = buildQaSummaryCard({ date: '2026-03-28', totalIssues: 10, resolved: 5, newDefects: 3, rcaCount: 2 })
    expect(JSON.stringify(result.body)).toContain('2026-03-28')
  })

  it('includes all metrics in body', () => {
    const result = buildQaSummaryCard({ date: '2026-03-28', totalIssues: 42, resolved: 10, newDefects: 5, rcaCount: 8 })
    const bodyText = JSON.stringify(result.body)
    expect(bodyText).toContain('42')
    expect(bodyText).toContain('10')
    expect(bodyText).toContain('5')
    expect(bodyText).toContain('8')
  })

  it('shows increasing trend when newDefects > resolved', () => {
    const result = buildQaSummaryCard({ date: '2026-03-28', totalIssues: 10, resolved: 2, newDefects: 5, rcaCount: 1 })
    expect(JSON.stringify(result.body)).toContain('increasing')
  })

  it('shows improving trend when newDefects <= resolved', () => {
    const result = buildQaSummaryCard({ date: '2026-03-28', totalIssues: 10, resolved: 5, newDefects: 3, rcaCount: 2 })
    expect(JSON.stringify(result.body)).toContain('improving')
  })

  it('is pure — same input produces same output', () => {
    const input = { date: '2026-03-28', totalIssues: 10, resolved: 5, newDefects: 3, rcaCount: 2 }
    expect(buildQaSummaryCard(input)).toEqual(buildQaSummaryCard(input))
  })
})
