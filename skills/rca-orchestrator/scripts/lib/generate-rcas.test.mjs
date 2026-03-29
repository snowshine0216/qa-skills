import { describe, it, expect } from 'vitest'
import { shouldReuse, normalizeResult } from './generate-rcas.mjs'
import { existsSync } from 'fs'
import { join } from 'path'
import os from 'os'
import { mkdirSync, writeFileSync } from 'fs'

describe('shouldReuse', () => {
  it('returns false when reuse is false', () => {
    expect(shouldReuse('/some/file.md', false)).toBe(false)
  })

  it('returns false when reuse is true but file does not exist', () => {
    expect(shouldReuse('/nonexistent/path/QA-9999.md', true)).toBe(false)
  })

  it('returns true when reuse is true and file exists', () => {
    const tmpDir = os.tmpdir()
    const tmpFile = join(tmpDir, `test-rca-${Date.now()}.md`)
    writeFileSync(tmpFile, '# RCA content')
    expect(shouldReuse(tmpFile, true)).toBe(true)
  })
})

describe('normalizeResult', () => {
  it('returns a result object with the correct shape', () => {
    const result = normalizeResult('QA-1234', '/output/rca/QA-1234.md', 'completed', null)
    expect(result).toEqual({
      issueKey: 'QA-1234',
      outputFile: '/output/rca/QA-1234.md',
      status: 'completed',
      error: null,
    })
  })

  it('includes error when provided', () => {
    const result = normalizeResult('QA-1234', '/output/rca/QA-1234.md', 'failed', 'Bridge error')
    expect(result.error).toBe('Bridge error')
    expect(result.status).toBe('failed')
  })

  it('returns status "reused" for reused files', () => {
    const result = normalizeResult('QA-5678', '/output/rca/QA-5678.md', 'reused', null)
    expect(result.status).toBe('reused')
  })

  it('is deterministic — same input produces same output', () => {
    const a = normalizeResult('QA-1', '/out/QA-1.md', 'completed', null)
    const b = normalizeResult('QA-1', '/out/QA-1.md', 'completed', null)
    expect(a).toEqual(b)
  })
})
