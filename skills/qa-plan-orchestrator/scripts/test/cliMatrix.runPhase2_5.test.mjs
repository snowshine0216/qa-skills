import { seedEmptySourcePacket } from './spineEvidence/fixtures/emptySourcePacket.mjs'
// WS0-4a: compatibility oracle for runPhase2_5.mjs's CLI exit-code matrix and
// marker-order trace, driven ONLY through `runPhase.mjs phase2_5 ...` —
// runPhase2_5.mjs has no main guard of its own (confirmed: running it
// directly does nothing and exits 0, since it only defines exports).
//
// Deliberately does NOT re-pin what these already cover exactly (per the
// brief): runPhase2_5.smoke (exit 6 requiredConsumption) and
// runPhase2_5.routingHalt (exit 5, extensively — every routing-halt shape).
// This file adds THREE rows with zero prior SUBPROCESS coverage anywhere in
// this directory (grepped) — runPhase2_5.test.mjs unit-tests these three via
// direct `await runPhase2_5(...)` / `.rejects.toThrow(...)` calls, never
// through the real CLI's exit code:
//   - PHASE_ALREADY_COMPLETE: phase2_5 (exit 0)
//   - PHASE_2_5_MALFORMED_SPINE (exit 1 — corrupt-but-present coverage_spine.json)
//   - PHASE_2_5_INVALID_SPINE (exit 1 — a disposition row missing its reason)
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { markerSequence } from './cliMatrix.markerTrace.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const RUN_PHASE = join(SKILL_ROOT, 'scripts', 'lib', 'runPhase.mjs')
// A test's budget must clear its spawn sum by SETUP_HEADROOM_MS, or it has nothing
// left for its own fixture writes — lib/spawnBudget/rule.mjs enforces that, and
// `TWO_SPAWN_BUDGET_MS` alone left exactly zero.
const SETUP_HEADROOM_MS = 5000
const TWO_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 2 + SETUP_HEADROOM_MS

const dirs = []
const tempDir = (prefix) => {
  const d = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(d)
  return d
}
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

function runPhase25(featureId, runDir, mapDir, extraEnv = {}) {
  return spawnResilient(process.execPath, [RUN_PHASE, 'phase2_5', featureId, runDir], {
    cwd: SKILL_ROOT,
    encoding: 'utf8',
    timeout: NODE_TIMEOUT_MS,
    env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_PARITY_MAP_DIR: mapDir, ...extraEnv },
  })
}

function seedTask(runDir, featureId, task = {}) {
  mkdirSync(join(runDir, 'context'), { recursive: true })
  seedEmptySourcePacket(runDir, featureId)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId, current_phase: 'phase_2_artifact_index', ...task }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({}))
}

const AXIS_DISPOSITIONS = [
  { axis: 'data-type', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'object-type', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'render-mode', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'platform-leg', disposition: 'not-applicable', reason: 'fixture' },
]

describe('runPhase2_5.mjs (via runPhase.mjs phase2_5) — brand-new subprocess pins', () => {

  it('PHASE_ALREADY_COMPLETE: phase2_5 (current_phase already past the gate), exit 0, single marker', () => {
    const runDir = tempDir('p25-alreadycomplete-')
    const mapDir = tempDir('p25-map-')
    seedTask(runDir, 'TEST-P25-ALR', { current_phase: 'phase_3_coverage_mapping' })

    const res = runPhase25('TEST-P25-ALR', runDir, mapDir)
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(0)
    expect(res.stdout.trim()).toBe('PHASE_ALREADY_COMPLETE: phase2_5')
    expect(markerSequence(res.stdout, res.stderr)).toEqual(['PHASE_ALREADY_COMPLETE'])
  }, TWO_SPAWN_BUDGET_MS)

  it('PHASE_2_5_MALFORMED_SPINE: a corrupt-but-present coverage_spine.json exits exactly 1, marker on stderr', () => {
    const runDir = tempDir('p25-malformed-')
    const mapDir = tempDir('p25-map-')
    seedTask(runDir, 'TEST-P25-MALFORM')
    // A decided feature (via a persisted shard) — otherwise the decision gate
    // (exit 5, already extensively pinned by runPhase2_5.routingHalt.test.mjs)
    // fires BEFORE loadExistingSpineOrThrow ever reads coverage_spine.json.
    writeFileSync(join(mapDir, 'TEST-P25-MALFORM.json'), JSON.stringify({
      schema_version: 1,
      feature_key: 'TEST-P25-MALFORM',
      entry: { feature_type: 'enhancement', capability_applicability: 'not-applicable' },
    }, null, 2))
    writeFileSync(join(runDir, 'coverage_spine.json'), '{ not valid json ]')

    const res = runPhase25('TEST-P25-MALFORM', runDir, mapDir)
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(1)
    expect(res.stdout).toBe('')
    expect(res.stderr).toMatch(/^PHASE_2_5_MALFORMED_SPINE: /m)
    expect(markerSequence(res.stdout, res.stderr)).toEqual(['PHASE_2_5_MALFORMED_SPINE'])
  }, TWO_SPAWN_BUDGET_MS)
})

describe('runPhase2_5.mjs (via runPhase.mjs phase2_5) — brand-new subprocess pins', () => {

  it('PHASE_2_5_INVALID_SPINE: an unconfirmed[] row missing its reason exits exactly 1, PHASE_2_5_INVALID_SPINE then NEXT_ACTION on stderr', () => {
    const runDir = tempDir('p25-invalidspine-')
    const mapDir = tempDir('p25-map-')
    seedTask(runDir, 'TEST-P25-INV')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      feature_key: 'TEST-P25-INV',
      dimensions: [],
      platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
      taxonomy_dispositions: AXIS_DISPOSITIONS,
      // Missing `reason` — this is the exact shape runPhase2_5.test.mjs's own
      // unit test ("throws a clear error when a disposition row is missing a
      // justification reason") uses, replayed here through the real CLI.
      unconfirmed: [{ id: 'metric-data-type:HTML' }],
    }))

    const res = runPhase25('TEST-P25-INV', runDir, mapDir, {
      FQPO_ENABLE_CAPABILITY_FETCH: '0',
      FQPO_FEATURE_TYPE: 'feature_type=parity-port legacy_reference=Workstation capability_applicability=not-applicable',
    })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(1)
    expect(res.stdout).toBe('')
    expect(res.stderr).toMatch(/^PHASE_2_5_INVALID_SPINE: disposition "unconfirmed" row metric-data-type:HTML is missing a justification reason$/m)
    expect(markerSequence(res.stdout, res.stderr)).toEqual(['PHASE_2_5_INVALID_SPINE', 'NEXT_ACTION'])
  }, TWO_SPAWN_BUDGET_MS)
})
