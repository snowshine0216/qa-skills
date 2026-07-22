// Mirrored leaf test for scripts/lib/xfAudit/phase5bReconciliationWriter.mjs.
// emitFeedbackRows already has dedicated coverage at
// scripts/test/xfAudit/xfAuditFeedbackEmitter.test.mjs (same xfAudit domain
// dir, imported via the runPhase5bReconciliation.mjs facade re-export of
// this same leaf), and applyReconciliationOutcome is exercised end-to-end via
// scripts/test/runPhase5bReconciliation.integration.test.mjs. readJsonFile —
// the one export with no coverage anywhere — is a real "parse or fail loud"
// boundary this module builds on for xf_audit_summary.json/invariants.json,
// so it earns its own direct proof.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readJsonFile } from '../../lib/xfAudit/phase5bReconciliationWriter.mjs'

describe('readJsonFile', () => {
  let dir
  afterEach(() => {
    if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined }
  })

  it('returns the parsed object for valid JSON', async () => {
    dir = mkdtempSync(join(tmpdir(), 'read-json-file-'))
    const path = join(dir, 'doc.json')
    writeFileSync(path, JSON.stringify({ wall_clock_ms: 4200, verdict_drift_count: 2 }))
    await expect(readJsonFile(path)).resolves.toEqual({ wall_clock_ms: 4200, verdict_drift_count: 2 })
  })

  it('throws (never returns a default) when the file is malformed JSON', async () => {
    dir = mkdtempSync(join(tmpdir(), 'read-json-file-'))
    const path = join(dir, 'doc.json')
    writeFileSync(path, 'not json {{{')
    await expect(readJsonFile(path)).rejects.toThrow()
  })

  it('throws (never returns a default) when the file does not exist', async () => {
    dir = mkdtempSync(join(tmpdir(), 'read-json-file-'))
    await expect(readJsonFile(join(dir, 'absent.json'))).rejects.toThrow()
  })
})
