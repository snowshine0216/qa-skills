import { describe, it, expect } from 'vitest'
import { USAGE_REPORTING_INSTRUCTION } from '../usageReportingInstruction.mjs'

describe('USAGE_REPORTING_INSTRUCTION', () => {
  it('is a non-empty string', () => {
    expect(typeof USAGE_REPORTING_INSTRUCTION).toBe('string')
    expect(USAGE_REPORTING_INSTRUCTION.length).toBeGreaterThan(0)
  })

  it('contains the level-2 ## Usage header', () => {
    expect(USAGE_REPORTING_INSTRUCTION).toMatch(/^## Usage/m)
  })

  it('enumerates the four token keys the parser expects', () => {
    for (const key of ['input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_creation_tokens']) {
      expect(USAGE_REPORTING_INSTRUCTION).toContain(key)
    }
  })

  it('states that the section is required and must not be omitted', () => {
    expect(USAGE_REPORTING_INSTRUCTION).toMatch(/REQUIRED/i)
    expect(USAGE_REPORTING_INSTRUCTION).toMatch(/not omit|do not omit/i)
  })
})
