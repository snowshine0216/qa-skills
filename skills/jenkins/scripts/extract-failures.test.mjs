import { describe, it, expect } from 'vitest'
import { extractFailures, matchArtifactsToTests } from './extract-failures.mjs'

describe('extractFailures', () => {
  it('returns empty array for empty string', () => {
    expect(extractFailures('')).toEqual([])
  })

  it('extracts failure records from FAIL: lines', () => {
    const text = 'FAIL: com.example.LoginTest.testLoginButton\nsome other line\nFAILED: com.example.SignupTest'
    const results = extractFailures(text)
    expect(results).toHaveLength(2)
    expect(results[0].testName).toBe('com.example.LoginTest.testLoginButton')
    expect(results[1].testName).toBe('com.example.SignupTest')
  })

  it('extracts screenshot paths from comparison failed lines', () => {
    const text = 'Screenshot comparison failed for /tmp/actual_login.png'
    const results = extractFailures(text)
    expect(results).toHaveLength(1)
    expect(results[0].screenshotPath).toBe('/tmp/actual_login.png')
  })

  it('returns records with raw text for AssertionError lines', () => {
    const text = 'AssertionError: expected true SomeModule'
    const results = extractFailures(text)
    expect(results).toHaveLength(1)
    expect(results[0].rawLine).toBe(text)
  })

  it('skips non-failure lines', () => {
    const text = 'INFO: Starting test suite\nPASS: com.example.OkTest\nDone.'
    const results = extractFailures(text)
    expect(results).toEqual([])
  })
})

describe('matchArtifactsToTests', () => {
  it('matches artifacts to failures by filename convention', () => {
    const artifacts = [{ fileName: 'LoginTest_testLoginButton_baseline.png' }]
    const failures = [
      { testName: 'com.example.LoginTest.testLoginButton', rawLine: 'FAIL: ...', screenshotPath: null },
    ]
    const { matched, unmatched } = matchArtifactsToTests(artifacts, failures)
    expect(matched).toHaveLength(1)
    expect(matched[0].artifactFile).toBe('LoginTest_testLoginButton_baseline.png')
    expect(unmatched).toHaveLength(0)
  })

  it('returns unmatched list when no artifacts match', () => {
    const artifacts = [{ fileName: 'UnrelatedScreen_baseline.png' }]
    const failures = [
      { testName: 'com.example.LoginTest.testLoginButton', rawLine: 'FAIL: ...', screenshotPath: null },
    ]
    const { matched, unmatched } = matchArtifactsToTests(artifacts, failures)
    expect(matched).toHaveLength(0)
    expect(unmatched).toHaveLength(1)
    expect(unmatched[0].testName).toBe('com.example.LoginTest.testLoginButton')
  })
})
