import { describe, it, expect } from 'vitest'
import { riskRank, RISK_ORDER, extractSection } from '../lib/build_aggregate_report.mjs'

describe('riskRank', () => {
  it('ranks critical as 0 (highest priority)', () => {
    expect(riskRank('critical')).toBe(0)
  })

  it('ranks in order: critical < high < medium < low < unknown', () => {
    expect(riskRank('critical')).toBeLessThan(riskRank('high'))
    expect(riskRank('high')).toBeLessThan(riskRank('medium'))
    expect(riskRank('medium')).toBeLessThan(riskRank('low'))
    expect(riskRank('low')).toBeLessThan(riskRank('unknown'))
  })

  it('is case-insensitive', () => {
    expect(riskRank('HIGH')).toBe(riskRank('high'))
    expect(riskRank('Critical')).toBe(riskRank('critical'))
  })

  it('returns unknown rank for null or undefined', () => {
    expect(riskRank(null)).toBe(RISK_ORDER.unknown)
    expect(riskRank(undefined)).toBe(RISK_ORDER.unknown)
  })

  it('sorts defect array correctly by risk', () => {
    const defects = [
      { key: 'A', risk_level: 'medium' },
      { key: 'B', risk_level: 'critical' },
      { key: 'C', risk_level: 'high' },
      { key: 'D', risk_level: 'low' },
    ]
    const sorted = [...defects].sort((a, b) => riskRank(a.risk_level) - riskRank(b.risk_level))
    expect(sorted.map((d) => d.key)).toEqual(['B', 'C', 'A', 'D'])
  })
})

describe('extractSection', () => {
  const sampleMarkdown = `
# Testing Plan

## Functional Coverage

Step 1: Navigate to login page
Step 2: Enter credentials
Step 3: Verify success message

## Exploratory Testing

- Test edge case with special characters
- Test with empty password

## FC Risk Summary

Risk is high.
`.trim()

  it('extracts content under a matching heading', () => {
    const result = extractSection(sampleMarkdown, 'Functional Coverage')
    expect(result).toContain('Step 1: Navigate to login page')
    expect(result).toContain('Step 3: Verify success message')
  })

  it('stops extraction at the next heading', () => {
    const result = extractSection(sampleMarkdown, 'Functional Coverage')
    expect(result).not.toContain('Exploratory Testing')
  })

  it('extracts the last section (no following heading)', () => {
    const result = extractSection(sampleMarkdown, 'FC Risk Summary')
    expect(result).toBe('Risk is high.')
  })

  it('returns empty string when heading not found', () => {
    const result = extractSection(sampleMarkdown, 'Nonexistent Section')
    expect(result).toBe('')
  })

  it('is case-insensitive for heading matching', () => {
    const result = extractSection(sampleMarkdown, 'functional coverage')
    expect(result).toContain('Step 1')
  })

  it('returns empty string for empty markdown', () => {
    expect(extractSection('', 'Anything')).toBe('')
  })

  it('matches numbered headings (e.g. "## 3. Functional Coverage (FC) Steps")', () => {
    const md = `## 3. Functional Coverage (FC) Steps\n\nStep 1\nStep 2\n\n## 4. Exploratory Testing\n\nExplore.`
    const result = extractSection(md, 'Functional Coverage')
    expect(result).toContain('Step 1')
    expect(result).not.toContain('Exploratory Testing')
  })

  it('includes sub-headings and their content within the section', () => {
    const md = `## 3. Functional Coverage (FC) Steps\n\n### Core Fix Verification\n\n1. Test item one\n2. Test item two\n\n## 4. Exploratory Testing\n\nExplore.`
    const result = extractSection(md, 'Functional Coverage')
    expect(result).toContain('Core Fix Verification')
    expect(result).toContain('Test item one')
    expect(result).not.toContain('Exploratory Testing')
  })
})
