import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { validateMetadata, validateFinalFailures, logValidationWarning } from '../schema-validator.mjs'

describe('validateMetadata', () => {
  let consoleWarnSpy

  beforeEach(() => {
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns true for valid metadata with baseUrl string', () => {
    const metadata = {
      jobUrl: 'http://ci.example.com/job/test/123/',
      date: '2026-04-19',
      baseUrl: 'https://app.example.com'
    }
    expect(validateMetadata(metadata)).toBe(true)
    expect(consoleWarnSpy).not.toHaveBeenCalled()
  })

  it('returns true for valid metadata with baseUrl null', () => {
    const metadata = {
      jobUrl: 'http://ci.example.com/job/test/123/',
      date: '2026-04-19',
      baseUrl: null
    }
    expect(validateMetadata(metadata)).toBe(true)
    expect(consoleWarnSpy).not.toHaveBeenCalled()
  })

  it('returns false and warns when jobUrl is missing', () => {
    const metadata = { date: '2026-04-19', baseUrl: null }
    expect(validateMetadata(metadata)).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] metadata.json: missing required field "jobUrl"')
  })

  it('returns false and warns when date is missing', () => {
    const metadata = { jobUrl: 'http://ci.example.com/job/test/123/', baseUrl: null }
    expect(validateMetadata(metadata)).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] metadata.json: missing required field "date"')
  })

  it('returns false and warns when baseUrl is missing', () => {
    const metadata = { jobUrl: 'http://ci.example.com/job/test/123/', date: '2026-04-19' }
    expect(validateMetadata(metadata)).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] metadata.json: missing required field "baseUrl"')
  })

  it('returns false and warns when jobUrl is not a string', () => {
    const metadata = { jobUrl: 123, date: '2026-04-19', baseUrl: null }
    expect(validateMetadata(metadata)).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] metadata.json: field "jobUrl" must be a string')
  })

  it('returns false and warns when date is not a string', () => {
    const metadata = { jobUrl: 'http://ci.example.com/job/test/123/', date: 20260419, baseUrl: null }
    expect(validateMetadata(metadata)).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] metadata.json: field "date" must be a string')
  })

  it('returns false and warns when baseUrl is not a string or null', () => {
    const metadata = { jobUrl: 'http://ci.example.com/job/test/123/', date: '2026-04-19', baseUrl: 123 }
    expect(validateMetadata(metadata)).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] metadata.json: field "baseUrl" must be a string or null')
  })

  it('returns false and warns for null input', () => {
    expect(validateMetadata(null)).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] metadata.json: input must be an object')
  })

  it('returns false and warns for string input', () => {
    expect(validateMetadata('invalid')).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] metadata.json: input must be an object')
  })
})

describe('validateFinalFailures', () => {
  let consoleWarnSpy

  beforeEach(() => {
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns true for empty array', () => {
    expect(validateFinalFailures([])).toBe(true)
    expect(consoleWarnSpy).not.toHaveBeenCalled()
  })

  it('returns true for valid minimal failure', () => {
    const failures = [{
      tcId: 'TC001',
      specFile: 'test.spec.js',
      errorMsg: 'Button not found'
    }]
    expect(validateFinalFailures(failures)).toBe(true)
    expect(consoleWarnSpy).not.toHaveBeenCalled()
  })

  it('returns true for valid image comparison failure', () => {
    const failures = [{
      tcId: 'TC002',
      specFile: 'visual.spec.js',
      errorMsg: 'Screenshot "toolbar" doesn\'t match the baseline. Visit http://spectre.example.com/runs/1#test_123 for details.',
      spectreUrl: 'http://spectre.example.com/runs/1#test_123',
      verdict: {
        verdict: 'real_failure',
        reason: 'UI regression detected'
      }
    }]
    expect(validateFinalFailures(failures)).toBe(true)
    expect(consoleWarnSpy).not.toHaveBeenCalled()
  })

  it('returns true for failure with complete images', () => {
    const failures = [{
      tcId: 'TC003',
      specFile: 'visual.spec.js',
      errorMsg: 'Screenshot comparison failed',
      spectreUrl: 'http://spectre.example.com/runs/1#test_123',
      images: {
        baselineImg: '/path/baseline.png',
        actualImg: '/path/actual.png',
        diffImg: '/path/diff.png',
        spectreStatus: 'ok'
      }
    }]
    expect(validateFinalFailures(failures)).toBe(true)
    expect(consoleWarnSpy).not.toHaveBeenCalled()
  })

  it('returns false and warns when not an array', () => {
    expect(validateFinalFailures('invalid')).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] final-failures.json: input must be an array')
  })

  it('returns false and warns when failure is missing tcId', () => {
    const failures = [{ specFile: 'test.spec.js', errorMsg: 'error' }]
    expect(validateFinalFailures(failures)).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] final-failures.json[0]: missing required field "tcId"')
  })

  it('returns false and warns when failure is missing specFile', () => {
    const failures = [{ tcId: 'TC001', errorMsg: 'error' }]
    expect(validateFinalFailures(failures)).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] final-failures.json[0]: missing required field "specFile"')
  })

  it('returns false and warns when failure is missing errorMsg', () => {
    const failures = [{ tcId: 'TC001', specFile: 'test.spec.js' }]
    expect(validateFinalFailures(failures)).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] final-failures.json[0]: missing required field "errorMsg"')
  })

  it('returns false and warns when tcId is not a string', () => {
    const failures = [{ tcId: 123, specFile: 'test.spec.js', errorMsg: 'error' }]
    expect(validateFinalFailures(failures)).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] final-failures.json[0]: field "tcId" must be a string')
  })

  it('returns false and warns when verdict is missing verdict field', () => {
    const failures = [{
      tcId: 'TC004',
      specFile: 'test.spec.js',
      errorMsg: 'error',
      verdict: { reason: 'some reason' }
    }]
    expect(validateFinalFailures(failures)).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] final-failures.json[0]: verdict.verdict is required')
  })

  it('returns false and warns when verdict is missing reason field', () => {
    const failures = [{
      tcId: 'TC005',
      specFile: 'test.spec.js',
      errorMsg: 'error',
      verdict: { verdict: 'real_failure' }
    }]
    expect(validateFinalFailures(failures)).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] final-failures.json[0]: verdict.reason is required')
  })

  it('returns false and warns when verdict has invalid verdict field', () => {
    const failures = [{
      tcId: 'TC006',
      specFile: 'test.spec.js',
      errorMsg: 'error',
      verdict: { verdict: 'invalid_verdict', reason: 'reason' }
    }]
    expect(validateFinalFailures(failures)).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] final-failures.json[0]: verdict.verdict must be one of: pending, false_alarm, real_failure, update_baseline')
  })

  it('returns false and warns when images is missing required field', () => {
    const failures = [{
      tcId: 'TC007',
      specFile: 'test.spec.js',
      errorMsg: 'error',
      images: {
        baselineImg: '/path/baseline.png',
        actualImg: '/path/actual.png',
        // missing diffImg and spectreStatus
      }
    }]
    expect(validateFinalFailures(failures)).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] final-failures.json[0]: images.diffImg is required')
  })
})

describe('logValidationWarning', () => {
  let consoleWarnSpy

  beforeEach(() => {
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('logs validation warning with prefix', () => {
    logValidationWarning('metadata.json', 'test warning')
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] metadata.json: test warning')
  })
})