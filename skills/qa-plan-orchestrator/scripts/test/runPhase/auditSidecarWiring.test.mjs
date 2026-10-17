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

describe('audit sidecar round used at the wiring sites (Task 3.2 fix)', () => {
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
  const auditSidecar = {
    round: 2,
    removed: [
      { removed_title: 'Sort descending on metric', disposition: 'merged-into', target_title: 'Sort ascending on metric', reason: 'union of steps + matrix rows' },
    ],
  }

  it('loads the round-2 sidecar (not round-1) when a round-2 draft is re-validated after a refactor round, so an audited merge passes', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-sidecar-round-'))
    try {
      mkdirSync(join(dir, 'drafts'), { recursive: true })
      writeFileSync(join(dir, 'drafts', 'qa_plan_phase6_r1.md'), before, 'utf8')
      writeFileSync(join(dir, 'drafts', 'qa_plan_phase6_r2.md'), after, 'utf8')
      writeFileSync(join(dir, 'coverage_preservation_audit_phase6_r2.json'), JSON.stringify(auditSidecar), 'utf8')

      // task[phase6_round] still 1; task[phase6_disk_round] already bumped to
      // 2 — exactly the state the finding says trips the old task-state
      // arithmetic. The fixed wiring site never reads either field for this
      // decision: it derives the round from the resolved draft path instead.
      const task = { phase6_round: 1, phase6_disk_round: 2 }

      // Mirrors postValidatePhase6 exactly: resolve the draft path the same
      // way the wiring site does, then derive the round from THAT path.
      const draftPath = await resolveDraftPath(task, dir, 'phase6')
      const round = parseRoundFromDraftPath(draftPath)
      const sidecar = await loadAuditSidecar(dir, 'phase6', round)
      const result = validateDraftCoveragePreservation(before, after, { auditSidecar: sidecar })

      expect(draftPath).toMatch(/qa_plan_phase6_r2\.md$/)
      expect(round).toBe(2)
      expect(sidecar).toEqual(auditSidecar)
      expect(result.ok).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('source pin: sidecar calls derive rounds from draft paths and repair phases pass their repair outputs', () => {
    expect(ALL_PHASE_SOURCE).not.toMatch(/currentPhaseRound/)
    expect(ALL_PHASE_SOURCE).toMatch(/const round = parseRoundFromDraftPath\(afterPath\)[\s\S]*loadAuditSidecar\(runDir, 'phase5a', round, repairOutputs\)/)
    expect(ALL_PHASE_SOURCE).toMatch(/const round = parseRoundFromDraftPath\(draftPath\)[\s\S]*loadAuditSidecar\(runDir, 'phase5b', round, repairOutputs\)/)
    expect(ALL_PHASE_SOURCE).toMatch(/loadAuditSidecar\(runDir, 'phase6', parseRoundFromDraftPath\(\w+\)\)/)
  })
})

describe('phase5aMergesRound resolution is self-loop-safe (Task 3.4b fix-round-1)', () => {
  it('source pin: phase5aMergesRound is derived from findLatestPhaseDraftPath(runDir, \'phase5a\'), never from beforePath', () => {
    expect(ALL_PHASE_SOURCE).toMatch(/const phase5aDraftPath = await findLatestPhaseDraftPath\(runDir, 'phase5a'\)/)
    expect(ALL_PHASE_SOURCE).toMatch(/const phase5aMergesRound = parseRoundFromDraftPath\(phase5aDraftPath\)/)
    expect(ALL_PHASE_SOURCE).not.toMatch(/phase5aMergesRound = parseRoundFromDraftPath\(beforePath\)/)
  })

  it('findLatestPhaseDraftPath is exported (the fix reuses it directly rather than adding a new directory scanner)', async () => {
    const { findLatestPhaseDraftPath } = await import("../../lib/draftPaths/draftPathResolver.mjs")
    expect(typeof findLatestPhaseDraftPath).toBe('function')
  })
})

describe('phase6 spine validation checks are a zero-or-three guarded helper (Task 3.5, Item 3 fix-round-1)', () => {
  it('spine absent (no platform_matrix, e.g. {} from loadCoverageSpine) contributes zero checks', () => {
    expect(buildSpineValidationChecks({}, [], {}, {})).toEqual([])
  })

  it('spine present (platform_matrix defined) contributes exactly the phase6 vocabulary + spine-coverage + api-journey checks', () => {
    const spine = {
      platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: '…' }],
      dimensions: [],
      interactions: [],
    }
    const advisoryContext = { run: {}, phaseId: 'phase6' }
    const checks = buildSpineValidationChecks(spine, [], {}, advisoryContext)
    expect(checks.map((c) => c.label)).toEqual([
      'phase6 vocabulary tuple membership',
      'phase6 spine coverage',
      'api-evidenced client journey',
    ])
    expect(checks.every((c) => c.advisoryContext === advisoryContext)).toBe(true)
  })


})
