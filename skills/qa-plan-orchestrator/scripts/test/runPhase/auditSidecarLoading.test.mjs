import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadAuditSidecar } from "../../lib/postValidate/auditSidecarShapeCheck.mjs"
import { resolveDraftPath } from "../../lib/draftPaths/draftPathResolver.mjs"
import { buildSpineValidationChecks } from "../../lib/spine/coverageLedgerMapping.mjs"
import { validateDraftCoveragePreservation, parseRoundFromDraftPath } from "../../lib/reviewContracts/qaPlanValidators.mjs"
import { AUDIT_SIDECAR_SHAPE_CHECK_SOURCE, ALL_PHASE_SOURCE } from "./fixtures/auditSidecar.mjs"

describe('loadAuditSidecar', () => {
  it('returns {} when the sidecar file is absent (backward compatible)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-sidecar-'))
    try {
      const result = await loadAuditSidecar(dir, 'phase6', 2)
      expect(result).toEqual({})
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('returns the parsed sidecar when present', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-sidecar-'))
    try {
      const sidecar = { round: 2, removed: [{ removed_title: 'A', disposition: 'merged-into', target_title: 'B', reason: 'r' }] }
      writeFileSync(join(dir, 'coverage_preservation_audit_phase6_r2.json'), JSON.stringify(sidecar))
      const result = await loadAuditSidecar(dir, 'phase6', 2)
      expect(result).toEqual(sidecar)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('prefers the repair-specific sidecar emitted by a pending refactor repair', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-sidecar-repair-'))
    try {
      const defaultSidecar = { round: 2, removed: [] }
      const repairSidecar = { round: 2, removed: [{ removed_title: 'A', disposition: 'merged-into', target_title: 'B', reason: 'repair' }] }
      const repairPath = join(dir, 'coverage_preservation_audit_phase5b_r2_repair_a1.json')
      writeFileSync(join(dir, 'coverage_preservation_audit_phase5b_r2.json'), JSON.stringify(defaultSidecar))
      writeFileSync(repairPath, JSON.stringify(repairSidecar))

      expect(await loadAuditSidecar(dir, 'phase5b', 2, [repairPath])).toEqual(repairSidecar)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('returns {} (does not throw) when the sidecar file is not valid JSON', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-sidecar-'))
    try {
      writeFileSync(join(dir, 'coverage_preservation_audit_phase6_r2.json'), '{not valid json')
      const result = await loadAuditSidecar(dir, 'phase6', 2)
      expect(result).toEqual({})
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('targets the round-specific filename (a different round file is not matched)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-sidecar-'))
    try {
      const sidecar = { round: 3, removed: [{ removed_title: 'X', disposition: 'out-of-scope', target_title: null, reason: 'r' }] }
      writeFileSync(join(dir, 'coverage_preservation_audit_phase6_r3.json'), JSON.stringify(sidecar))
      const result = await loadAuditSidecar(dir, 'phase6', 2)
      expect(result).toEqual({})
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  // Task 3.3 mandated obligation #1: phase5a and phase6 both restart their
  // round counter at 1 (independent task[phaseId + '_round'] fields), so a
  // single run dir can hold a round-1 draft for BOTH phases at once. The
  // bare coverage_preservation_audit_r1.json filename (no phase segment)
  // would let phase6's round-1 write clobber phase5a's round-1 sidecar on
  // disk. The phase-qualified filename keeps them independently addressable.
  it('does not collide across phases at the same round number (filename is phase-qualified)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-sidecar-'))
    try {
      const phase5aSidecar = { round: 1, removed: [{ removed_title: 'Phase5a removal', disposition: 'merged-into', target_title: 'Survivor A', reason: 'r5a' }] }
      const phase6Sidecar = { round: 1, removed: [{ removed_title: 'Phase6 removal', disposition: 'out-of-scope', target_title: null, reason: 'r6' }] }
      writeFileSync(join(dir, 'coverage_preservation_audit_phase5a_r1.json'), JSON.stringify(phase5aSidecar))
      writeFileSync(join(dir, 'coverage_preservation_audit_phase6_r1.json'), JSON.stringify(phase6Sidecar))

      const resultPhase5a = await loadAuditSidecar(dir, 'phase5a', 1)
      const resultPhase6 = await loadAuditSidecar(dir, 'phase6', 1)

      expect(resultPhase5a).toEqual(phase5aSidecar)
      expect(resultPhase6).toEqual(phase6Sidecar)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
