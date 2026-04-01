import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, it, expect } from 'vitest'
import { buildConsolidatedReport, loadFinalFailures } from '../consolidate-reports.mjs'

const makeJob = (overrides = {}) => ({
  group: 'web-dossier',
  jobName: 'LibraryWeb_Report_Execution',
  ciUrl: 'http://ci.example.com',
  buildNumber: 42,
  buildUrl: 'http://ci.example.com/job/LibraryWeb_Report_Execution/42/',
  status: 'passed',
  failures: [],
  ...overrides,
})

const makeFailure = (tcId, verdict) => ({ tcId, verdict: { verdict } })

describe('buildConsolidatedReport — overall statistics', () => {
  it('counts all statuses correctly', () => {
    const jobs = [
      makeJob({ status: 'passed' }),
      makeJob({ status: 'passed' }),
      makeJob({ status: 'failed', failures: [] }),
      makeJob({ status: 'running', failures: [] }),
      makeJob({ status: 'aborted' }),
      makeJob({ status: 'not_found' }),
    ]
    const report = buildConsolidatedReport(jobs, '11.60400.0106', '2026-04-01T00:00:00.000Z')
    expect(report).toContain('| Total Jobs    | 6 |')
    expect(report).toContain('| Passed        | 2 |')
    expect(report).toContain('| Failed        | 1 |')
    expect(report).toContain('| Running       | 1 |')
    expect(report).toContain('| Aborted       | 1 |')
    expect(report).toContain('| Not Found     | 1 |')
  })

  it('counts script fixes across all failed/running jobs', () => {
    const jobs = [
      makeJob({ status: 'failed', failures: [makeFailure('tc1', 'fix_script'), makeFailure('tc2', 'fix_script')] }),
      makeJob({ status: 'running', failures: [makeFailure('tc3', 'fix_script')] }),
      makeJob({ status: 'passed' }),
    ]
    const report = buildConsolidatedReport(jobs, '1.0', '2026-04-01T00:00:00.000Z')
    expect(report).toContain('| Script Fixes  | 3 |')
  })

  it('counts update_baseline verdicts in statistics', () => {
    const jobs = [
      makeJob({ status: 'failed', failures: [makeFailure('tc1', 'update_baseline'), makeFailure('tc2', 'update_baseline')] }),
    ]
    const report = buildConsolidatedReport(jobs, '1.0', '2026-04-01T00:00:00.000Z')
    expect(report).toContain('| Update Baselines | 2 |')
  })

  it('shows 0 script fixes when no failures have fix_script verdict', () => {
    const jobs = [makeJob({ status: 'failed', failures: [makeFailure('tc1', 'known_flake')] })]
    const report = buildConsolidatedReport(jobs, '1.0', '2026-04-01T00:00:00.000Z')
    expect(report).toContain('| Script Fixes  | 0 |')
  })

  it('final-failures missing (no failures property) treated as 0 failures', () => {
    const jobs = [{ group: 'g', jobName: 'J', ciUrl: 'http://ci', buildNumber: 1, buildUrl: 'http://ci/1/', status: 'failed' }]
    const report = buildConsolidatedReport(jobs, '1.0', '2026-04-01T00:00:00.000Z')
    expect(report).toContain('| Script Fixes  | 0 |')
  })
})

describe('buildConsolidatedReport — header', () => {
  it('includes version and timestamp in header', () => {
    const jobs = [makeJob()]
    const report = buildConsolidatedReport(jobs, '11.60400.0106', '2026-04-01T00:00:00.000Z')
    expect(report).toContain('# CI Batch Report — v11.60400.0106 — 2026-04-01T00:00:00.000Z')
  })
})

