// skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.noAudit.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runPhase5bReconciliation } from '../lib/runPhase5bReconciliation.mjs'

let runDir, oldEnabled
beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'rec-noaudit-'))
  oldEnabled = process.env.FQPO_XF_AUDIT_ENABLED
  process.env.FQPO_XF_AUDIT_ENABLED = 'true'
  delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
})
afterEach(() => {
  rmSync(runDir, { recursive: true, force: true })
  process.env.FQPO_XF_AUDIT_ENABLED = oldEnabled
})

describe('runPhase5bReconciliation no audit (AC-REC-12, AC-T-11)', () => {
  it('skips cleanly when xf_audit.json is absent', async () => {
    const result = await runPhase5bReconciliation('TEST-1', runDir, { draftPath: join(runDir, 'drafts/x.md'), state: { task: {} } })
    expect(result).toEqual({ skipped: true, reason: 'no-audit-file' })
  })
})
