import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { buildConsolidatedReport, loadFinalFailures, loadMetadata, countScriptFixes } from '../consolidate-reports.mjs'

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

// With spectreUrl → resolveAction uses verdict branch
const makeImageFailure = ({ tcId = 'tc1', specFile = 'foo.spec.js', verdict = 'false_alarm', reason = 'reason' } = {}) => ({
  tcId, specFile,
  spectreUrl: 'http://spectre.example.com/runs/1',
  verdict: { verdict, reason },
})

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

  it('shows 0 script fixes when no failures have fix_script action', () => {
    const jobs = [makeJob({ status: 'failed', failures: [makeImageFailure({ verdict: 'false_alarm' })] })]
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
      errorMsg: 'Screenshot "foo baseline" doesn\'t match the baseline. Visit http://spectre.example.com/projects/x/runs/1#test_999 for details.',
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

describe('loadMetadata', () => {
  it('returns {} when file does not exist (ENOENT)', () => {
    expect(loadMetadata('/nonexistent/path', 'SomeJob', 42)).toEqual({})
  })

  it('returns {} when file is empty', () => {
    const root = mkdtempSync(join(tmpdir(), 'ci-batch-test-'))
    const dir = join(root, 'output/analyze-job-report/SomeJob_1')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'metadata.json'), '')
    expect(loadMetadata(root, 'SomeJob', 1)).toEqual({})
  })

  it('returns {} when file contains invalid JSON', () => {
    const root = mkdtempSync(join(tmpdir(), 'ci-batch-test-'))
    const dir = join(root, 'output/analyze-job-report/SomeJob_2')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'metadata.json'), 'not json')
    expect(loadMetadata(root, 'SomeJob', 2)).toEqual({})
  })

  it('returns parsed object when file is valid', () => {
    const root = mkdtempSync(join(tmpdir(), 'ci-batch-test-'))
    const dir = join(root, 'output/analyze-job-report/MyJob_10')
    mkdirSync(dir, { recursive: true })
    const data = { baseUrl: 'https://app.example.com', version: '11.3.0' }
    writeFileSync(join(dir, 'metadata.json'), JSON.stringify(data))
    expect(loadMetadata(root, 'MyJob', 10)).toEqual(data)
  })

  it('returns {} when buildNumber is null', () => {
    expect(loadMetadata('/nonexistent/path', 'SomeJob', null)).toEqual({})
  })
})

describe('buildConsolidatedReport — Base URL', () => {
  it('renders Base URL when set', () => {
    const jobs = [makeJob({
      status: 'failed',
      baseUrl: 'https://myapp.example.com',
      failures: [],
    })]
    const report = buildConsolidatedReport(jobs, '1.0', '2026-04-01T00:00:00.000Z')
    expect(report).toContain('- **Base URL:** https://myapp.example.com')
  })

  it('renders — when baseUrl is null', () => {
    const jobs = [makeJob({ status: 'failed', baseUrl: null, failures: [] })]
    const report = buildConsolidatedReport(jobs, '1.0', '2026-04-01T00:00:00.000Z')
    expect(report).toContain('- **Base URL:** —')
  })

  it('renders — when baseUrl key is absent from job object', () => {
    const { baseUrl: _omitted, ...jobWithoutBaseUrl } = makeJob({ status: 'failed', failures: [] })
    const report = buildConsolidatedReport([jobWithoutBaseUrl], '1.0', '2026-04-01T00:00:00.000Z')
    expect(report).toContain('- **Base URL:** —')
  })
})

describe('countScriptFixes', () => {
  it('counts script errors (no spectreUrl) in failed jobs', () => {
    const jobs = [
      makeJob({ status: 'failed', failures: [{ tcId: 'tc1' }, { tcId: 'tc2' }] }),
    ]
    expect(countScriptFixes(jobs)).toBe(2)
  })

  it('counts real_failure image comparisons in failed jobs', () => {
    const jobs = [
      makeJob({ status: 'failed', failures: [makeImageFailure({ verdict: 'real_failure' })] }),
    ]
    expect(countScriptFixes(jobs)).toBe(1)
  })

  it('skips false_alarm image failures', () => {
    const jobs = [
      makeJob({ status: 'failed', failures: [makeImageFailure({ verdict: 'false_alarm' })] }),
    ]
    expect(countScriptFixes(jobs)).toBe(0)
  })

  it('skips update_baseline image failures', () => {
    const jobs = [
      makeJob({ status: 'failed', failures: [makeImageFailure({ verdict: 'update_baseline' })] }),
    ]
    expect(countScriptFixes(jobs)).toBe(0)
  })

  it('skips passed jobs', () => {
    const jobs = [makeJob({ status: 'passed', failures: [{ tcId: 'tc1' }] })]
    expect(countScriptFixes(jobs)).toBe(0)
  })

  it('skips aborted jobs', () => {
    const jobs = [makeJob({ status: 'aborted', failures: [{ tcId: 'tc1' }] })]
    expect(countScriptFixes(jobs)).toBe(0)
  })

  it('counts across failed and running jobs', () => {
    const jobs = [
      makeJob({ status: 'failed', failures: [{ tcId: 'tc1' }, { tcId: 'tc2' }] }),
      makeJob({ status: 'running', failures: [{ tcId: 'tc3' }] }),
      makeJob({ status: 'passed', failures: [{ tcId: 'tc4' }] }),
    ]
    expect(countScriptFixes(jobs)).toBe(3)
  })
})

