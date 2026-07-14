import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const RUN_PHASE = join(SKILL_ROOT, 'scripts', 'lib', 'runPhase.mjs')

function makeRunDir(base, task) {
  const runDir = join(base, task.feature_id)
  mkdirSync(runDir, { recursive: true })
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
      cwd: SKILL_ROOT,
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_FEATURE_TYPE: 'parity of Workstation' },
    })
    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/^SPAWN_MANIFEST:/m)
    const manifestPath = res.stdout.match(/^SPAWN_MANIFEST:\s*(.+)$/m)[1].trim()
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests[0].openclaw.agentName).toBe('qa-spine-resolver')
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
    const res = spawnSync(process.execPath, [RUN_PHASE, 'phase2_5', 'BCIN-P25-2', runDir], {
      cwd: SKILL_ROOT,
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_FEATURE_TYPE: 'parity of Workstation' },
    })
    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/PHASE_2_5_COMPLETE/)
    // Criterion 10 (subprocess): the parity-evidence gate prints loudly on stderr.
    expect(res.stderr).toMatch(/SPINE_PARITY_EVIDENCE_MISSING/)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.feature_type).toBe('parity-port')
    const spine = JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))
    expect(spine.operator_overrides).toEqual({ added: [], excluded: [] })
    expect(spine.spine_contract_version).toBe(2)
    expect(spine.source_accounting.map((e) => e.source).sort()).toEqual(['capability_matrix', 'sibling_plans', 'taxonomy_backstop'])
  })
})