describe('buildConsolidatedReport — conditional sections', () => {
  it('all-passed: no failed/running/aborted/not_found sections', () => {
    const jobs = [
      makeJob({ status: 'passed', jobName: 'JobA', buildUrl: 'http://ci/1/' }),
      makeJob({ status: 'passed', jobName: 'JobB', buildUrl: 'http://ci/2/' }),
    ]
    const report = buildConsolidatedReport(jobs, '1.0', '2026-04-01T00:00:00.000Z')
    expect(report).not.toContain('## Failed Job Details')
    expect(report).not.toContain('## Running Job Details')
    expect(report).not.toContain('## Aborted Job Details')
    expect(report).not.toContain('## Not Found Jobs')
    expect(report).toContain('## Passed Job Details')
  })

  it('renders failed job details section when there are failed jobs', () => {
    const jobs = [
      makeJob({
        status: 'failed',
        group: 'g1',
        jobName: 'FailJob',
        ciUrl: 'http://ci',
        buildUrl: 'http://ci/job/FailJob/5/',
        failures: [makeFailure('tc99', 'fix_script')],
      }),
    ]
    const report = buildConsolidatedReport(jobs, '1.0', '2026-04-01T00:00:00.000Z')
    expect(report).toContain('## Failed Job Details')
    expect(report).toContain('### g1 / FailJob')
    expect(report).toContain('| TC ID | Spec File | Failure Type | Verdict | Action | Justification | Spectre Link |')
    expect(report).toContain('tc99')
    expect(report).toContain('Script error')
    expect(report).toContain('True failure')
    expect(report).toContain('fix script')
  })

  it('renders 7-column table with image comparison failure details', () => {
    const failure = {
      tcId: 'TC001',
      specFile: 'foo.spec.js',
      errorMsg: 'image diff',
      spectreUrl: 'http://spectre.example.com/projects/x/runs/1#test_999',
      verdict: { verdict: 'update_baseline', reason: 'intentional UI change' },
    }
    const jobs = [makeJob({ status: 'failed', failures: [failure] })]
    const report = buildConsolidatedReport(jobs, '1.0', '2026-04-01T00:00:00.000Z')
    expect(report).toContain('| TC001 | foo.spec.js | Image comparison | Intentional change | update baseline | intentional UI change | [view](http://spectre.example.com/projects/x/runs/1#999) |')
  })

  it('non-spectre failure always returns True failure verdict regardless of verdict.verdict value', () => {
    const failure = { tcId: 'TC002', specFile: 'bar.spec.js', verdict: { verdict: 'update_baseline' } }
    const jobs = [makeJob({ status: 'failed', failures: [failure] })]
    const report = buildConsolidatedReport(jobs, '1.0', '2026-04-01T00:00:00.000Z')
    expect(report).toContain('True failure')
    expect(report).toContain('fix script')
    expect(report).not.toContain('Intentional change')
  })

  it('renders running section when there are running jobs', () => {
    const jobs = [makeJob({ status: 'running', buildUrl: 'http://ci/running/1/' })]
    const report = buildConsolidatedReport(jobs, '1.0', '2026-04-01T00:00:00.000Z')
    expect(report).toContain('## Running Job Details')
    expect(report).toContain('Build in progress — partial analysis')
  })

  it('renders aborted section when there are aborted jobs', () => {
    const jobs = [makeJob({ status: 'aborted', buildUrl: 'http://ci/aborted/1/' })]
    const report = buildConsolidatedReport(jobs, '1.0', '2026-04-01T00:00:00.000Z')
    expect(report).toContain('## Aborted Job Details')
    expect(report).toContain('Build aborted — may indicate infra flake')
  })

  it('renders not found section with version in note', () => {
    const jobs = [makeJob({ status: 'not_found', buildUrl: undefined })]
    const report = buildConsolidatedReport(jobs, '11.99999.0001', '2026-04-01T00:00:00.000Z')
    expect(report).toContain('## Not Found Jobs')
    expect(report).toContain('No build found for version 11.99999.0001 in last 50 builds')
  })

  it('does not render passed section when all jobs failed', () => {
    const jobs = [makeJob({ status: 'failed', failures: [] })]
    const report = buildConsolidatedReport(jobs, '1.0', '2026-04-01T00:00:00.000Z')
    expect(report).not.toContain('## Passed Job Details')
  })

  it('mix of statuses renders correct sections', () => {
    const jobs = [
      makeJob({ status: 'passed', jobName: 'PassedJob', buildUrl: 'http://ci/p/' }),
      makeJob({ status: 'failed', jobName: 'FailedJob', buildUrl: 'http://ci/f/', failures: [] }),
      makeJob({ status: 'not_found', jobName: 'MissingJob', buildUrl: undefined }),
    ]
    const report = buildConsolidatedReport(jobs, '2.0', '2026-04-01T00:00:00.000Z')
    expect(report).toContain('## Passed Job Details')
    expect(report).toContain('## Failed Job Details')
    expect(report).toContain('## Not Found Jobs')
    expect(report).not.toContain('## Running Job Details')
    expect(report).not.toContain('## Aborted Job Details')
  })
})

describe('loadFinalFailures', () => {
  it('returns [] when file does not exist', () => {
    const result = loadFinalFailures('/nonexistent/path', 'SomeJob', 42)
    expect(result).toEqual([])
  })

  it('returns [] when file is empty', () => {
    const root = mkdtempSync(join(tmpdir(), 'ci-batch-test-'))
    const dir = join(root, 'output/analyze-job-report/SomeJob_1')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'final-failures.json'), '')
    expect(loadFinalFailures(root, 'SomeJob', 1)).toEqual([])
  })

  it('returns [] when file contains invalid JSON', () => {
    const root = mkdtempSync(join(tmpdir(), 'ci-batch-test-'))
    const dir = join(root, 'output/analyze-job-report/SomeJob_2')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'final-failures.json'), 'not json')
    expect(loadFinalFailures(root, 'SomeJob', 2)).toEqual([])
  })

  it('returns parsed array when file is valid', () => {
    const root = mkdtempSync(join(tmpdir(), 'ci-batch-test-'))
    const dir = join(root, 'output/analyze-job-report/MyJob_10')
    mkdirSync(dir, { recursive: true })
    const data = [{ tcId: 'tc1', verdict: { verdict: 'fix_script' } }]
    writeFileSync(join(dir, 'final-failures.json'), JSON.stringify(data))
    expect(loadFinalFailures(root, 'MyJob', 10)).toEqual(data)
  })
})
