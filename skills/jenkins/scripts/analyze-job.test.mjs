import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  parseConsoleFailures,
  buildArtifactUrl,
  encodeJobPath,
  filterImageArtifacts,
  sanitizeArtifactPath,
  computeVerdict,
  parseHtmlMismatchImages,
  fetchHtmlReportImages,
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

// ── parseHtmlMismatchImages ────────────────────────────────────────────────────

describe('parseHtmlMismatchImages', () => {
  it('returns empty array for HTML with no mismatch images', () => {
    expect(parseHtmlMismatchImages('<html><body>no images here</body></html>')).toEqual([])
  })

  it('extracts testName and imageIndex from mismatch src', () => {
    const html = `<img src="./mismatch/01_run_and_rerun_dossier/0.png" alt="">`
    const result = parseHtmlMismatchImages(html)
    expect(result).toHaveLength(1)
    expect(result[0].testName).toBe('01_run_and_rerun_dossier')
    expect(result[0].imageIndex).toBe(0)
  })

  it('extracts multiple images across different test cases', () => {
    const html = [
      `<img src="./mismatch/test_a/0.png" alt="">`,
      `<img src="./mismatch/test_a/1.png" alt="">`,
      `<img src="./mismatch/test_b/0.png" alt="">`,
    ].join('\n')
    const result = parseHtmlMismatchImages(html)
    expect(result).toHaveLength(3)
    expect(result.map(r => r.testName)).toEqual(['test_a', 'test_a', 'test_b'])
    expect(result.map(r => r.imageIndex)).toEqual([0, 1, 0])
  })

  it('extracts percentDiff from nearby imageCompareDiff text', () => {
    const html = `<p>imageCompareDiff={fullCompare_0=0.6701718534035936, fastCompare_0=0.011}</p><img src="./mismatch/test_case/0.png" alt="">`
    const result = parseHtmlMismatchImages(html)
    expect(result[0].percentDiff).toBeCloseTo(0.6701718534035936)
  })

  it('sets percentDiff to null when no imageCompareDiff text is nearby', () => {
    const html = `<img src="./mismatch/test_case/0.png" alt="">`
    const result = parseHtmlMismatchImages(html)
    expect(result[0].percentDiff).toBeNull()
  })
})

// ── fetchHtmlReportImages ──────────────────────────────────────────────────────

describe('fetchHtmlReportImages', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('returns empty arrays when result.html returns 404', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 })
    const result = await fetchHtmlReportImages('http://ci:8080', 'MyJob', 42, 'Basic auth', '/tmp/out')
    expect(result).toEqual({ imageArtifacts: [], imageComparison: [] })
  })

  it('returns empty arrays when result.html has no mismatch images', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: async () => '<html><body>no images</body></html>',
    })
    const result = await fetchHtmlReportImages('http://ci:8080', 'MyJob', 42, 'Basic auth', '/tmp/out')
    expect(result).toEqual({ imageArtifacts: [], imageComparison: [] })
  })

  it('builds correct result.html URL from baseUrl, job, and build', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: async () => '<html><body>no images</body></html>',
    })
    await fetchHtmlReportImages('http://ci:8080', 'MyJob', 99, 'Basic auth', '/tmp/out')
    expect(globalThis.fetch.mock.calls[0][0]).toBe('http://ci:8080/job/MyJob/99/HTML_20Report/result.html')
  })

  it('uses custom reportName when provided', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: async () => '<html><body>no images</body></html>',
    })
    await fetchHtmlReportImages('http://ci:8080', 'MyJob', 5, 'Basic auth', '/tmp/out', 'CustomReport')
    expect(globalThis.fetch.mock.calls[0][0]).toBe('http://ci:8080/job/MyJob/5/CustomReport/result.html')
  })

  it('returns one imageArtifact and one imageComparison entry per mismatch image', async () => {
    const html = `<img src="./mismatch/test_x/0.png" alt="">`
    // First fetch: result.html. Second: image download (will fail but that's ok)
    globalThis.fetch = vi.fn()
      .mockResolvedValueOnce({ ok: true, text: async () => html })
      .mockRejectedValueOnce(new Error('network'))
    const result = await fetchHtmlReportImages('http://ci:8080', 'MyJob', 1, 'Basic auth', '/tmp/out')
    expect(result.imageArtifacts).toHaveLength(1)
    expect(result.imageArtifacts[0].name).toBe('test_x_0.png')
    expect(result.imageArtifacts[0].relativePath).toBe('mismatch/test_x/0.png')
    expect(result.imageComparison).toHaveLength(1)
    expect(result.imageComparison[0].testName).toBe('test_x')
    expect(result.imageComparison[0].imageIndex).toBe(0)
  })
})
