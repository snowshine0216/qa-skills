import { describe, it, expect } from 'vitest'
import { buildReport, groupByVerdict } from '../consolidate-report.mjs'

const meta = { view: 'Android Nightly', ciLabel: 'android_ci', runDir: '/output/run-123', timestamp: '20260407T120000' }

function makeVerdict(jobName, verdict, confidence = 'high', reason = 'test reason') {
  return { jobName, verdict, confidence, reason, label: `${jobName}/login`, image_description: 'desc' }
}

const sampleVerdicts = [
  makeVerdict('JobA', 'real_failure'),
  makeVerdict('JobB', 'false_alarm'),
  makeVerdict('JobC', 'update_baseline'),
  makeVerdict('JobD', 'unknown'),
]

// ─── groupByVerdict ──────────────────────────────────────────────────────────

describe('groupByVerdict', () => {
  it('groups verdicts by type', () => {
    const grouped = groupByVerdict(sampleVerdicts)
    expect(grouped.real_failure).toHaveLength(1)
    expect(grouped.false_alarm).toHaveLength(1)
    expect(grouped.update_baseline).toHaveLength(1)
    expect(grouped.unknown).toHaveLength(1)
  })

  it('returns empty arrays for missing verdict types', () => {
    const grouped = groupByVerdict([makeVerdict('JobA', 'real_failure')])
    expect(grouped.false_alarm).toEqual([])
    expect(grouped.update_baseline).toEqual([])
    expect(grouped.unknown).toEqual([])
  })
})

// ─── buildReport ─────────────────────────────────────────────────────────────

describe('buildReport', () => {
  it('includes view name in title', () => {
    const report = buildReport(sampleVerdicts, [], meta)
    expect(report).toContain('Android Nightly')
  })

  it('includes all 6 sections', () => {
    const report = buildReport(sampleVerdicts, [], meta)
    expect(report).toContain('## Overview')
    expect(report).toContain('## Real Failures')
    expect(report).toContain('## Intentional Changes')
    expect(report).toContain('## Needs Human Review')
    expect(report).toContain('## False Alarms')
    expect(report).toContain('## No Images Captured')
  })

  it('overview stats count correctly', () => {
    const report = buildReport(sampleVerdicts, [], meta)
    expect(report).toContain('| Real Failures | 1 |')
    expect(report).toContain('| False Alarms | 1 |')
    expect(report).toContain('| Intentional Changes | 1 |')
    expect(report).toContain('| Needs Human Review | 1 |')
  })

  it('routes real_failure verdicts to Real Failures section', () => {
    const verdicts = [makeVerdict('FailJob', 'real_failure', 'high', 'button missing')]
    const report = buildReport(verdicts, [], meta)
    const realSection = report.split('## Real Failures')[1]?.split('##')[0] ?? ''
    expect(realSection).toContain('FailJob')
  })

  it('routes update_baseline to Intentional Changes section', () => {
    const verdicts = [makeVerdict('BaselineJob', 'update_baseline')]
    const report = buildReport(verdicts, [], meta)
    const section = report.split('## Intentional Changes')[1]?.split('##')[0] ?? ''
    expect(section).toContain('BaselineJob')
  })

  it('routes unknown to Needs Human Review section', () => {
    const verdicts = [makeVerdict('UnknownJob', 'unknown')]
    const report = buildReport(verdicts, [], meta)
    const section = report.split('## Needs Human Review')[1]?.split('##')[0] ?? ''
    expect(section).toContain('UnknownJob')
  })

  it('routes false_alarm to False Alarms section', () => {
    const verdicts = [makeVerdict('FlakeJob', 'false_alarm')]
    const report = buildReport(verdicts, [], meta)
    const section = report.split('## False Alarms')[1]?.split('##')[0] ?? ''
    expect(section).toContain('FlakeJob')
  })

  it('shows noImages jobs in No Images Captured section', () => {
    const noImgJobs = [{ jobName: 'NoImgJob', buildUrl: 'http://ci/job/NoImgJob/5/' }]
    const report = buildReport([], noImgJobs, meta)
    const section = report.split('## No Images Captured')[1] ?? ''
    expect(section).toContain('NoImgJob')
  })

  it('overview counts noImages jobs', () => {
    const noImgJobs = [{ jobName: 'NoImgJob', buildUrl: 'http://ci/job/NoImgJob/5/' }]
    const report = buildReport([], noImgJobs, meta)
    expect(report).toContain('| Jobs with No Images | 1 |')
  })

  it('total failing jobs includes both verdict jobs and noImages jobs', () => {
    const verdicts = [makeVerdict('JobA', 'real_failure')]
    const noImgJobs = [{ jobName: 'NoImgJob', buildUrl: 'http://ci/job/NoImgJob/5/' }]
    const report = buildReport(verdicts, noImgJobs, meta)
    const jobNames = new Set(verdicts.map(v => v.jobName))
    const total = jobNames.size + noImgJobs.length
    expect(report).toContain(`| Total Failing Jobs | ${total} |`)
  })
})
