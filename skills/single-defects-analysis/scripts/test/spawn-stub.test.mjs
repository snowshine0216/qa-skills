import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { processManifest } from '../lib/spawn-stub.mjs'

describe('processManifest (stub mode)', () => {
  let tmpDir

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'spawn-stub-'))
    delete process.env.SPAWN_BRIDGE
  })

  afterEach(() => rmSync(tmpDir, { recursive: true }))

  it('writes stub _impact.md for each manifest request', () => {
    const manifest = {
      requests: [
        { openclaw: { args: { label: 'pr-1', output_file: join(tmpDir, 'pr1_impact.md') } } },
        { openclaw: { args: { label: 'pr-2', output_file: join(tmpDir, 'pr2_impact.md') } } },
      ],
    }
    const result = processManifest(manifest)
    expect(existsSync(join(tmpDir, 'pr1_impact.md'))).toBe(true)
    expect(existsSync(join(tmpDir, 'pr2_impact.md'))).toBe(true)
    expect(result.processed).toBe(2)
  })

  it('stub file contains required impact section header', () => {
    const manifest = {
      requests: [
        { openclaw: { args: { label: 'pr-1', output_file: join(tmpDir, 'pr1_impact.md') } } },
      ],
    }
    processManifest(manifest)
    const content = readFileSync(join(tmpDir, 'pr1_impact.md'), 'utf8')
    expect(content).toContain('# PR Impact')
  })

  it('returns processed: 0 for empty requests array', () => {
    const result = processManifest({ requests: [] })
    expect(result.processed).toBe(0)
  })

  it('skips requests with no output_file', () => {
    const manifest = {
      requests: [
        { openclaw: { args: { label: 'pr-1' } } }, // no output_file
      ],
    }
    const result = processManifest(manifest)
    expect(result.processed).toBe(0)
  })
})
