import { seedEmptySourcePacket, resumeEmptySpineReview } from './spineEvidence/fixtures/emptySourcePacket.mjs'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const RUN_PHASE = join(SKILL_ROOT, 'scripts', 'lib', 'runPhase.mjs')

function makeRunDir(base, task) {
  const runDir = join(base, task.feature_id)
  mkdirSync(runDir, { recursive: true })
  mkdirSync(join(runDir, 'context'), { recursive: true })
  seedEmptySourcePacket(runDir, task.feature_id)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ current_phase: 'phase_2_artifact_index', ...task }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: task.feature_id }))
  return runDir
}

describe('phase2_5 (subprocess smoke)', () => {
  let base
  beforeEach(() => { base = mkdtempSync(join(tmpdir(), 'p25-')) })
  afterEach(() => { rmSync(base, { recursive: true, force: true }) })

  it('fresh: no coverage_spine.json -> dispatches qa-spine-resolver via SPAWN_MANIFEST', () => {
    const runDir = makeRunDir(base, { feature_id: 'BCIN-P25-1' })
    const res = spawnSync(process.execPath, [RUN_PHASE, 'phase2_5', 'BCIN-P25-1', runDir], {
      timeout: NODE_TIMEOUT_MS,
      cwd: SKILL_ROOT,
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_FEATURE_TYPE: 'feature_type=parity-port legacy_reference=Workstation capability_applicability=not-applicable' },
    })
    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/^SPAWN_MANIFEST:/m)
    const manifestPath = res.stdout.match(/^SPAWN_MANIFEST:\s*(.+)$/m)[1].trim()
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests[0].dispatch.agentName).toBe('qa-spine-resolver')
  })

  it('resume: a pre-written coverage_spine.json fixture -> completes and merges overrides', () => {
    const runDir = makeRunDir(base, { feature_id: 'BCIN-P25-2' })
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      feature_key: 'BCIN-P25-2',
      dimensions: [],
      platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
      taxonomy_dispositions: [
        { axis: 'data-type', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'object-type', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'render-mode', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'platform-leg', disposition: 'not-applicable', reason: 'fixture' },
      ],
      unconfirmed: [{ id: 'parity-gap', reason: 'no capability evidence for this fixture' }],
      operator_overrides: { added: [], excluded: [] },
    }))
    const res = resumeEmptySpineReview(() => spawnSync(process.execPath, [RUN_PHASE, 'phase2_5', 'BCIN-P25-2', runDir], {
      timeout: NODE_TIMEOUT_MS,
      cwd: SKILL_ROOT,
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_FEATURE_TYPE: 'feature_type=parity-port legacy_reference=Workstation capability_applicability=not-applicable' },
    }), 'BCIN-P25-2')
    expect(res.status).toBe(0)
    // Anchored: measured stdout is exactly "PHASE_2_5_COMPLETE\n" on this path
    // (verified via a direct subprocess run) — an unanchored /PHASE_2_5_COMPLETE/
    // would still pass if the marker were buried mid-line or duplicated.
    expect(res.stdout.trim()).toBe('PHASE_2_5_COMPLETE')
    expect(res.stderr).toBe('')
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.feature_type).toBe('parity-port')
    const spine = JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))
    expect(spine.operator_overrides).toEqual({ added: [], excluded: [] })
    expect(spine.spine_contract_version).toBe(2)
    expect(spine.source_accounting.map((e) => e.source).sort()).toEqual(['capability_matrix', 'sibling_plans', 'taxonomy_backstop'])
  })

  // ADR 0025 §3 through the real CLI. This replaces the old criterion-10
  // subprocess assertion, which expected the parity gap to WARN and still
  // complete: an `unconfirmed[]` admission used to downgrade the parity gate to a
  // warning, so a required feature could finalize having consumed nothing. There
  // is now one gate and no downgrade — the admission below is deliberately
  // present to prove it no longer buys a pass.
  //
  // Task 6 (2026-07-17 capability-evidence-acquisition plan): this fixture's
  // task.json has no return_to_phase, so it is fresh authoring — this leg
  // already hard-failed before Task 6 (only the finalized-re-entry/refine legs
  // were unguarded); Task 6 adds the exit-code-6 assertion below and retires
  // the old SPINE_PARITY_EVIDENCE_MISSING assertion (decision (b) — that
  // diagnostic fired on the exact same condition as the real gate and is now
  // retired, not promoted; see spineCompletenessContract.mjs).
  it('a required decision that consumed no capability evidence cannot finalize (no unconfirmed[] downgrade)', () => {
    const runDir = makeRunDir(base, { feature_id: 'BCIN-P25-3' })
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      feature_key: 'BCIN-P25-3',
      dimensions: [],
      platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
      taxonomy_dispositions: [
        { axis: 'data-type', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'object-type', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'render-mode', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'fixture' },
        { axis: 'platform-leg', disposition: 'not-applicable', reason: 'fixture' },
      ],
      unconfirmed: [{ id: 'parity-gap', reason: 'no capability evidence for this fixture' }],
      operator_overrides: { added: [], excluded: [] },
    }))
    const res = spawnSync(process.execPath, [RUN_PHASE, 'phase2_5', 'BCIN-P25-3', runDir], {
      timeout: NODE_TIMEOUT_MS,
      cwd: SKILL_ROOT,
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_FEATURE_TYPE: 'parity of Workstation' },
    })
    expect(res.status).not.toBe(0)
    // Task 6: this gate's own exit code, through the real CLI's error.code
    // passthrough (runPhase.mjs's catch: process.exit(error.code ?? 1)).
    expect(res.status).toBe(6)
    expect(res.stdout + res.stderr).toMatch(/CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED/)
  })
})
