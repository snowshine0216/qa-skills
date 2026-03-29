import { describe, it, expect } from 'vitest'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  parseConsoleFailures,
  buildArtifactUrl,
  encodeJobPath,
  filterImageArtifacts,
  sanitizeArtifactPath,
  computeVerdict,
} from './analyze-job.mjs'

// ── encodeJobPath ──────────────────────────────────────────────────────────────

describe('encodeJobPath', () => {
  it('leaves simple job name unchanged', () => {
    expect(encodeJobPath('MyJob')).toBe('MyJob')
  })

  it('converts A/B to A/job/B', () => {
    expect(encodeJobPath('Android/release')).toBe('Android/job/release')
  })

  it('converts A/B/C to A/job/B/job/C', () => {
    expect(encodeJobPath('Android/release/smoke')).toBe('Android/job/release/job/smoke')
  })

  it('encodes special characters in each segment', () => {
    expect(encodeJobPath('My Job/sub test')).toBe('My%20Job/job/sub%20test')
  })
})

// ── buildArtifactUrl ───────────────────────────────────────────────────────────

describe('buildArtifactUrl', () => {
  it('builds URL for simple job', () => {
    expect(buildArtifactUrl('http://ci:8080', 'MyJob', 42, 'screenshots/diff.png'))
      .toBe('http://ci:8080/job/MyJob/42/artifact/screenshots/diff.png')
  })

  it('builds URL for folder job', () => {
    expect(buildArtifactUrl('http://ci:8080', 'Android/release', 10, 'report/diff.png'))
      .toBe('http://ci:8080/job/Android/job/release/10/artifact/report/diff.png')
  })

  it('handles "last" build number', () => {
    expect(buildArtifactUrl('http://ci:8080', 'MyJob', 'lastSuccessfulBuild', 'a.png'))
      .toBe('http://ci:8080/job/MyJob/lastSuccessfulBuild/artifact/a.png')
  })
})

// ── filterImageArtifacts ───────────────────────────────────────────────────────

describe('filterImageArtifacts', () => {
  const artifacts = [
    { fileName: 'diff.png', relativePath: 'screenshots/diff.png' },
    { fileName: 'report.xml', relativePath: 'reports/report.xml' },
    { fileName: 'actual.jpg', relativePath: 'screenshots/actual.jpg' },
    { fileName: 'expected.JPEG', relativePath: 'screenshots/expected.JPEG' },
    { fileName: 'log.txt', relativePath: 'logs/log.txt' },
  ]

  it('keeps PNG files', () => {
    const result = filterImageArtifacts(artifacts)
    expect(result.map(a => a.fileName)).toContain('diff.png')
  })

  it('keeps JPG files', () => {
    const result = filterImageArtifacts(artifacts)
    expect(result.map(a => a.fileName)).toContain('actual.jpg')
  })

  it('keeps JPEG files case-insensitively', () => {
    const result = filterImageArtifacts(artifacts)
    expect(result.map(a => a.fileName)).toContain('expected.JPEG')
  })

  it('excludes non-image files', () => {
    const result = filterImageArtifacts(artifacts)
    expect(result.map(a => a.fileName)).not.toContain('report.xml')
    expect(result.map(a => a.fileName)).not.toContain('log.txt')
  })

  it('returns empty array for empty input', () => {
    expect(filterImageArtifacts([])).toEqual([])
  })
})

// ── sanitizeArtifactPath ───────────────────────────────────────────────────────

describe('sanitizeArtifactPath', () => {
  const outputDir = '/tmp/test-output'

  it('returns resolved path inside outputDir', () => {
    const result = sanitizeArtifactPath(outputDir, 'screenshots/diff.png')
    expect(result).toBe('/tmp/test-output/screenshots/diff.png')
  })

  it('throws on path traversal attempt (../)', () => {
    expect(() => sanitizeArtifactPath(outputDir, '../../../etc/passwd')).toThrow()
  })

  it('throws on absolute path attempt', () => {
    expect(() => sanitizeArtifactPath(outputDir, '/etc/passwd')).toThrow()
  })

  it('throws on traversal embedded in path', () => {
    expect(() => sanitizeArtifactPath(outputDir, 'screenshots/../../etc/passwd')).toThrow()
  })

  it('allows nested subdirectories', () => {
    const result = sanitizeArtifactPath(outputDir, 'a/b/c/diff.png')
    expect(result).toBe('/tmp/test-output/a/b/c/diff.png')
  })
})

// ── parseConsoleFailures ───────────────────────────────────────────────────────

describe('parseConsoleFailures', () => {
  it('returns empty results for passing console output', () => {
    const result = parseConsoleFailures('BUILD SUCCESS\nTests run: 5, Failures: 0')
    expect(result.general).toEqual([])
    expect(result.imageComparison).toEqual([])
  })

  it('detects BUILD FAILED as general failure', () => {
    const log = 'Running tests...\nBUILD FAILED\nSome error occurred'
    const result = parseConsoleFailures(log)
    expect(result.general.length).toBeGreaterThan(0)
    expect(result.general.some(l => l.includes('BUILD FAILED'))).toBe(true)
  })

  it('detects image comparison failure lines', () => {
    const log = [
      'Running testLogin...',
      'FAILED testLogin: 5 pixels differ',
      'Expected: screenshots/expected.png',
      'Actual: screenshots/actual.png',
    ].join('\n')
    const result = parseConsoleFailures(log)
    expect(result.imageComparison.length).toBeGreaterThan(0)
  })

  it('extracts pixel count from image comparison line', () => {
    const log = 'FAILED testBtn: 42 pixels differ in comparison'
    const result = parseConsoleFailures(log)
    const ic = result.imageComparison[0]
    expect(ic).toBeDefined()
    expect(ic.pixelCount).toBe(42)
  })

  it('extracts test name from FAILED line', () => {
    const log = 'FAILED testDashboard: 10 pixels differ'
    const result = parseConsoleFailures(log)
    expect(result.imageComparison[0].testName).toBe('testDashboard')
  })
})

// ── computeVerdict ─────────────────────────────────────────────────────────────

describe('computeVerdict', () => {
  it('returns false_alarm when all image comparisons are false alarms and no general failures', () => {
    const imageComparison = [
      { verdict: 'false_alarm', reason: '5 pixels' },
    ]
    expect(computeVerdict([], imageComparison)).toBe('false_alarm')
  })

  it('returns real_failure when any image comparison is real_failure', () => {
    const imageComparison = [
      { verdict: 'false_alarm', reason: '5 pixels' },
      { verdict: 'real_failure', reason: '500 pixels' },
    ]
    expect(computeVerdict([], imageComparison)).toBe('real_failure')
  })

  it('returns real_failure when general failures exist', () => {
    expect(computeVerdict(['BUILD FAILED'], [])).toBe('real_failure')
  })

  it('returns unknown when ZERO failures detected (build may be broken in an unrecognized way)', () => {
    expect(computeVerdict([], [])).toBe('unknown')
  })

  it('returns unknown when any image comparison is unknown and none are real_failure', () => {
    const imageComparison = [
      { verdict: 'false_alarm', reason: '5 pixels' },
      { verdict: 'unknown', reason: 'Could not determine' },
    ]
    expect(computeVerdict([], imageComparison)).toBe('unknown')
  })
})
