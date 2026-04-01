import { describe, it, expect } from 'vitest'
import { parseJenkinsJobUrl, resolveJenkinsAuth, sanitizeJobRunKey } from '../jenkins-auth.mjs'

describe('parseJenkinsJobUrl', () => {
  it('extracts baseUrl, jobPath, and buildNumber from a standard URL', () => {
    const result = parseJenkinsJobUrl('https://ci.example.com/job/MyJob/924')
    expect(result).toEqual({
      baseUrl: 'https://ci.example.com',
      jobPath: 'MyJob',
      buildNumber: 924,
    })
  })

  it('handles nested job paths', () => {
    const result = parseJenkinsJobUrl('https://ci.example.com/job/ParentJob/job/ChildJob/42')
    expect(result).toEqual({
      baseUrl: 'https://ci.example.com',
      jobPath: 'ParentJob/ChildJob',
      buildNumber: 42,
    })
  })

  it('skips /view/<name> segments', () => {
    const result = parseJenkinsJobUrl('https://ci.example.com/view/All/job/MyJob/7')
    expect(result).toEqual({
      baseUrl: 'https://ci.example.com',
      jobPath: 'MyJob',
      buildNumber: 7,
    })
  })

  it('decodes percent-encoded job names', () => {
    const result = parseJenkinsJobUrl('https://ci.example.com/job/My%20Job/100')
    expect(result).toEqual({
      baseUrl: 'https://ci.example.com',
      jobPath: 'My Job',
      buildNumber: 100,
    })
  })

  it('strips trailing slash before parsing', () => {
    const result = parseJenkinsJobUrl('https://ci.example.com/job/MyJob/924/')
    expect(result).toEqual({
      baseUrl: 'https://ci.example.com',
      jobPath: 'MyJob',
      buildNumber: 924,
    })
  })

  it('preserves port in baseUrl', () => {
    const result = parseJenkinsJobUrl('http://ci.example.com:8080/job/MyJob/5')
    expect(result.baseUrl).toBe('http://ci.example.com:8080')
  })

  it('throws when the URL has no valid build number', () => {
    expect(() => parseJenkinsJobUrl('https://ci.example.com/job/MyJob')).toThrow(
      'Could not parse build number from URL'
    )
  })

  it('throws when the last segment is not a number', () => {
    expect(() => parseJenkinsJobUrl('https://ci.example.com/job/MyJob/lastSuccessfulBuild')).toThrow(
      'Could not parse build number from URL'
    )
  })
})

describe('resolveJenkinsAuth', () => {
  it('returns user and token when origin matches a configured URL', () => {
    const config = {
      JENKINS_ANDROID_CI_URL: 'https://ci.example.com',
      JENKINS_ANDROID_CI_USER: 'alice',
      JENKINS_ANDROID_CI_TOKEN: 'tok123',
    }
    const result = resolveJenkinsAuth('https://ci.example.com', config)
    expect(result).toEqual({ user: 'alice', token: 'tok123' })
  })

  it('matches by origin, ignoring path differences', () => {
    const config = {
      JENKINS_ANDROID_CI_URL: 'https://ci.example.com/some/path',
      JENKINS_ANDROID_CI_USER: 'alice',
      JENKINS_ANDROID_CI_TOKEN: 'tok123',
    }
    const result = resolveJenkinsAuth('https://ci.example.com', config)
    expect(result).toEqual({ user: 'alice', token: 'tok123' })
  })

  it('throws when URL matches but credentials are incomplete (missing user)', () => {
    const config = {
      JENKINS_ANDROID_CI_URL: 'https://ci.example.com',
      JENKINS_ANDROID_CI_TOKEN: 'tok123',
    }
    expect(() => resolveJenkinsAuth('https://ci.example.com', config)).toThrow(
      'credentials are incomplete'
    )
  })

  it('throws when URL matches but credentials are incomplete (missing token)', () => {
    const config = {
      JENKINS_ANDROID_CI_URL: 'https://ci.example.com',
      JENKINS_ANDROID_CI_USER: 'alice',
    }
    expect(() => resolveJenkinsAuth('https://ci.example.com', config)).toThrow(
      'credentials are incomplete'
    )
  })

  it('falls back to DEFAULT_CI when no URL matches', () => {
    const config = {
      JENKINS_DEFAULT_CI: 'android-ci',
      JENKINS_ANDROID_CI_URL: 'https://other.example.com',
      JENKINS_ANDROID_CI_USER: 'bob',
      JENKINS_ANDROID_CI_TOKEN: 'tok456',
    }
    const result = resolveJenkinsAuth('https://ci.example.com', config)
    expect(result).toEqual({ user: 'bob', token: 'tok456' })
  })

  it('DEFAULT_CI converts hyphens to underscores when looking up credentials', () => {
    const config = {
      JENKINS_DEFAULT_CI: 'my-ci',
      JENKINS_MY_CI_USER: 'carol',
      JENKINS_MY_CI_TOKEN: 'tok789',
    }
    const result = resolveJenkinsAuth('https://unknown.example.com', config)
    expect(result).toEqual({ user: 'carol', token: 'tok789' })
  })

  it('throws when no URL matches and no DEFAULT_CI is set', () => {
    const config = {
      JENKINS_ANDROID_CI_URL: 'https://other.example.com',
      JENKINS_ANDROID_CI_USER: 'alice',
      JENKINS_ANDROID_CI_TOKEN: 'tok',
    }
    expect(() => resolveJenkinsAuth('https://ci.example.com', config)).toThrow(
      'No Jenkins auth found for https://ci.example.com'
    )
  })

  it('throws and lists known instances when no match found', () => {
    const config = {
      JENKINS_FOO_URL: 'https://foo.example.com',
      JENKINS_FOO_USER: 'u',
      JENKINS_FOO_TOKEN: 't',
    }
    expect(() => resolveJenkinsAuth('https://bar.example.com', config)).toThrow('foo')
  })

  it('skips config entries with invalid URLs without throwing', () => {
    const config = {
      JENKINS_BAD_URL: 'not-a-valid-url',
      JENKINS_GOOD_URL: 'https://ci.example.com',
      JENKINS_GOOD_USER: 'dave',
      JENKINS_GOOD_TOKEN: 'tok',
    }
    const result = resolveJenkinsAuth('https://ci.example.com', config)
    expect(result).toEqual({ user: 'dave', token: 'tok' })
  })
})

describe('sanitizeJobRunKey', () => {
  it('leaves safe names unchanged', () => {
    expect(sanitizeJobRunKey('LibraryWeb_Report_Execution', 42)).toBe('LibraryWeb_Report_Execution_42')
  })

  it('replaces path separators with underscores', () => {
    expect(sanitizeJobRunKey('Folder/SubJob', 7)).toBe('Folder_SubJob_7')
  })

  it('replaces dots and spaces with underscores', () => {
    expect(sanitizeJobRunKey('My Job 1.0', 5)).toBe('My_Job_1_0_5')
  })

  it('handles null buildNumber', () => {
    expect(sanitizeJobRunKey('SomeJob', null)).toBe('SomeJob_null')
  })
})
