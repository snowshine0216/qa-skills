import { describe, it, expect } from 'vitest'
import { sanitizeTableValue, sanitizeMultipleValues, sanitizeForMarkdownTable } from '../markdown-sanitizer.mjs'

describe('sanitizeTableValue', () => {
  it('should strip pipe characters from string values', () => {
    const input = 'job|name|with|pipes'
    const expected = 'jobnamewithpipes'
    expect(sanitizeTableValue(input)).toBe(expected)
  })

  it('should strip newline characters from string values', () => {
    const input = 'job\nname\nwith\nnewlines'
    const expected = 'jobnamewithnewlines'
    expect(sanitizeTableValue(input)).toBe(expected)
  })

  it('should strip carriage return and newline characters', () => {
    const input = 'job\r\nname\rwith\nvarious\r\nnewlines'
    const expected = 'jobnamewithvariousnewlines'
    expect(sanitizeTableValue(input)).toBe(expected)
  })

  it('should handle mixed pipe and newline characters', () => {
    const input = 'job|name\nwith|mixed\r\ncharacters|'
    const expected = 'jobnamewithmixedcharacters'
    expect(sanitizeTableValue(input)).toBe(expected)
  })

  it('should handle empty strings', () => {
    expect(sanitizeTableValue('')).toBe('')
  })

  it('should handle null and undefined values', () => {
    expect(sanitizeTableValue(null)).toBe('')
    expect(sanitizeTableValue(undefined)).toBe('')
  })

  it('should handle non-string values by converting to string first', () => {
    expect(sanitizeTableValue(123)).toBe('123')
    expect(sanitizeTableValue(true)).toBe('true')
    expect(sanitizeTableValue(false)).toBe('false')
  })

  it('should preserve safe characters and content', () => {
    const input = 'safe-job_name.with/special:chars@domain.com'
    expect(sanitizeTableValue(input)).toBe(input)
  })

  it('should handle URLs with dangerous characters', () => {
    const input = 'https://ci.example.com/job/test|build/123\nwith-newline'
    const expected = 'https://ci.example.com/job/testbuild/123with-newline'
    expect(sanitizeTableValue(input)).toBe(expected)
  })

  it('should handle job names with injection attempts', () => {
    const input = 'malicious|job| [![evil](http://evil.com)](http://evil.com) |\nnewline'
    const expected = 'maliciousjob [![evil](http://evil.com)](http://evil.com) newline'
    expect(sanitizeTableValue(input)).toBe(expected)
  })
})

describe('sanitizeMultipleValues', () => {
  it('should sanitize multiple string values', () => {
    const inputs = ['job|name', 'https://url\nwith-newline', 'tc|id|123']
    const expected = ['jobname', 'https://urlwith-newline', 'tcid123']
    expect(sanitizeMultipleValues(...inputs)).toEqual(expected)
  })

  it('should handle mixed types in multiple values', () => {
    const inputs = ['job|name', null, 123, 'url\nwith-newline']
    const expected = ['jobname', '', '123', 'urlwith-newline']
    expect(sanitizeMultipleValues(...inputs)).toEqual(expected)
  })

  it('should handle empty array', () => {
    expect(sanitizeMultipleValues()).toEqual([])
  })

  it('should not mutate input arrays', () => {
    const inputs = ['job|name', 'url\ntest']
    const originalInputs = [...inputs]
    sanitizeMultipleValues(...inputs)
    expect(inputs).toEqual(originalInputs)
  })
})

describe('sanitizeForMarkdownTable', () => {
  it('should provide convenience function for safe table interpolation', () => {
    const jobName = 'test|job\nname'
    const ciUrl = 'https://ci.example.com/job/test|build/123\nwith-newline'
    const buildUrl = 'https://build.url|with|pipes'

    const [safeJobName, safeCiUrl, safeBuildUrl] = sanitizeForMarkdownTable(
      jobName,
      ciUrl,
      buildUrl
    )

    expect(safeJobName).toBe('testjobname')
    expect(safeCiUrl).toBe('https://ci.example.com/job/testbuild/123with-newline')
    expect(safeBuildUrl).toBe('https://build.urlwithpipes')
  })

  it('should work with empty inputs', () => {
    expect(sanitizeForMarkdownTable()).toEqual([])
  })
})