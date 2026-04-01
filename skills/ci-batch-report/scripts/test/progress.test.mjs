import { describe, it, expect } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { buildProgressEntries, writeProgress } from '../progress.mjs'

const makeJob = (overrides = {}) => ({
  group: 'web-dossier',
  jobName: 'LibraryWeb_Report_Execution',
  buildNumber: 42,
  buildUrl: 'http://ci.example.com/job/LibraryWeb_Report_Execution/42/',
  status: 'failed',
  failures: [],
  ...overrides,
})

const makeFailure = (tcId, verdict) => ({ tcId, verdict: { verdict } })

describe('buildProgressEntries', () => {
  it('returns empty array when no jobs have fix_script verdict', () => {
    const jobs = [
      makeJob({ status: 'failed', failures: [makeFailure('tc1', 'update_baseline')] }),
      makeJob({ status: 'failed', failures: [makeFailure('tc2', 'known_flake')] }),
    ]
    expect(buildProgressEntries(jobs)).toEqual([])
  })

  it('returns empty array when all jobs passed', () => {
    const jobs = [
      makeJob({ status: 'passed', failures: [makeFailure('tc1', 'fix_script')] }),
    ]
    expect(buildProgressEntries(jobs)).toEqual([])
  })

  it('includes failed jobs with at least one fix_script failure', () => {
    const jobs = [
      makeJob({ status: 'failed', jobName: 'JobA', buildNumber: 5, failures: [makeFailure('tc1', 'fix_script')] }),
    ]
    const result = buildProgressEntries(jobs)
    expect(result).toHaveLength(1)
    expect(result[0].job_name).toBe('JobA')
    expect(result[0].verdict).toBe('fix_script')
    expect(result[0].fix_status).toBe('pending')
    expect(result[0].fix_completed_at).toBeNull()
  })

  it('includes running jobs with at least one fix_script failure', () => {
    const jobs = [
      makeJob({ status: 'running', jobName: 'RunningJob', buildNumber: 7, failures: [makeFailure('tc99', 'fix_script')] }),
    ]
    const result = buildProgressEntries(jobs)
    expect(result).toHaveLength(1)
    expect(result[0].job_name).toBe('RunningJob')
  })

  it('excludes update_baseline and other verdicts from results', () => {
    const jobs = [
      makeJob({ status: 'failed', jobName: 'JobB', failures: [makeFailure('tc1', 'update_baseline'), makeFailure('tc2', 'known_flake')] }),
    ]
    expect(buildProgressEntries(jobs)).toEqual([])
  })

  it('excludes aborted and not_found jobs even with fix_script verdict', () => {
    const jobs = [
      makeJob({ status: 'aborted', failures: [makeFailure('tc1', 'fix_script')] }),
      makeJob({ status: 'not_found', failures: [makeFailure('tc2', 'fix_script')] }),
    ]
    expect(buildProgressEntries(jobs)).toEqual([])
  })

  it('builds correct report_path from jobName and buildNumber', () => {
    const jobs = [
      makeJob({ jobName: 'MyJob', buildNumber: 99, failures: [makeFailure('tc1', 'fix_script')] }),
    ]
    const result = buildProgressEntries(jobs)
    expect(result[0].report_path).toBe('output/analyze-job-report/MyJob_99/report.md')
  })

  it('builds correct entry shape with group and job_url', () => {
    const jobs = [
      makeJob({
        group: 'smoke-tests',
        jobName: 'SmokeJob',
        buildNumber: 3,
        buildUrl: 'http://ci/job/SmokeJob/3/',
        failures: [makeFailure('tc1', 'fix_script')],
      }),
    ]
    const result = buildProgressEntries(jobs)
    expect(result[0]).toMatchObject({
      group: 'smoke-tests',
      job_name: 'SmokeJob',
      job_url: 'http://ci/job/SmokeJob/3/',
      verdict: 'fix_script',
      fix_status: 'pending',
      fix_completed_at: null,
    })
  })

  it('job with mix of fix_script and other verdicts is included', () => {
    const jobs = [
      makeJob({
        status: 'failed',
        jobName: 'MixJob',
        failures: [makeFailure('tc1', 'update_baseline'), makeFailure('tc2', 'fix_script')],
      }),
    ]
    const result = buildProgressEntries(jobs)
    expect(result).toHaveLength(1)
    expect(result[0].job_name).toBe('MixJob')
  })

  it('returns empty array when jobs list is empty', () => {
    expect(buildProgressEntries([])).toEqual([])
  })
})

describe('writeProgress', () => {
  it('writes a valid JSON file with mstr_platform_version, generated_at, and jobs fields', () => {
    const tmpDir = mkdtempSync(join(tmpdir(), 'ci-batch-progress-'))
    try {
      const filePath = join(tmpDir, 'progress.json')
      const job = {
        group: 'smoke-tests',
        jobName: 'SmokeJob',
        buildNumber: 3,
        buildUrl: 'http://ci/job/SmokeJob/3/',
        status: 'failed',
        failures: [{ tcId: 'tc1', verdict: { verdict: 'fix_script' } }],
      }

      writeProgress(filePath, '11.3.0', [job])

      const raw = readFileSync(filePath, 'utf8')
      const parsed = JSON.parse(raw)

      expect(parsed).toHaveProperty('mstr_platform_version', '11.3.0')
      expect(parsed).toHaveProperty('generated_at')
      expect(typeof parsed.generated_at).toBe('string')
      expect(parsed).toHaveProperty('jobs')
      expect(parsed.jobs).toHaveLength(1)
      expect(parsed.jobs[0]).toMatchObject({
        job_name: 'SmokeJob',
        verdict: 'fix_script',
        fix_status: 'pending',
        fix_completed_at: null,
      })
    } finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }
  })
})
