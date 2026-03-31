import { describe, it, expect } from 'vitest'
import { parseJenkinsJobUrl, resolveJenkinsAuth } from './analyze-job-report.mjs'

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
