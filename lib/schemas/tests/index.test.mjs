import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { validateArtifact, validateArtifactFromPath } from '../index.mjs'

describe('validateArtifact', () => {
  let consoleWarnSpy

  beforeEach(() => {
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('validates metadata artifact type', () => {
    const metadata = {
      jobUrl: 'http://ci.example.com/job/test/123/',
      date: '2026-04-19',
      baseUrl: null
    }
    expect(validateArtifact('metadata', metadata)).toBe(true)
    expect(consoleWarnSpy).not.toHaveBeenCalled()
  })

  it('validates final-failures artifact type', () => {
    const failures = [{
      tcId: 'TC001',
      specFile: 'test.spec.js',
      errorMsg: 'Button not found'
    }]
    expect(validateArtifact('final-failures', failures)).toBe(true)
    expect(consoleWarnSpy).not.toHaveBeenCalled()
  })

  it('returns false and warns for unknown artifact type', () => {
    expect(validateArtifact('unknown', {})).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] Unknown artifact type: unknown')
  })

  it('returns false for invalid metadata', () => {
    expect(validateArtifact('metadata', { jobUrl: 'test' })).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] metadata.json: missing required field "date"')
  })

  it('returns false for invalid final-failures', () => {
    expect(validateArtifact('final-failures', 'not-an-array')).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] final-failures.json: input must be an array')
  })
})

describe('validateArtifactFromPath', () => {
  let consoleWarnSpy

  beforeEach(() => {
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('validates metadata.json from path', () => {
    const metadata = {
      jobUrl: 'http://ci.example.com/job/test/123/',
      date: '2026-04-19',
      baseUrl: 'https://app.example.com'
    }
    expect(validateArtifactFromPath('/path/to/metadata.json', metadata)).toBe(true)
    expect(consoleWarnSpy).not.toHaveBeenCalled()
  })

  it('validates final-failures.json from path', () => {
    const failures = [{
      tcId: 'TC001',
      specFile: 'test.spec.js',
      errorMsg: 'Button not found'
    }]
    expect(validateArtifactFromPath('/path/to/final-failures.json', failures)).toBe(true)
    expect(consoleWarnSpy).not.toHaveBeenCalled()
  })

  it('validates with relative path', () => {
    const metadata = {
      jobUrl: 'http://ci.example.com/job/test/123/',
      date: '2026-04-19',
      baseUrl: null
    }
    expect(validateArtifactFromPath('./metadata.json', metadata)).toBe(true)
  })

  it('returns false and warns for unknown file type', () => {
    expect(validateArtifactFromPath('/path/to/unknown.json', {})).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] Cannot determine artifact type from path: /path/to/unknown.json')
  })

  it('returns false for invalid data with correct path', () => {
    expect(validateArtifactFromPath('/path/to/metadata.json', { invalid: true })).toBe(false)
    expect(consoleWarnSpy).toHaveBeenCalledWith('[schema-validator] metadata.json: missing required field "jobUrl"')
  })
})