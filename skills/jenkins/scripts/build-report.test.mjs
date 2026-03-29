import { describe, it, expect } from 'vitest'
import { buildReport, categorizeResults, buildOverview } from './build-report.mjs'

const sampleResults = [
  { classification: 'real_regression', confidence: 0.95, testName: 'testLogin', reasoning: 'Button moved', jobName: 'job1', jobUrl: 'https://jenkins.example.com/job/job1/1' },
  { classification: 'environment_flake', confidence: 0.8, testName: 'testSignup', reasoning: 'Font rendering', jobName: 'job2', jobUrl: 'https://jenkins.example.com/job/job2/1' },
  { classification: 'needs_human_review', confidence: 0.4, testName: 'testDashboard', reasoning: 'Unclear diff', jobName: 'job3', jobUrl: 'https://jenkins.example.com/job/job3/1' },
  { classification: 'false_alarm', confidence: 0.9, testName: 'testProfile', reasoning: 'No visible diff', jobName: 'job4', jobUrl: 'https://jenkins.example.com/job/job4/1' },
]

describe('categorizeResults', () => {
  it('groups results by classification type', () => {
    const groups = categorizeResults(sampleResults)
    expect(groups.real_regression).toHaveLength(1)
    expect(groups.environment_flake).toHaveLength(1)
    expect(groups.needs_human_review).toHaveLength(1)
    expect(groups.false_alarm).toHaveLength(1)
  })

  it('sorts by confidence within groups (highest first)', () => {
    const results = [
      { classification: 'real_regression', confidence: 0.6, testName: 'a' },
      { classification: 'real_regression', confidence: 0.95, testName: 'b' },
      { classification: 'real_regression', confidence: 0.8, testName: 'c' },
    ]
    const groups = categorizeResults(results)
    expect(groups.real_regression[0].confidence).toBe(0.95)
    expect(groups.real_regression[1].confidence).toBe(0.8)
    expect(groups.real_regression[2].confidence).toBe(0.6)
  })
})

describe('buildOverview', () => {
  it('computes correct counts', () => {
    const overview = buildOverview(sampleResults, { totalJobs: 10, failedJobs: 4 })
    expect(overview.totalJobs).toBe(10)
    expect(overview.failedJobs).toBe(4)
    expect(overview.imagesAnalyzed).toBe(4)
    expect(overview.realRegressions).toBe(1)
    expect(overview.flakes).toBe(1)
    expect(overview.falseAlarms).toBe(1)
    expect(overview.needsReview).toBe(1)
  })
})

describe('buildReport', () => {
  it('with mixed classifications groups correctly', () => {
    const report = buildReport(sampleResults, { totalJobs: 10, failedJobs: 4, timestamp: '2026-03-29T00:00:00Z' })
    expect(report).toContain('## Needs Human Review')
    expect(report).toContain('## Real Regressions')
    expect(report).toContain('## Environment Failures / False Alarms')
    expect(report).toContain('1 real regressions')
  })

  it('with empty results returns no failures message', () => {
    const report = buildReport([], { timestamp: '2026-03-29T00:00:00Z' })
    expect(report).toContain('No failures found')
  })

  it('includes Jenkins URLs as markdown links', () => {
    const report = buildReport(sampleResults, { timestamp: '2026-03-29T00:00:00Z' })
    expect(report).toContain('[Build](https://jenkins.example.com/job/job1/1)')
  })
})
