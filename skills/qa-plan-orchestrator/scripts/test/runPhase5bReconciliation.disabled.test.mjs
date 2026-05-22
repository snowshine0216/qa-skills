// skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.disabled.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, existsSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runPhase5bReconciliation } from '../lib/runPhase5bReconciliation.mjs'

let runDir, oldEnabled, oldDisabled
beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'rec-disabled-'))
  oldEnabled = process.env.FQPO_XF_AUDIT_ENABLED
  oldDisabled = process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
})
afterEach(() => {
  rmSync(runDir, { recursive: true, force: true })
  process.env.FQPO_XF_AUDIT_ENABLED = oldEnabled
  process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI = oldDisabled
})

describe('runPhase5bReconciliation disabled path (AC-WIRE-5, AC-T-10)', () => {
  it('returns no-op when FQPO_XF_AUDIT_ENABLED is unset/false (no fs reads beyond env check)', async () => {
    process.env.FQPO_XF_AUDIT_ENABLED = 'false'
    delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
    // Pre-create xf_audit.json to confirm the function does NOT read it.
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'xf_audit.json'), JSON.stringify({ schema_version: 1, verdicts: [] }))
    const result = await runPhase5bReconciliation('TEST-1', runDir, { draftPath: join(runDir, 'drafts/x.md'), state: { task: {} } })
    expect(result).toEqual({ skipped: true, reason: 'disabled-by-env' })
  })

  it('returns no-op when FQPO_XF_AUDIT_DISABLED_BY_CLI=true', async () => {
    process.env.FQPO_XF_AUDIT_ENABLED = 'true'
    process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI = 'true'
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'xf_audit.json'), JSON.stringify({ schema_version: 1, verdicts: [] }))
    const result = await runPhase5bReconciliation('TEST-2', runDir, { draftPath: join(runDir, 'drafts/x.md'), state: { task: {} } })
    expect(result).toEqual({ skipped: true, reason: 'disabled-by-cli' })
  })
})
