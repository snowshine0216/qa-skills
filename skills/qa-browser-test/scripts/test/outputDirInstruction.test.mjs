import { describe, it, expect } from 'vitest'
import { buildOutputDirInstruction } from '../lib/outputDirInstruction.mjs'

describe('buildOutputDirInstruction', () => {
  it('returns instruction containing the absolute outputDir path', () => {
    const result = buildOutputDirInstruction('/abs/path/to/output')
    expect(result).toContain('/abs/path/to/output')
    expect(result).toContain('mkdir -p /abs/path/to/output')
  })

  it('includes instruction to write using absolute paths', () => {
    const result = buildOutputDirInstruction('/some/dir')
    expect(result).toContain('absolute paths')
  })

  it('throws when outputDir is undefined', () => {
    expect(() => buildOutputDirInstruction(undefined)).toThrow('outputDir is required')
  })

  it('throws when outputDir is empty string', () => {
    expect(() => buildOutputDirInstruction('')).toThrow('outputDir is required')
  })

  it('throws when outputDir is null', () => {
    expect(() => buildOutputDirInstruction(null)).toThrow('outputDir is required')
  })
})
