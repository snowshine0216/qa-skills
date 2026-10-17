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

describe('phase5a/phase5b/phase6 post-validation schema-validates the audit sidecar (Task 3.3 + fast-follow)', () => {
  it('source pin: validateAuditSidecar is imported and wired at the phase5a, phase5b, and phase6 post-validation sites', () => {
    // Definition + import physically live in postValidate/auditSidecarShapeCheck.mjs
    // (batch-8); the call sites remain in postValidatePhase5a/5b/6 (wherever those
    // currently live — see ALL_PHASE_SOURCE above).
    expect(AUDIT_SIDECAR_SHAPE_CHECK_SOURCE).toMatch(/import\s*\{[^}]*validateAuditSidecar[^}]*\}\s*from\s*'\.\.\/coveragePreservation\/coveragePreservationAudit\.mjs'/)
    // Wired via a shared buildAuditSidecarShapeCheck(label, sidecar, ...) helper
    // (rather than a bare validateAuditSidecar(...) call at each site) so the
    // "skip when absent" gate isn't duplicated per phase.
    expect(AUDIT_SIDECAR_SHAPE_CHECK_SOURCE).toMatch(/export function buildAuditSidecarShapeCheck\(/)
    expect(AUDIT_SIDECAR_SHAPE_CHECK_SOURCE).toMatch(/result:\s*validateAuditSidecar\(sidecar\)/)
    const wiredPhases = [...ALL_PHASE_SOURCE.matchAll(/buildAuditSidecarShapeCheck\('phase(5a|5b|6) audit sidecar shape',\s*phase\1AuditSidecar/g)].map((m) => m[1])
    expect(wiredPhases.sort()).toEqual(['5a', '5b', '6'])
  })

  it('behavioral: a malformed on-disk sidecar (unknown disposition) fails validateAuditSidecar even though auditedRemovals would still treat it as audited', async () => {
    const before = [
      '- Core Functional Flows',
      '    - Sort',
      '        - Sort ascending on metric <P1>',
      '            - do it',
      '        - Sort descending on metric <P1>',
      '            - flip the order and verify',
    ].join('\n')
    const after = [
      '- Core Functional Flows',
      '    - Sort',
      '        - Sort ascending on metric <P1>',
      '            - do it',
    ].join('\n')
    const dir = mkdtempSync(join(tmpdir(), 'audit-sidecar-shape-'))
    try {
      const malformedSidecar = {
        round: 1,
        removed: [{ removed_title: 'Sort descending on metric', disposition: 'dropped', target_title: null, reason: 'x' }],
      }
      writeFileSync(join(dir, 'coverage_preservation_audit_phase6_r1.json'), JSON.stringify(malformedSidecar), 'utf8')
      const sidecar = await loadAuditSidecar(dir, 'phase6', 1)

      // auditedRemovals-based preservation check still passes — this is the gap.
      const preservation = validateDraftCoveragePreservation(before, after, { auditSidecar: sidecar })
      expect(preservation.ok).toBe(true)

      // validateAuditSidecar independently catches the malformed disposition.
      const { validateAuditSidecar } = await import("../../lib/coveragePreservation/coveragePreservationAudit.mjs")
      const shape = validateAuditSidecar(sidecar)
      expect(shape.ok).toBe(false)
      expect(shape.failures[0]).toMatch(/unknown disposition/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  // Fast-follow: phase5b LOADS the sidecar (auditedRemovals feeds the
  // preservation validators) but never schema-validated it, unlike phase5a
  // and phase6 — a malformed disposition/reason/target_title in a 5b round
  // silently passed and became permanently invisible once phase6 diffs
  // against the shrunk baseline. Same shape as the phase6 behavioral test
  // above, but reading the phase5b-qualified sidecar filename
  // (coverage_preservation_audit_phase5b_r1.json).
  it('behavioral (phase5b): a malformed on-disk sidecar at the phase5b-qualified filename fails validateAuditSidecar on a scenario-shrinking 5b draft', async () => {
    const before = [
      '- Core Functional Flows',
      '    - Sort',
      '        - Sort ascending on metric <P1>',
      '            - do it',
      '        - Sort descending on metric <P1>',
      '            - flip the order and verify',
    ].join('\n')
    const after = [
      '- Core Functional Flows',
      '    - Sort',
      '        - Sort ascending on metric <P1>',
      '            - do it',
    ].join('\n')
    const dir = mkdtempSync(join(tmpdir(), 'audit-sidecar-shape-5b-'))
    try {
      const malformedSidecar = {
        round: 1,
        removed: [{ removed_title: 'Sort descending on metric', disposition: 'dropped', target_title: null, reason: 'x' }],
      }
      writeFileSync(join(dir, 'coverage_preservation_audit_phase5b_r1.json'), JSON.stringify(malformedSidecar), 'utf8')
      const sidecar = await loadAuditSidecar(dir, 'phase5b', 1)

      // auditedRemovals-based preservation check still passes — this is the gap.
      const preservation = validateDraftCoveragePreservation(before, after, { auditSidecar: sidecar })
      expect(preservation.ok).toBe(true)

      // validateAuditSidecar independently catches the malformed disposition.
      const { validateAuditSidecar } = await import("../../lib/coveragePreservation/coveragePreservationAudit.mjs")
      const shape = validateAuditSidecar(sidecar)
      expect(shape.ok).toBe(false)
      expect(shape.failures[0]).toMatch(/unknown disposition/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('behavioral (phase5b): a well-formed sidecar at the phase5b-qualified filename passes validateAuditSidecar', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-sidecar-shape-5b-wellformed-'))
    try {
      const wellFormed = {
        round: 1,
        removed: [{ removed_title: 'Sort descending on metric', disposition: 'merged-into', target_title: 'Sort ascending on metric', reason: 'union of steps + matrix rows' }],
      }
      writeFileSync(join(dir, 'coverage_preservation_audit_phase5b_r1.json'), JSON.stringify(wellFormed), 'utf8')
      const sidecar = await loadAuditSidecar(dir, 'phase5b', 1)

      const { validateAuditSidecar } = await import("../../lib/coveragePreservation/coveragePreservationAudit.mjs")
      expect(validateAuditSidecar(sidecar).ok).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
