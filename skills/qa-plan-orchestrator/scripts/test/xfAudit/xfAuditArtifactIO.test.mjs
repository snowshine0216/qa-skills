// Characterization tests for the xf-audit artifact I/O helpers extracted out
// of runPhase4_5.mjs (batch-6) — see
// scripts/test/runPhase4_5.readOptionalFile.test.mjs and
// scripts/test/runPhase4_5.corruptAudit.test.mjs for the pre-existing pinned
// contract (still importing from runPhase4_5.mjs's back-compat re-export);
// this file additionally pins the leaf's own physical-home import.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readOptionalFile, loadExistingAuditOrThrow } from '../../lib/xfAudit/xfAuditArtifactIO.mjs'

describe('readOptionalFile', () => {
  it('returns null for a genuinely absent file (ENOENT)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'xf-artifact-io-'))
    try {
      expect(await readOptionalFile(join(dir, 'missing.txt'))).toBeNull()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('returns the file contents when present', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'xf-artifact-io-'))
    try {
      const p = join(dir, 'present.txt')
      writeFileSync(p, 'hello')
      expect(await readOptionalFile(p)).toBe('hello')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('propagates a non-ENOENT error (e.g. EISDIR) rather than masquerading as absent', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'xf-artifact-io-'))
    try {
      await expect(readOptionalFile(dir)).rejects.toThrow()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('loadExistingAuditOrThrow', () => {
  it('returns null when the file does not exist', () => {
    const dir = mkdtempSync(join(tmpdir(), 'xf-artifact-io-'))
    try {
      expect(loadExistingAuditOrThrow(join(dir, 'missing.json'))).toBeNull()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('returns the parsed JSON when the file is valid', () => {
    const dir = mkdtempSync(join(tmpdir(), 'xf-artifact-io-'))
    try {
      const path = join(dir, 'xf_audit.json')
      writeFileSync(path, JSON.stringify({ schema_version: 1, verdicts: [] }))
      expect(loadExistingAuditOrThrow(path)).toEqual({ schema_version: 1, verdicts: [] })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('throws a path-named error on malformed JSON rather than silently re-dispatching', () => {
    const dir = mkdtempSync(join(tmpdir(), 'xf-artifact-io-'))
    try {
      const path = join(dir, 'xf_audit.json')
      writeFileSync(path, '{ not valid json')
      expect(() => loadExistingAuditOrThrow(path)).toThrow(/malformed JSON in .*xf_audit\.json/i)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
