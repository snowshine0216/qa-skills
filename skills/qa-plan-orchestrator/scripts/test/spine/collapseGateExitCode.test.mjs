// Checks 6.1, 6.2, 6.4, 6.5 — the collapse gate's real exit-code contract, run
// through the actual CLI (`node runPhase.mjs phase2_5 ...`), not a mocked call.
// Mirrors cliMatrix.runPhase2_5.test.mjs's fixture idiom (a pre-seeded, decided
// feature with coverage_spine.json already on disk, so resolveOrDispatchSpine's
// reuse/grandfather path is exercised rather than a fresh spawn) and
// spawn/agentIdentityExitCode.test.mjs's "real subprocess reads back a real
// status" idiom for pinning an Error subclass's `.code` all the way through
// runPhaseCli's translation.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { markerSequence } from '../cliMatrix.markerTrace.mjs'
import { seedStrictSourceEvidence } from './collapseGateStrictFixture.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const RUN_PHASE = join(SKILL_ROOT, 'scripts', 'lib', 'runPhase.mjs')
const SETUP_HEADROOM_MS = 5000
const TWO_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 2 + SETUP_HEADROOM_MS

const dirs = []
const tempDir = (prefix) => {
  const d = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(d)
  return d
}
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

// The real 2026-07-28 BCIN-8194 dispute (also fixtured in collapseHaltDocument.test.mjs):
// one localization class the resolver proposed collapsing across Library and
// Workstation, marked "verified" even though each client reads a different message id.
const PARITY_SPINE = {
  feature_key: 'TEST-P25-COLLAPSE',
  dimensions: [{
    id: 'subscription-localization-strings',
    values: [
      { value: "Library type-dropdown 'Snapshot' (msg 5543)", role: 'representative', class_id: 'localization-string' },
      {
        value: "Workstation type-column 'Snapshot' (msg 1193)", role: 'collapsed',
        collapsed_into: "Library type-dropdown 'Snapshot' (msg 5543)", covered_by_class: 'localization-string',
        equivalence_status: 'verified', collapse_supports: 'shared-path',
        evidence_ids: ['PR-16260'], reason: 'same Snapshot label as the Library dropdown',
      },
    ],
  }],
  platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
  taxonomy_dispositions: [
    { axis: 'data-type', disposition: 'not-applicable', reason: 'fixture' },
    { axis: 'object-type', disposition: 'not-applicable', reason: 'fixture' },
    { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'fixture' },
    { axis: 'render-mode', disposition: 'not-applicable', reason: 'fixture' },
    { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'fixture' },
    { axis: 'platform-leg', disposition: 'not-applicable', reason: 'fixture' },
  ],
  unconfirmed: [],
}

function seedTask(runDir, featureId) {
  const context = join(runDir, 'context')
  mkdirSync(context, { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId, current_phase: 'phase_2_artifact_index' }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({}))
  writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({ ...PARITY_SPINE, feature_key: featureId }))
  seedStrictSourceEvidence(runDir, featureId)
}

function runPhase25(featureId, runDir, parityMapDir, collapseMapDir, extraEnv = {}) {
  // KNOWLEDGE_DIR is ALWAYS pinned to a fresh temp dir here, never left to the
  // process default — a confirmed collapse writes a wiki article (Stage 6 step
  // 5), and without this override that write would land in the repo's real,
  // shared skills/strategy-knowledge/knowledge/ (or repo-root knowledge/) tree.
  return spawnResilient(process.execPath, [RUN_PHASE, 'phase2_5', featureId, runDir], {
    cwd: SKILL_ROOT,
    encoding: 'utf8',
    timeout: NODE_TIMEOUT_MS,
    env: {
      ...process.env,
      SPAWN_BRIDGE: 'orchestrator',
      FQPO_PARITY_MAP_DIR: parityMapDir,
      FQPO_COLLAPSE_MAP_DIR: collapseMapDir,
      KNOWLEDGE_DIR: tempDir('p25-knowledge-'),
      FQPO_ENABLE_CAPABILITY_FETCH: '0',
      FQPO_FEATURE_TYPE: 'feature_type=parity-port legacy_reference=Workstation capability_applicability=not-applicable',
      ...extraEnv,
    },
  })
}

