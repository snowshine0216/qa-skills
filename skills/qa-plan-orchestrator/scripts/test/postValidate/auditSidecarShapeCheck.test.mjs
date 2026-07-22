// Mirrored leaf test for scripts/lib/postValidate/auditSidecarShapeCheck.mjs
// — the coverage-preservation audit sidecar loader + schema-shape check
// shared by postValidatePhase5a/5b/6.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadAuditSidecar, buildAuditSidecarShapeCheck } from '../../lib/postValidate/auditSidecarShapeCheck.mjs'

describe('loadAuditSidecar', () => {
  let dir
  afterEach(() => {
    if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined }
  })

  it('returns {} when the sidecar file does not exist', async () => {
    dir = mkdtempSync(join(tmpdir(), 'audit-sidecar-'))
    await expect(loadAuditSidecar(dir, 'phase5b', 1)).resolves.toEqual({})
  })

  it('returns the parsed JSON when the sidecar file is valid', async () => {
    dir = mkdtempSync(join(tmpdir(), 'audit-sidecar-'))
    const sidecar = { round: 'phase5b', removed: [{ removed_title: 'x', disposition: 'out-of-scope', target_title: null, reason: 'unsupported by evidence' }] }
    writeFileSync(join(dir, 'coverage_preservation_audit_phase5b_r1.json'), JSON.stringify(sidecar))
    await expect(loadAuditSidecar(dir, 'phase5b', 1)).resolves.toEqual(sidecar)
  })

  it('degrades to {} (never throws) when the sidecar file is malformed JSON', async () => {
    dir = mkdtempSync(join(tmpdir(), 'audit-sidecar-'))
    writeFileSync(join(dir, 'coverage_preservation_audit_phase5b_r1.json'), 'not json {{{')
    await expect(loadAuditSidecar(dir, 'phase5b', 1)).resolves.toEqual({})
  })
})

describe('buildAuditSidecarShapeCheck', () => {
  it('contributes no check entries when the sidecar is empty (nothing to schema-validate)', () => {
    expect(buildAuditSidecarShapeCheck('phase5b audit sidecar shape', {})).toEqual([])
  })

  it('contributes exactly one check entry, running validateAuditSidecar, when the sidecar is non-empty', () => {
    const sidecar = { round: 'phase5b', removed: [{ removed_title: 'x' }] } // missing disposition/reason
    const checks = buildAuditSidecarShapeCheck('phase5b audit sidecar shape', sidecar, { run: {}, phaseId: 'phase5b' })
    expect(checks).toHaveLength(1)
    expect(checks[0].label).toBe('phase5b audit sidecar shape')
    expect(checks[0].advisoryContext).toEqual({ run: {}, phaseId: 'phase5b' })
    expect(checks[0].result.ok).toBe(false)
    expect(checks[0].result.failures.some((f) => /missing reason/.test(f))).toBe(true)
  })

  it('reports ok:true when every removed row is well-formed', () => {
    const sidecar = { round: 'phase5b', removed: [{ removed_title: 'x', disposition: 'out-of-scope', target_title: null, reason: 'confirmed by user' }] }
    const checks = buildAuditSidecarShapeCheck('phase5b audit sidecar shape', sidecar)
    expect(checks[0].result.ok).toBe(true)
  })
})
