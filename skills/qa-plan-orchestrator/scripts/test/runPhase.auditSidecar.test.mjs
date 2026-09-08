// loadAuditSidecar wires the Task 3.1 coverage-preservation audit sidecar
// (coverage_preservation_audit_<phaseId>_r<N>.json) into the phase5a/5b/6
// preservation validators (Task 3.2 Step 4). Absent-file and malformed-JSON
// must both degrade to {} rather than throw — a broken/missing sidecar must
// never crash post-validation; the preservation validators themselves are
// what surface a real unaudited removal as a failure.
//
// Task 3.3 mandated obligation #1: the sidecar filename is phase-qualified
// (coverage_preservation_audit_<phaseId>_r<N>.json), not the spec-pinned
// bare coverage_preservation_audit_r<N>.json. Round counters are per-phase
// (task[phaseId + '_round'], see workflowState.mjs getNextPhaseRound) so
// phase5a round 1 and phase6 round 1 can both exist in the same run dir —
// the bare filename would let a later phase's write silently clobber an
// earlier phase's sidecar. See task-3.3-report.md for the full writeup.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadAuditSidecar } from '../lib/postValidate/auditSidecarShapeCheck.mjs'
import { resolveDraftPath } from '../lib/draftPaths/draftPathResolver.mjs'
import { buildSpineValidationChecks } from '../lib/spine/coverageLedgerMapping.mjs'
import { validateDraftCoveragePreservation, parseRoundFromDraftPath } from '../lib/reviewContracts/qaPlanValidators.mjs'

const LIB_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'lib')

const RUN_PHASE_SOURCE = readFileSync(join(LIB_DIR, 'runPhase.mjs'), 'utf8')

// buildSpineValidationChecks's definition moved to spine/coverageLedgerMapping.mjs
// (batch-8, postValidate domain seam) — runPhase.mjs re-exports it (facade) and
// keeps calling it from postValidatePhase6's still-resident call site.
const SPINE_MAPPING_SOURCE = readFileSync(join(LIB_DIR, 'spine', 'coverageLedgerMapping.mjs'), 'utf8')

// buildAuditSidecarShapeCheck's definition moved to postValidate/auditSidecarShapeCheck.mjs
// (batch-8, postValidate domain seam).
const AUDIT_SIDECAR_SHAPE_CHECK_SOURCE = readFileSync(join(LIB_DIR, 'postValidate', 'auditSidecarShapeCheck.mjs'), 'utf8')

// Several source-pins below assert on content that lives inside
// postValidatePhase5a/5b/6's CALL SITES — as of this commit those three
// functions are still resident in runPhase.mjs, but batch-8 extracts them
// into postValidate/postValidatePhase{5a,5b,6}.mjs one at a time in
// subsequent commits. Concatenating runPhase.mjs with (the current or
// eventual) physical homes of all three keeps every pin below valid
// regardless of which phase has already moved, without needing to touch this
// file again at each subsequent extraction — read tolerantly (a file that
// doesn't exist yet contributes nothing).
function readIfExists(path) {
  return existsSync(path) ? readFileSync(path, 'utf8') : ''
}
const ALL_PHASE_SOURCE = [
  RUN_PHASE_SOURCE,
  readIfExists(join(LIB_DIR, 'postValidate', 'postValidatePhase5a.mjs')),
  readIfExists(join(LIB_DIR, 'postValidate', 'postValidatePhase5b.mjs')),
  readIfExists(join(LIB_DIR, 'postValidate', 'postValidatePhase6.mjs')),
].join('\n')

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

// Task 3.2 fix (Critical review finding): the sidecar round used by the
// phase5a/5b/6 wiring sites must match the round of the draft actually on
// disk being re-validated, not task-state round-counter arithmetic (the old
// currentPhaseRound(task, phaseId), now deleted, computed nextRound-1 from
// getNextPhaseRound and was off-by-one whenever disk_round had already been
// refreshed ahead of the round counter — exactly the re-validation case this
// sidecar exists for). The wiring sites now derive the round from the
// already-resolved draft path (resolveDraftPath + parseRoundFromDraftPath),
// mirroring the neighboring validateRoundProgression calls in the same
// functions. Reproduces the exact repro from the finding: task[phase6_round]
// =1 while task[phase6_disk_round]=2, with a round-2 draft and round-2
// sidecar already on disk — the audited merge in round 2 must pass, not
// hard-fail as a silent regression.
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

