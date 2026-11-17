import { describe, it, expect } from 'vitest'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeInclusion } from '../../lib/io/output.mjs'

describe('writeInclusion', () => {
  it('writes output/build-inclusion/<KEY>/inclusion.json under the main root', () => {
    const root = mkdtempSync(join(tmpdir(), 'bi-out-'))
    const path = writeInclusion(root, 'BCIN-1', { verdict: 'included' })
    expect(path).toBe(join(root, 'output', 'build-inclusion', 'BCIN-1', 'inclusion.json'))
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({ verdict: 'included' })
  })
})
