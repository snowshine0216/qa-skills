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
  baseUrl: 'https://app.example.com',
  status: 'failed',
  failures: [],
  ...overrides,
})

// No spectreUrl → resolveAction returns 'fix script'
const makeScriptError = ({ tcId = 'tc1', specFile = 'foo.spec.js', errorMsg = 'err' } = {}) => ({
  tcId, specFile, errorMsg,
})

// With spectreUrl → resolveAction uses verdict branch
const makeImageFailure = ({ tcId = 'tc1', specFile = 'foo.spec.js', verdict = 'false_alarm', reason = 'reason' } = {}) => ({
  tcId, specFile,
  spectreUrl: 'http://spectre.example.com/runs/1',
  verdict: { verdict, reason },
})

describe('buildProgressEntries', () => {
  it('includes script errors (no spectreUrl)', () => {
    const jobs = [makeJob({ failures: [makeScriptError({ tcId: 'tc1' })] })]
    const result = buildProgressEntries(jobs)
    expect(result).toHaveLength(1)
    expect(result[0].tc_id).toBe('tc1')
    expect(result[0].status).toBe('pending')
  })

  it('includes real_failure image comparisons (with spectreUrl)', () => {
    const jobs = [makeJob({ failures: [makeImageFailure({ verdict: 'real_failure', tcId: 'tc2' })] })]
    const result = buildProgressEntries(jobs)
    expect(result).toHaveLength(1)
    expect(result[0].tc_id).toBe('tc2')
  })

  it('excludes false_alarm image failures (with spectreUrl)', () => {
    const jobs = [makeJob({ failures: [makeImageFailure({ verdict: 'false_alarm' })] })]
    expect(buildProgressEntries(jobs)).toEqual([])
  })

  it('excludes update_baseline image failures (with spectreUrl)', () => {
    const jobs = [makeJob({ failures: [makeImageFailure({ verdict: 'update_baseline' })] })]
    expect(buildProgressEntries(jobs)).toEqual([])
  })

  it('produces correct entry shape', () => {
    const jobs = [
      makeJob({
        jobName: 'MyJob',
        baseUrl: 'https://myapp.example.com',
        failures: [makeScriptError({ tcId: 'tc99', specFile: 'my.spec.js', errorMsg: 'boom' })],
      }),
    ]
    const result = buildProgressEntries(jobs)
    expect(result[0]).toMatchObject({
      base_url: 'https://myapp.example.com',
      tc_id: 'tc99',
      job: 'MyJob',
      spec_file: 'my.spec.js',
      status: 'pending',
    })
    expect(typeof result[0].justification).toBe('string')
  })

  it('produces multiple entries for multiple failures per job', () => {
    const jobs = [
      makeJob({
        failures: [
          makeScriptError({ tcId: 'tc1' }),
          makeScriptError({ tcId: 'tc2' }),
          makeImageFailure({ verdict: 'real_failure', tcId: 'tc3' }),
        ],
      }),
    ]
    const result = buildProgressEntries(jobs)
    expect(result).toHaveLength(3)
    expect(result.map(e => e.tc_id)).toEqual(['tc1', 'tc2', 'tc3'])
  })

  it('treats failures: undefined as [] (no crash)', () => {
    const jobs = [makeJob({ failures: undefined })]
    expect(buildProgressEntries(jobs)).toEqual([])
  })

  it('excludes passed jobs', () => {
    const jobs = [makeJob({ status: 'passed', failures: [makeScriptError()] })]
    expect(buildProgressEntries(jobs)).toEqual([])
  })

  it('excludes aborted jobs', () => {
    const jobs = [makeJob({ status: 'aborted', failures: [makeScriptError()] })]
    expect(buildProgressEntries(jobs)).toEqual([])
  })

  it('excludes not_found jobs', () => {
    const jobs = [makeJob({ status: 'not_found', failures: [makeScriptError()] })]
    expect(buildProgressEntries(jobs)).toEqual([])
  })

  it('includes failed jobs', () => {
    const jobs = [makeJob({ status: 'failed', failures: [makeScriptError({ tcId: 'tc-f' })] })]
    const result = buildProgressEntries(jobs)
    expect(result).toHaveLength(1)
    expect(result[0].tc_id).toBe('tc-f')
  })

  it('includes running jobs', () => {
    const jobs = [makeJob({ status: 'running', failures: [makeScriptError({ tcId: 'tc-r' })] })]
    const result = buildProgressEntries(jobs)
    expect(result).toHaveLength(1)
    expect(result[0].tc_id).toBe('tc-r')
  })

  it('returns empty array when jobs list is empty', () => {
    expect(buildProgressEntries([])).toEqual([])
  })
})

describe('writeProgress', () => {
  it('writes failures key (not jobs) and schema_version: 2', () => {
    const tmpDir = mkdtempSync(join(tmpdir(), 'ci-batch-progress-'))
    try {
      const filePath = join(tmpDir, 'progress.json')
      const job = makeJob({ failures: [makeScriptError({ tcId: 'tc1' })] })

      writeProgress(filePath, '11.3.0', [job])

      const raw = readFileSync(filePath, 'utf8')
      const parsed = JSON.parse(raw)

      expect(parsed).toHaveProperty('schema_version', 2)
      expect(parsed).toHaveProperty('mstr_platform_version', '11.3.0')
      expect(parsed).toHaveProperty('generated_at')
      expect(typeof parsed.generated_at).toBe('string')
      expect(parsed).toHaveProperty('failures')
      expect(Array.isArray(parsed.failures)).toBe(true)
      expect(parsed).not.toHaveProperty('jobs')
      expect(parsed.failures[0]).toMatchObject({
        tc_id: 'tc1',
        status: 'pending',
      })
    } finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }
  })
})