describe('buildConsolidatedReport — table formatting (regression)', () => {
  it('failures table has a blank line before the header row (not directly after list item)', () => {
    const failure = { tcId: 'tc1', specFile: 'foo.spec.js' }
    const jobs = [makeJob({ status: 'failed', failures: [failure], baseUrl: 'http://app.example.com' })]
    const report = buildConsolidatedReport(jobs, '1.0', '2026-04-01T00:00:00.000Z')
    // The Base URL list item must be followed by a blank line before the table starts
    expect(report).toContain('- **Base URL:** http://app.example.com\n\n| TC ID')
  })
})

describe('loadFinalFailures — schema validation', () => {
  let consoleWarnSpy

  beforeEach(() => {
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    delete process.env.QA_SKILLS_SCHEMA_VALIDATION
  })

  it('does not warn when QA_SKILLS_SCHEMA_VALIDATION is not set', () => {
    const root = mkdtempSync(join(tmpdir(), 'ci-batch-schema-test-'))
    const dir = join(root, 'output/analyze-job-report/MyJob_1')
    mkdirSync(dir, { recursive: true })
    // data missing required fields (tcId, specFile, errorMsg)
    const invalidData = [{ badField: 'oops' }]
    writeFileSync(join(dir, 'final-failures.json'), JSON.stringify(invalidData))

    loadFinalFailures(root, 'MyJob', 1)

    const schemaWarns = consoleWarnSpy.mock.calls.filter(
      ([msg]) => typeof msg === 'string' && msg.includes('[schema-validator]')
    )
    expect(schemaWarns).toHaveLength(0)
  })

  it('warns when QA_SKILLS_SCHEMA_VALIDATION=true and data is invalid', () => {
    process.env.QA_SKILLS_SCHEMA_VALIDATION = 'true'
    const root = mkdtempSync(join(tmpdir(), 'ci-batch-schema-test-'))
    const dir = join(root, 'output/analyze-job-report/MyJob_2')
    mkdirSync(dir, { recursive: true })
    // data missing required fields
    const invalidData = [{ badField: 'oops' }]
    writeFileSync(join(dir, 'final-failures.json'), JSON.stringify(invalidData))

    const result = loadFinalFailures(root, 'MyJob', 2)

    // still returns the data (graceful degradation)
    expect(result).toEqual(invalidData)
    // schema warning was emitted
    const schemaWarns = consoleWarnSpy.mock.calls.filter(
      ([msg]) => typeof msg === 'string' && msg.includes('[schema-validator]')
    )
    expect(schemaWarns.length).toBeGreaterThan(0)
  })

  it('does not warn when QA_SKILLS_SCHEMA_VALIDATION=true and data is valid', () => {
    process.env.QA_SKILLS_SCHEMA_VALIDATION = 'true'
    const root = mkdtempSync(join(tmpdir(), 'ci-batch-schema-test-'))
    const dir = join(root, 'output/analyze-job-report/MyJob_3')
    mkdirSync(dir, { recursive: true })
    const validData = [{ tcId: 'TC001', specFile: 'test.spec.js', errorMsg: 'Button not found' }]
    writeFileSync(join(dir, 'final-failures.json'), JSON.stringify(validData))

    loadFinalFailures(root, 'MyJob', 3)

    const schemaWarns = consoleWarnSpy.mock.calls.filter(
      ([msg]) => typeof msg === 'string' && msg.includes('[schema-validator]')
    )
    expect(schemaWarns).toHaveLength(0)
  })

  it('returns data unchanged even when schema validation fails', () => {
    process.env.QA_SKILLS_SCHEMA_VALIDATION = 'true'
    const root = mkdtempSync(join(tmpdir(), 'ci-batch-schema-test-'))
    const dir = join(root, 'output/analyze-job-report/MyJob_4')
    mkdirSync(dir, { recursive: true })
    // not an array — schema violation
    const invalidData = { not: 'an array' }
    writeFileSync(join(dir, 'final-failures.json'), JSON.stringify(invalidData))

    // loadFinalFailures parses and returns raw JSON; schema warning is a side-effect
    // The key is: no exception is thrown
    expect(() => loadFinalFailures(root, 'MyJob', 4)).not.toThrow()
  })
})

