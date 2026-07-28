// Characterization tests for the draft-path resolution leaf extracted out of
// runPhase.mjs (batch-6, seam 6.0). These pin the SAME behavior the functions
// had while they lived in runPhase.mjs — see
// scripts/test/runPhase.draftingModeAndBaseline.test.mjs,
// scripts/test/runPhase.auditSidecar.test.mjs, and
// scripts/test/runPhase5bReconciliation.mergesSection.test.mjs for the
// pre-existing characterization tests that still import these names from
// runPhase.mjs's back-compat re-export — this file additionally pins the
// leaf's own physical-home contract (imports directly from
// draftPaths/draftPathResolver.mjs, never through the runPhase.mjs facade).
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  resolvePreviousDraftPath,
  findLatestPhaseDraftPath,
  normalizeDraftPath,
} from '../../lib/draftPaths/draftPathResolver.mjs'

let toCleanup = []
afterEach(() => {
  while (toCleanup.length) rmSync(toCleanup.pop(), { recursive: true, force: true })
})

function makeRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'draft-path-resolver-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  toCleanup.push(dir)
  return dir
}

describe('findLatestPhaseDraftPath', () => {
  it('returns "" when no draft for the phase exists', async () => {
    const runDir = makeRunDir()
    expect(await findLatestPhaseDraftPath(runDir, 'phase4a')).toBe('')
  })

  it('returns the highest round when multiple rounds exist', async () => {
    const runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), 'r1')
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r2.md'), 'r2')
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r10.md'), 'r10')
    expect(await findLatestPhaseDraftPath(runDir, 'phase4a')).toBe(join(runDir, 'drafts', 'qa_plan_phase4a_r10.md'))
  })

  it('does not cross-match a different phaseId sharing a prefix', async () => {
    const runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), 'r1')
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4aX_r9.md'), 'decoy')
    expect(await findLatestPhaseDraftPath(runDir, 'phase4a')).toBe(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'))
  })

  it('tolerates a missing drafts/ directory (returns "" rather than throwing)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'draft-path-resolver-nodrafts-'))
    toCleanup.push(runDir)
    expect(await findLatestPhaseDraftPath(runDir, 'phase4a')).toBe('')
  })
})

describe('normalizeDraftPath', () => {
  it('returns "" for a blank/absent draftPath', () => {
    expect(normalizeDraftPath('/run/dir', '')).toBe('')
    expect(normalizeDraftPath('/run/dir', null)).toBe('')
    expect(normalizeDraftPath('/run/dir', undefined)).toBe('')
  })

  it('joins a relative draftPath onto runDir', () => {
    expect(normalizeDraftPath('/run/dir', 'drafts/qa_plan_phase4a_r1.md')).toBe(join('/run/dir', 'drafts/qa_plan_phase4a_r1.md'))
  })

  it('leaves an already-runDir-prefixed absolute path unchanged', () => {
    const abs = join('/run/dir', 'drafts', 'qa_plan_phase4a_r1.md')
    expect(normalizeDraftPath('/run/dir', abs)).toBe(abs)
  })
})

describe('resolvePreviousDraftPath', () => {
  it('maps phase5a -> phase4b when the XF audit did NOT run (no phase4_5 draft on disk)', async () => {
    const runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), '# phase4b')
    const before = await resolvePreviousDraftPath({}, runDir, 'phase5a')
    expect(before).toBe(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'))
  })

  // BCIN-8194 backtest fix 2. Phase 4.5 (the XF audit) sits between phase4b and
  // phase5a and INJECTS scenarios, so a phase5a baseline of phase4b means the
  // draft already differs before phase 5a has done anything — the no-diff gate
  // passes vacuously. In the backtest, phase 5a closed PHASE_5A_COMPLETE on a
  // draft byte-identical to its input with a `return phase5a` disposition
  // standing, carrying five blocking findings (including a P0 value misbinding)
  // into phase 5b. Same resolution rule phase4b already uses for phase4c: the
  // ACTUAL artifact on disk decides, never a task field.
  it('maps phase5a -> phase4_5 when the XF audit ran (its draft is on disk)', async () => {
    const runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), '# phase4b')
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), '# phase4b + injected XF scenarios')
    const before = await resolvePreviousDraftPath({}, runDir, 'phase5a')
    expect(before).toBe(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'))
  })

  it('takes the highest phase4_5 round as the phase5a baseline', async () => {
    const runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), '# phase4b')
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), '# r1')
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r2.md'), '# r2')
    const before = await resolvePreviousDraftPath({}, runDir, 'phase5a')
    expect(before).toBe(join(runDir, 'drafts', 'qa_plan_phase4_5_r2.md'))
  })

  it('ignores a stale latest_draft_phase=phase4_5 field when no phase4_5 draft is on disk', async () => {
    const runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), '# phase4b')
    const task = { latest_draft_phase: 'phase4_5', latest_draft_path: 'drafts/qa_plan_phase4_5_r1.md' }
    const before = await resolvePreviousDraftPath(task, runDir, 'phase5a')
    expect(before).toBe(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'))
  })

  it('still honours the phase5a self-loop: return_to_phase wins over the phase4_5 baseline', async () => {
    const runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), '# xf')
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'), '# 5a round 1')
    const task = { return_to_phase: 'phase5a', latest_draft_path: 'drafts/qa_plan_phase5a_r1.md' }
    const before = await resolvePreviousDraftPath(task, runDir, 'phase5a')
    expect(before).toBe(join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'))
  })

  it('phase4b baseline resolves via the ACTUAL phase4c artifact on disk, never task.compress_groups field presence', async () => {
    const runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), '# candidate')
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4c_r1.md'), '# compressed')
    const before = await resolvePreviousDraftPath({}, runDir, 'phase4b')
    expect(before).toBe(join(runDir, 'drafts', 'qa_plan_phase4c_r1.md'))
  })

  it('falls back to phase4a for phase4b when no phase4c draft exists on disk, even with a stale compress_groups field', async () => {
    const runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), '# candidate')
    const task = { compress_groups: [{ gid: 'g0', members: ['a', 'b'] }] }
    const before = await resolvePreviousDraftPath(task, runDir, 'phase4b')
    expect(before).toBe(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'))
  })

  it('self-loop: task.return_to_phase === phaseId returns the task-recorded draft path when it exists', async () => {
    const runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), '# self-loop target')
    const task = { return_to_phase: 'phase5b', latest_draft_path: 'drafts/qa_plan_phase5b_r1.md' }
    const before = await resolvePreviousDraftPath(task, runDir, 'phase5b')
    expect(before).toBe(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'))
  })

  it('falls back to the constructed round-1 path when nothing is on disk and no task draft applies', async () => {
    const runDir = makeRunDir()
    const before = await resolvePreviousDraftPath({}, runDir, 'phase6')
    expect(before).toBe(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'))
  })

  it('throws for a phaseId with no configured previous-phase mapping', async () => {
    const runDir = makeRunDir()
    await expect(resolvePreviousDraftPath({}, runDir, 'phase1')).rejects.toThrow(/No previous draft mapping configured for phase1/)
  })
})
