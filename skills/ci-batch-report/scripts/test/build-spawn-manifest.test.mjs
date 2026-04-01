import { describe, it, expect } from 'vitest'
import { buildSpawnManifest } from '../build-spawn-manifest.mjs'

const makeJob = (overrides = {}) => ({
  group: 'web-dossier',
  jobName: 'LibraryWeb_Report_Execution',
  ciUrl: 'http://ci.example.com',
  buildNumber: 42,
  buildUrl: 'http://ci.example.com/job/LibraryWeb_Report_Execution/42/',
  status: 'failed',
  ...overrides,
})

describe('buildSpawnManifest', () => {
  it('returns version 1 with empty requests when all jobs passed', () => {
    const jobs = [makeJob({ status: 'passed' }), makeJob({ status: 'passed' })]
    const result = buildSpawnManifest(jobs, '/some/run/dir')
    expect(result).toEqual({ version: 1, requests: [] })
  })

  it('skips aborted and not_found jobs', () => {
    const jobs = [
      makeJob({ status: 'aborted' }),
      makeJob({ status: 'not_found' }),
      makeJob({ status: 'failed', jobName: 'FailedJob', buildNumber: 10 }),
    ]
    const result = buildSpawnManifest(jobs, '/run')
    expect(result.requests).toHaveLength(1)
    expect(result.requests[0].openclaw.args.label).toBe('FailedJob')
  })

  it('includes failed jobs in the manifest', () => {
    const jobs = [makeJob({ status: 'failed', jobName: 'JobA', buildNumber: 5 })]
    const result = buildSpawnManifest(jobs, '/run')
    expect(result.requests).toHaveLength(1)
    expect(result.requests[0].openclaw.args.label).toBe('JobA')
  })

  it('includes running jobs in the manifest', () => {
    const jobs = [makeJob({ status: 'running', jobName: 'JobB', buildNumber: 7 })]
    const result = buildSpawnManifest(jobs, '/run')
    expect(result.requests).toHaveLength(1)
    expect(result.requests[0].openclaw.args.label).toBe('JobB')
  })

  it('running jobs get the "may still be in progress" note appended', () => {
    const jobs = [makeJob({ status: 'running', jobName: 'JobC', buildNumber: 3 })]
    const result = buildSpawnManifest(jobs, '/run')
    const task = result.requests[0].openclaw.args.task
    expect(task).toContain('Note: build may still be in progress — analyze what\'s available so far')
  })

  it('failed jobs do NOT get the running note', () => {
    const jobs = [makeJob({ status: 'failed', jobName: 'JobD', buildNumber: 9 })]
    const result = buildSpawnManifest(jobs, '/run')
    const task = result.requests[0].openclaw.args.task
    expect(task).not.toContain('may still be in progress')
  })

  it('agentName field is present in each request', () => {
    const jobs = [
      makeJob({ status: 'failed', jobName: 'Job1', buildNumber: 1 }),
      makeJob({ status: 'running', jobName: 'Job2', buildNumber: 2 }),
    ]
    const result = buildSpawnManifest(jobs, '/run')
    for (const req of result.requests) {
      expect(req.openclaw.agentName).toBe('ci-batch-report-analyzer')
    }
  })

  it('output_file path contains jobName and buildNumber', () => {
    const jobs = [makeJob({ status: 'failed', jobName: 'MyJob', buildNumber: 99 })]
    const result = buildSpawnManifest(jobs, '/run')
    expect(result.requests[0].openclaw.args.output_file).toBe(
      'output/analyze-job-report/MyJob_99/final-failures.json'
    )
  })

  it('task includes the buildUrl', () => {
    const buildUrl = 'http://ci.example.com/job/MyJob/55/'
    const jobs = [makeJob({ status: 'failed', jobName: 'MyJob', buildNumber: 55, buildUrl })]
    const result = buildSpawnManifest(jobs, '/run')
    expect(result.requests[0].openclaw.args.task).toContain(buildUrl)
  })

  it('returns empty requests when job list is empty', () => {
    const result = buildSpawnManifest([], '/run')
    expect(result).toEqual({ version: 1, requests: [] })
  })
})