describe('6.1/6.2 — an unconfirmed collapse halts phase 2.5 with exit 8 and a readable document', () => {
  it('exits exactly 8 and prints HALT_COLLAPSE_UNCONFIRMED', () => {
    const runDir = tempDir('p25-collapse-')
    const mapDir = tempDir('p25-map-')
    const collapseMapDir = tempDir('p25-collapse-map-')
    seedTask(runDir, 'TEST-P25-COLLAPSE-1')

    const res = runPhase25('TEST-P25-COLLAPSE-1', runDir, mapDir, collapseMapDir)

    // 8, not merely non-zero — the generic uncaught-Error bucket is 1.
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(8)
    expect(res.stderr).toContain('HALT_COLLAPSE_UNCONFIRMED')
    expect(markerSequence(res.stdout, res.stderr)).toContain('HALT_COLLAPSE_UNCONFIRMED')
  }, TWO_SPAWN_BUDGET_MS)

  it('writes halt_phase2_5_collapse.md naming both sides, the evidence, and the exact answer command', () => {
    const runDir = tempDir('p25-collapse-')
    const mapDir = tempDir('p25-map-')
    const collapseMapDir = tempDir('p25-collapse-map-')
    seedTask(runDir, 'TEST-P25-COLLAPSE-2')

    runPhase25('TEST-P25-COLLAPSE-2', runDir, mapDir, collapseMapDir)

    const haltPath = join(runDir, 'halt_phase2_5_collapse.md')
    expect(existsSync(haltPath)).toBe(true)
    const text = readFileSync(haltPath, 'utf8')
    expect(text).toContain("Library type-dropdown 'Snapshot' (msg 5543)")
    expect(text).toContain("Workstation type-column 'Snapshot' (msg 1193)")
    expect(text).toContain('PR-16260')
    expect(text).toMatch(/cross-surface/i)
    expect(text).toContain("--confirm-collapse 'subscription-localization-strings:localization-string=accept'")
    // Check 6.7: NEXT_ACTION must name the directory the answer will ACTUALLY
    // be written to. renderCollapseHalt defaults mapDirNote to the literal
    // `references/collapse-map`, so under FQPO_COLLAPSE_MAP_DIR an unwired gate
    // documents a path that is not where the shard lands.
    expect(text).toContain(collapseMapDir)
  }, TWO_SPAWN_BUDGET_MS)
})

describe('6.4 — --confirm-collapse persists the answer and a second run does not halt on it', () => {
  it('accepts the declared confirmation and does not exit 8 again', () => {
    const runDir = tempDir('p25-collapse-')
    const mapDir = tempDir('p25-map-')
    const collapseMapDir = tempDir('p25-collapse-map-')
    seedTask(runDir, 'TEST-P25-COLLAPSE-3')

    const halted = runPhase25('TEST-P25-COLLAPSE-3', runDir, mapDir, collapseMapDir)
    expect(halted.status).toBe(8)

    const confirmed = runPhase25('TEST-P25-COLLAPSE-3', runDir, mapDir, collapseMapDir, {
      FQPO_CONFIRM_COLLAPSE: 'subscription-localization-strings:localization-string=accept',
      FQPO_COLLAPSE_DECIDED_BY: 'bill',
    })

    expect(confirmed.status, `stdout:\n${confirmed.stdout}\nstderr:\n${confirmed.stderr}`).not.toBe(8)
    expect(confirmed.stderr).not.toContain('HALT_COLLAPSE_UNCONFIRMED')

    const shard = JSON.parse(readFileSync(join(collapseMapDir, 'TEST-P25-COLLAPSE-3.json'), 'utf8'))
    expect(shard.decisions['subscription-localization-strings:localization-string']).toMatchObject({
      verdict: 'accept', decided_by: 'bill',
    })
  }, TWO_SPAWN_BUDGET_MS * 2)
})

describe('6.5 — deleting the map file re-arms the halt', () => {
  it('is not cached in run state: removing the shard makes the same run halt again', () => {
    const runDir = tempDir('p25-collapse-')
    const mapDir = tempDir('p25-map-')
    const collapseMapDir = tempDir('p25-collapse-map-')
    seedTask(runDir, 'TEST-P25-COLLAPSE-4')

    runPhase25('TEST-P25-COLLAPSE-4', runDir, mapDir, collapseMapDir, {
      FQPO_CONFIRM_COLLAPSE: 'subscription-localization-strings:localization-string=accept',
      FQPO_COLLAPSE_DECIDED_BY: 'bill',
    })
    rmSync(join(collapseMapDir, 'TEST-P25-COLLAPSE-4.json'))

    const res = runPhase25('TEST-P25-COLLAPSE-4', runDir, mapDir, collapseMapDir)
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(8)
  }, TWO_SPAWN_BUDGET_MS * 2)
})
