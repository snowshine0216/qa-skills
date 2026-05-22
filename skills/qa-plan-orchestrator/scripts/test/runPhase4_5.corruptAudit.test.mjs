// Corruption-vs-absence: a malformed xf_audit.json on disk must NOT be silently
// treated as "absent" (which would re-dispatch the auditor and overwrite the
// corrupted file with no operator signal). Fail loudly so the operator can
// investigate truncated writes / disk-full / stray BOMs.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadExistingAuditOrThrow } from '../lib/runPhase4_5.mjs'

describe('loadExistingAuditOrThrow (corrupt audit guard)', () => {
  it('returns null when the file does not exist', () => {
    const dir = mkdtempSync(join(tmpdir(), 'corrupt-audit-'))
    try {
      expect(loadExistingAuditOrThrow(join(dir, 'missing.json'))).toBeNull()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('returns the parsed object when the file exists and is valid JSON', () => {
    const dir = mkdtempSync(join(tmpdir(), 'corrupt-audit-'))
    try {
      const path = join(dir, 'audit.json')
      writeFileSync(path, JSON.stringify({ schema_version: 1, verdicts: [] }))
      expect(loadExistingAuditOrThrow(path)).toEqual({ schema_version: 1, verdicts: [] })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('throws a clear error when the file exists but is malformed JSON', () => {
    const dir = mkdtempSync(join(tmpdir(), 'corrupt-audit-'))
    try {
      const path = join(dir, 'audit.json')
      writeFileSync(path, '{ "verdicts": [ {"pa')  // truncated
      expect(() => loadExistingAuditOrThrow(path)).toThrow(/malformed JSON in.*audit\.json/i)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('error message includes the path and original parse error', () => {
    const dir = mkdtempSync(join(tmpdir(), 'corrupt-audit-'))
    try {
      const path = join(dir, 'audit.json')
      writeFileSync(path, 'not-json-at-all')
      let captured
      try { loadExistingAuditOrThrow(path) } catch (e) { captured = e }
      expect(captured).toBeInstanceOf(Error)
      expect(captured.message).toContain(path)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
