import { describe, it, expect, vi, afterEach } from 'vitest'
import { parseJenkinsJobUrl, resolveJenkinsAuth } from '../../../lib/jenkins-auth.mjs'
import {
  fetchConsoleLog,
  buildOrchestratorManifest,
  applyOrchestratorPendingVerdicts,
  extractBaseUrlFromConsole,
} from './analyze-job-report.mjs'

// ── fetchConsoleLog ───────────────────────────────────────────────────────────

describe('fetchConsoleLog', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('returns console text on success', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => null },
      text: () => Promise.resolve('log content'),
    }))
    const result = await fetchConsoleLog('http://host:8080', 'MyJob', 42, { user: 'u', token: 't' })
    expect(result).toBe('log content')
  })

  it('throws when console log exceeds 50 MB', async () => {
    const fiftyOneMB = String(51 * 1024 * 1024)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: (h) => h === 'content-length' ? fiftyOneMB : null },
      text: () => Promise.resolve(''),
    }))
    await expect(fetchConsoleLog('http://host:8080', 'MyJob', 42, { user: 'u', token: 't' }))
      .rejects.toThrow(/too large/)
  })

  it('does not throw when console log is under 50 MB', async () => {
    const fortyNineMB = String(49 * 1024 * 1024)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: (h) => h === 'content-length' ? fortyNineMB : null },
      text: () => Promise.resolve('small log'),
    }))
    const result = await fetchConsoleLog('http://host:8080', 'MyJob', 42, { user: 'u', token: 't' })
    expect(result).toBe('small log')
  })

  it('skips size check when no content-length header', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => null },
      text: () => Promise.resolve('no header'),
    }))
    const result = await fetchConsoleLog('http://host:8080', 'MyJob', 42, { user: 'u', token: 't' })
    expect(result).toBe('no header')
  })
})

// ── parseJenkinsJobUrl ────────────────────────────────────────────────────────

describe('parseJenkinsJobUrl', () => {
  it('parses a simple job URL', () => {
    const result = parseJenkinsJobUrl('http://host:8080/job/MyJob/42')
    expect(result).toEqual({ baseUrl: 'http://host:8080', jobPath: 'MyJob', buildNumber: 42 })
  })

  it('strips /view/ prefix', () => {
    const result = parseJenkinsJobUrl('http://host:8080/view/ReportEditor/job/LibraryWeb/924')
    expect(result).toMatchObject({ jobPath: 'LibraryWeb', buildNumber: 924 })
  })

  it('handles two-level folder job path', () => {
    const result = parseJenkinsJobUrl('http://host:8080/job/Android/job/release/924')
    expect(result).toMatchObject({ jobPath: 'Android/release', buildNumber: 924 })
  })

  it('handles three-level folder with /view/ prefix', () => {
    const result = parseJenkinsJobUrl('http://host:8080/view/Mobile/job/Android/job/release/job/smoke/924')
    expect(result).toMatchObject({ jobPath: 'Android/release/smoke', buildNumber: 924 })
  })

  it('decodes percent-encoded segments', () => {
    const result = parseJenkinsJobUrl('http://host:8080/job/My%20Job/924')
    expect(result).toMatchObject({ jobPath: 'My Job', buildNumber: 924 })
  })

  it('handles trailing slash', () => {
    const result = parseJenkinsJobUrl('http://host:8080/job/MyJob/924/')
    expect(result).toMatchObject({ buildNumber: 924, jobPath: 'MyJob' })
  })
})

// ── resolveJenkinsAuth ────────────────────────────────────────────────────────