// Task 3.4b fix-round-1 (Critical review finding): the phase5aMergesRound
// computed inside postValidatePhase5b (for the "merges this round" surfacing,
// Task 3.4b) must be derived from the phase5a draft actually on disk
// (findLatestPhaseDraftPath), NOT from `beforePath` (resolvePreviousDraftPath's
// output). beforePath special-cases task.return_to_phase === 'phase5b' (the
// state set after every "return phase5b" checkpoint verdict, i.e. every
// phase5b self-loop round 2+) to return task.latest_draft_path — the PREVIOUS
// phase5b draft, not a phase5a draft — so parsing a round out of it silently
// extracted a phase5b round number (or 0 for a *_reconciled.md sibling)
// instead of the phase5a round that actually fed this phase5b sequence.
describe('phase5aMergesRound resolution is self-loop-safe (Task 3.4b fix-round-1)', () => {
  it('source pin: phase5aMergesRound is derived from findLatestPhaseDraftPath(runDir, \'phase5a\'), never from beforePath', () => {
    expect(ALL_PHASE_SOURCE).toMatch(/const phase5aDraftPath = await findLatestPhaseDraftPath\(runDir, 'phase5a'\)/)
    expect(ALL_PHASE_SOURCE).toMatch(/const phase5aMergesRound = parseRoundFromDraftPath\(phase5aDraftPath\)/)
    expect(ALL_PHASE_SOURCE).not.toMatch(/phase5aMergesRound = parseRoundFromDraftPath\(beforePath\)/)
  })

  it('findLatestPhaseDraftPath is exported (the fix reuses it directly rather than adding a new directory scanner)', async () => {
    const { findLatestPhaseDraftPath } = await import('../lib/draftPaths/draftPathResolver.mjs')
    expect(typeof findLatestPhaseDraftPath).toBe('function')
  })
})

// Task 3.3 mandated obligation #2 (from Task 3.2's review): validateAuditSidecar
// (Task 3.1) was wired NOWHERE at runtime — the preservation validators only
// call auditedRemovals(), which requires nothing more than a truthy
// removed_title, so a sidecar entry with an unknown disposition or a missing
// reason still silently suppressed the "silent coverage regression" failure.
// Phase 5a and phase 6 post-validation must now also run validateAuditSidecar
// against the round's sidecar and block on ok:false, using the same
// runValidations/attempts-cap machinery every other agent-output validation
// uses (not a bespoke throw).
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
      const { validateAuditSidecar } = await import('../lib/coveragePreservation/coveragePreservationAudit.mjs')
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
      const { validateAuditSidecar } = await import('../lib/coveragePreservation/coveragePreservationAudit.mjs')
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

      const { validateAuditSidecar } = await import('../lib/coveragePreservation/coveragePreservationAudit.mjs')
      expect(validateAuditSidecar(sidecar).ok).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

// Item 3 (fix-round-1): no test exercised the guarded conditional spread in
// postValidatePhase6 that appends the phase6 vocabulary/spine-coverage/
// api-journey checks to runValidations only when `spine.platform_matrix`
// exists (Task 3.5). The inline `...(spine.platform_matrix ? [...] : [])`
// ternary is extracted into a named, exported, pure helper —
// buildSpineValidationChecks — mirroring the existing
// buildAuditSidecarShapeCheck zero-or-N pattern in the same file, so the
// "spine absent -> contributes nothing" claim is provable directly
// (composition style) without a heavy phase6 fixture (no run dir, no draft
// files, no state — same "no heavy fixture" bar this file already holds
// loadAuditSidecar/buildAuditSidecarShapeCheck to).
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

  it('source pin: postValidatePhase6 is wired through buildSpineValidationChecks, not an inline ternary spread', () => {
    // Definition physically lives in spine/coverageLedgerMapping.mjs (batch-8);
    // the call site lives inside postValidatePhase6 (wherever it currently
    // resides — see ALL_PHASE_SOURCE above).
    expect(SPINE_MAPPING_SOURCE).toMatch(/export function buildSpineValidationChecks\(/)
    expect(ALL_PHASE_SOURCE).toMatch(/\.\.\.buildSpineValidationChecks\(spine, parsedScenarios, spineMappingTable, advisoryCtx6\)/)
  })
})
