import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PHASE_ORDER, isPhasePast, phaseOrderFor } from '../../lib/workflowState/phaseOrder.mjs'
import { resolvePhaseSpawnOutputFiles } from '../../lib/promptDrafting/phasePaths.mjs'
import { isCachedOutputResume } from '../../lib/spawn/runSpawnPhase.mjs'

describe('phase4c wiring', () => {
  it('PHASE_ORDER places phase_4c_compress between 4a and 4b', () => {
    const i4a = PHASE_ORDER.indexOf('phase_4a_subcategory_draft')
    const i4c = PHASE_ORDER.indexOf('phase_4c_compress')
    const i4b = PHASE_ORDER.indexOf('phase_4b_top_category_draft')
    expect(i4a).toBeGreaterThanOrEqual(0)
    expect(i4c).toBe(i4a + 1)
    expect(i4b).toBe(i4c + 1)
  })
  it('4c stays between 4a and 4b on the comprehensive arm only', () => {
    const comprehensive = phaseOrderFor('comprehensive')
    const simplified = phaseOrderFor('simplified')
    expect(comprehensive).toEqual([...PHASE_ORDER])
    expect(comprehensive.indexOf('phase_4c_compress'))
      .toBe(comprehensive.indexOf('phase_4a_subcategory_draft') + 1)
    expect(simplified).not.toContain('phase_4c_compress')
    expect(simplified).not.toContain('phase_4a_subcategory_draft')
    expect(simplified).not.toContain('phase_4b_top_category_draft')
  })
  it('4c is not "already complete" right after 4a, but IS after 4b', () => {
    expect(isPhasePast('phase_4a_subcategory_draft', 'phase_4c_compress')).toBe(false)
    expect(isPhasePast('phase_4b_top_category_draft', 'phase_4c_compress')).toBe(true)
  })
  it('resolvePhaseSpawnOutputFiles enumerates per-group compress files', () => {
    const files = resolvePhaseSpawnOutputFiles('phase4c', 'FEAT1', '/r', { compress_groups: [{ gid: 'g0' }, { gid: 'g1' }] })
    expect(files).toEqual(['/r/compress_group_g0_r1.json', '/r/compress_group_g1_r1.json'])
  })

  // Item 003 fix round 1, finding 6 (hunter): the zero-groups 4c path (spawnPhase4cAgents
  // writes drafts/qa_plan_phase4c_r<round>.md verbatim and returns — no per-group agent is ever
  // dispatched) fell through to the GENERIC branch, which resolves phase4c's output file as
  // `phase4c_output.md` — a file spawnPhase4cAgents never writes in EITHER path. That made
  // isCachedOutputResume permanently report "not cached" (so every resume of an
  // already-complete zero-groups round counted as a fresh guardrail attempt) and
  // archiveFailedRoundOutputs silently archive nothing on a real post-validation failure.
  it('resolves the zero-groups draft artifact for phase4c, not the never-written phase4c_output.md', () => {
    const files = resolvePhaseSpawnOutputFiles('phase4c', 'FEAT1', '/r', { compress_groups: [] })
    expect(files).toEqual(['/r/drafts/qa_plan_phase4c_r1.md'])
  })

  it('the zero-groups resolution is round-aware, matching the actual drafts/ filename', () => {
    const files = resolvePhaseSpawnOutputFiles('phase4c', 'FEAT1', '/r', { compress_groups: [], phase4c_round: 2 })
    expect(files).toEqual(['/r/drafts/qa_plan_phase4c_r3.md'])
  })

  it('legacy path (no compress_groups field at all) is unaffected — falls through to the generic single-output resolver', () => {
    const files = resolvePhaseSpawnOutputFiles('phase4c', 'FEAT1', '/r', {})
    expect(files).toEqual(['/r/phase4c_output.md'])
  })

  describe('isCachedOutputResume is now truthful for a completed zero-groups round', () => {
    let runDir
    const prevBridge = process.env.SPAWN_BRIDGE
    afterEach(() => {
      if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
      process.env.SPAWN_BRIDGE = prevBridge
    })

    it('recognizes the zero-groups draft on disk as cached output (Test: "zero-groups resume recognized as cached")', async () => {
      process.env.SPAWN_BRIDGE = 'orchestrator'
      runDir = mkdtempSync(join(tmpdir(), 'phase4c-cached-resume-'))
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4c_r1.md'), '# compressed\n- <P1> scenario\n')
      const task = { compress_groups: [] }
      expect(await isCachedOutputResume('phase4c', 'FEAT1', runDir, task)).toBe(true)
    })

    it('reports NOT cached when the zero-groups draft does not exist yet (Test: "archive no-op not claimed as archived")', async () => {
      process.env.SPAWN_BRIDGE = 'orchestrator'
      runDir = mkdtempSync(join(tmpdir(), 'phase4c-cached-resume-'))
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      const task = { compress_groups: [] }
      // No draft written yet — a real post-validation failure has nothing to archive; this
      // must resolve to the REAL missing artifact, not a bogus phase4c_output.md that would
      // also report false, but for the wrong reason (and never get created by --resume).
      expect(await isCachedOutputResume('phase4c', 'FEAT1', runDir, task)).toBe(false)
    })
  })
})