describe('loadMetadata — schema validation', () => {
  let consoleWarnSpy

  beforeEach(() => {
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    delete process.env.QA_SKILLS_SCHEMA_VALIDATION
  })

  it('does not warn when QA_SKILLS_SCHEMA_VALIDATION is not set', () => {
    const root = mkdtempSync(join(tmpdir(), 'ci-batch-schema-test-'))
    const dir = join(root, 'output/analyze-job-report/MyJob_5')
    mkdirSync(dir, { recursive: true })
    // data missing required schema fields
    const invalidData = { someOtherField: 'value' }
    writeFileSync(join(dir, 'metadata.json'), JSON.stringify(invalidData))

    loadMetadata(root, 'MyJob', 5)

    const schemaWarns = consoleWarnSpy.mock.calls.filter(
      ([msg]) => typeof msg === 'string' && msg.includes('[schema-validator]')
    )
    expect(schemaWarns).toHaveLength(0)
  })

  it('warns when QA_SKILLS_SCHEMA_VALIDATION=true and metadata is invalid', () => {
    process.env.QA_SKILLS_SCHEMA_VALIDATION = 'true'
    const root = mkdtempSync(join(tmpdir(), 'ci-batch-schema-test-'))
    const dir = join(root, 'output/analyze-job-report/MyJob_6')
    mkdirSync(dir, { recursive: true })
    // metadata missing required jobUrl, date, baseUrl
    const invalidData = { someOtherField: 'value' }
    writeFileSync(join(dir, 'metadata.json'), JSON.stringify(invalidData))

    const result = loadMetadata(root, 'MyJob', 6)

    // still returns the data (graceful degradation)
    expect(result).toEqual(invalidData)
    // schema warning was emitted
    const schemaWarns = consoleWarnSpy.mock.calls.filter(
      ([msg]) => typeof msg === 'string' && msg.includes('[schema-validator]')
    )
    expect(schemaWarns.length).toBeGreaterThan(0)
  })

  it('does not warn when QA_SKILLS_SCHEMA_VALIDATION=true and metadata is valid', () => {
    process.env.QA_SKILLS_SCHEMA_VALIDATION = 'true'
    const root = mkdtempSync(join(tmpdir(), 'ci-batch-schema-test-'))
    const dir = join(root, 'output/analyze-job-report/MyJob_7')
    mkdirSync(dir, { recursive: true })
    const validData = {
      jobUrl: 'http://ci.example.com/job/test/123/',
      date: '2026-04-19',
      baseUrl: 'https://app.example.com'
    }
    writeFileSync(join(dir, 'metadata.json'), JSON.stringify(validData))

    loadMetadata(root, 'MyJob', 7)

    const schemaWarns = consoleWarnSpy.mock.calls.filter(
      ([msg]) => typeof msg === 'string' && msg.includes('[schema-validator]')
    )
    expect(schemaWarns).toHaveLength(0)
  })

  it('does not warn when metadata file does not exist (no data to validate)', () => {
    process.env.QA_SKILLS_SCHEMA_VALIDATION = 'true'

    loadMetadata('/nonexistent/path', 'SomeJob', 99)

    const schemaWarns = consoleWarnSpy.mock.calls.filter(
      ([msg]) => typeof msg === 'string' && msg.includes('[schema-validator]')
    )
    expect(schemaWarns).toHaveLength(0)
  })

  it('returns data unchanged even when schema validation fails', () => {
    process.env.QA_SKILLS_SCHEMA_VALIDATION = 'true'
    const root = mkdtempSync(join(tmpdir(), 'ci-batch-schema-test-'))
    const dir = join(root, 'output/analyze-job-report/MyJob_8')
    mkdirSync(dir, { recursive: true })
    const invalidData = { notJobUrl: 'missing required fields' }
    writeFileSync(join(dir, 'metadata.json'), JSON.stringify(invalidData))

    // No exception thrown — graceful degradation
    expect(() => loadMetadata(root, 'MyJob', 8)).not.toThrow()
  })
})
