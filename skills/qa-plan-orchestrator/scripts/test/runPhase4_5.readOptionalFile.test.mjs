// readOptionalFile must distinguish "file truly absent" (ENOENT → null) from
// real failure modes (EACCES, EISDIR, programming bug → propagate). The bug
// before this fix collapsed everything to null, so a permission misconfiguration
// silently produced a degraded auditor prompt with no signal.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readOptionalFile } from '../lib/runPhase4_5.mjs'

describe('readOptionalFile — ENOENT-only narrowing', () => {
  it('returns null when the file is absent (ENOENT)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'read-optional-'))
    try {
      const result = await readOptionalFile(join(dir, 'missing.txt'))
      expect(result).toBeNull()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('returns the file contents when present', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'read-optional-'))
    try {
      const p = join(dir, 'hello.txt')
      writeFileSync(p, 'hi\n')
      const result = await readOptionalFile(p)
      expect(result).toBe('hi\n')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('propagates non-ENOENT errors (e.g. EISDIR on a directory path)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'read-optional-'))
    try {
      // Passing a directory path to readFile(path, 'utf8') yields EISDIR on
      // POSIX systems — the bug before this fix collapsed that to null.
      await expect(readOptionalFile(dir)).rejects.toThrow()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
