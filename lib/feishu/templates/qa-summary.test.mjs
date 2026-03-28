import { describe, it, expect } from 'vitest'
import { buildFeishuQaSummaryCard } from './qa-summary.mjs'

describe('buildFeishuQaSummaryCard', () => {
  it('returns header and elements', () => {
    const result = buildFeishuQaSummaryCard({ date: '2026-03-28', totalIssues: 10, resolved: 5, newDefects: 3, rcaCount: 2 })
    expect(result).toHaveProperty('header')
    expect(result).toHaveProperty('elements')
    expect(Array.isArray(result.elements)).toBe(true)
  })

  it('includes date in the header title', () => {
    const result = buildFeishuQaSummaryCard({ date: '2026-03-28', totalIssues: 10, resolved: 5, newDefects: 3, rcaCount: 2 })
    expect(result.header.title.content).toContain('2026-03-28')
  })

  it('includes all metrics in elements', () => {
    const result = buildFeishuQaSummaryCard({ date: '2026-03-28', totalIssues: 42, resolved: 10, newDefects: 5, rcaCount: 8 })
    const text = JSON.stringify(result.elements)
    expect(text).toContain('42')
    expect(text).toContain('10')
    expect(text).toContain('5')
    expect(text).toContain('8')
  })

  it('shows increasing trend and red template when newDefects > resolved', () => {
    const result = buildFeishuQaSummaryCard({ date: '2026-03-28', totalIssues: 10, resolved: 2, newDefects: 5, rcaCount: 1 })
    expect(JSON.stringify(result.elements)).toContain('increasing')
    expect(result.header.template).toBe('red')
  })

  it('shows improving trend and green template when newDefects <= resolved', () => {
    const result = buildFeishuQaSummaryCard({ date: '2026-03-28', totalIssues: 10, resolved: 5, newDefects: 3, rcaCount: 2 })
    expect(JSON.stringify(result.elements)).toContain('improving')
    expect(result.header.template).toBe('green')
  })

  it('is pure — same input produces same output', () => {
    const input = { date: '2026-03-28', totalIssues: 10, resolved: 5, newDefects: 3, rcaCount: 2 }
    expect(buildFeishuQaSummaryCard(input)).toEqual(buildFeishuQaSummaryCard(input))
  })
})