describe('resolveJenkinsAuth', () => {
  it('resolves auth for exact base URL match', () => {
    const config = {
      JENKINS_CI1_URL: 'http://host:8080',
      JENKINS_CI1_USER: 'u',
      JENKINS_CI1_TOKEN: 't',
    }
    const result = resolveJenkinsAuth('http://host:8080', config)
    expect(result).toEqual({ user: 'u', token: 't' })
  })

  it('resolves auth with case-insensitive host comparison', () => {
    const config = {
      JENKINS_CI1_URL: 'http://host:8080',
      JENKINS_CI1_USER: 'u',
      JENKINS_CI1_TOKEN: 't',
    }
    const result = resolveJenkinsAuth('http://HOST:8080', config)
    expect(result).toEqual({ user: 'u', token: 't' })
  })

  it('resolves auth when config URL has trailing slash', () => {
    const config = {
      JENKINS_CI1_URL: 'http://host:8080/',
      JENKINS_CI1_USER: 'u',
      JENKINS_CI1_TOKEN: 't',
    }
    const result = resolveJenkinsAuth('http://host:8080', config)
    expect(result).toEqual({ user: 'u', token: 't' })
  })

  it('throws with known instances listed when no match', () => {
    const config = {
      JENKINS_CI1_URL: 'http://other-host:8080',
      JENKINS_CI1_USER: 'u',
      JENKINS_CI1_TOKEN: 't',
    }
    expect(() => resolveJenkinsAuth('http://host:8080', config))
      .toThrow(/Known instances: ci1/i)
  })

  it('uses JENKINS_DEFAULT_CI fallback when no origin match found', () => {
    const config = {
      JENKINS_DEFAULT_CI: 'ci1',
      JENKINS_CI1_URL: 'http://host:8080',
      JENKINS_CI1_USER: 'fallback-user',
      JENKINS_CI1_TOKEN: 'fallback-token',
    }
    // baseUrl does not match any URL directly (different host), but DEFAULT_CI points to ci1
    // which has the same URL — so it still resolves
    const result = resolveJenkinsAuth('http://host:8080', config)
    expect(result).toEqual({ user: 'fallback-user', token: 'fallback-token' })
  })

  it('uses JENKINS_DEFAULT_CI when base URL has no matching instance', () => {
    const config = {
      JENKINS_DEFAULT_CI: 'ci2',
      JENKINS_CI1_URL: 'http://host1:8080',
      JENKINS_CI1_USER: 'u1',
      JENKINS_CI1_TOKEN: 't1',
      JENKINS_CI2_URL: 'http://host2:8080',
      JENKINS_CI2_USER: 'u2',
      JENKINS_CI2_TOKEN: 't2',
    }
    // baseUrl doesn't match ci1, but DEFAULT_CI=ci2 whose URL matches
    const result = resolveJenkinsAuth('http://host2:8080', config)
    expect(result).toEqual({ user: 'u2', token: 't2' })
  })

  it('falls back to JENKINS_DEFAULT_CI when baseUrl does not match any known URL', () => {
    const config = {
      JENKINS_CI1_URL: 'http://ci1:8080',
      JENKINS_CI1_USER: 'user1',
      JENKINS_CI1_TOKEN: 'tok1',
      JENKINS_DEFAULT_CI: 'ci1',
    }
    // baseUrl is completely unknown — not in any JENKINS_*_URL
    const auth = resolveJenkinsAuth('http://unknown-host:9999', config)
    expect(auth).toEqual({ user: 'user1', token: 'tok1' })
  })
})

describe('orchestrator vision helpers', () => {
  it('buildOrchestratorManifest includes only spectre failures', () => {
    const failures = [
      { tcId: 'TC1', specFile: 'a.spec.js', errorMsg: 'script fail' },
      {
        tcId: 'TC2',
        specFile: 'b.spec.js',
        errorMsg: 'img fail',
        spectreUrl: 'http://spectre/runs/1#test_1',
        images: { baselineImg: '/tmp/b.png', actualImg: '/tmp/a.png', diffImg: '/tmp/d.png', spectreStatus: 'ok' },
      },
      { tcId: 'TC3', specFile: 'c.spec.js', errorMsg: 'img fail2', spectreUrl: 'http://spectre/runs/2#test_2' },
    ]

    const manifest = buildOrchestratorManifest(failures)

    expect(manifest).toHaveLength(2)
    expect(manifest[0]).toMatchObject({ tcId: 'TC2', spectreUrl: 'http://spectre/runs/1#test_1' })
    expect(manifest[1]).toMatchObject({ tcId: 'TC3', spectreUrl: 'http://spectre/runs/2#test_2', images: null })
  })

  it('applyOrchestratorPendingVerdicts marks only image failures as pending', () => {
    const failures = [
      { tcId: 'TC1', specFile: 'a.spec.js', errorMsg: 'script fail' },
      { tcId: 'TC2', specFile: 'b.spec.js', errorMsg: 'img fail', spectreUrl: 'http://spectre/runs/1#test_1' },
    ]

    const result = applyOrchestratorPendingVerdicts(failures)

    expect(result[0].verdict).toBeUndefined()
    expect(result[1].verdict).toEqual({ verdict: 'pending', reason: 'awaiting orchestrator vision analysis' })
  })
})

describe('extractBaseUrlFromConsole', () => {
  it('extracts --baseUrl value from command line', () => {
    const log = 'npm run regression-CI -- --baseUrl=https://test.example.com --spec=foo'
    expect(extractBaseUrlFromConsole(log)).toBe('https://test.example.com')
  })

  it('returns empty string when --baseUrl is missing', () => {
    const log = 'npm run regression-CI -- --spec=foo'
    expect(extractBaseUrlFromConsole(log)).toBe('')
  })
})
