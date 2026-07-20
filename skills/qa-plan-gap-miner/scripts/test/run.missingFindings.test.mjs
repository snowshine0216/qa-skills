// skills/qa-plan-gap-miner/scripts/test/run.missingFindings.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient, describeSpawn, MAX_ATTEMPTS } from '../../../../test-support/spawnResilient.mjs'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT_REAL = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const RUN_SH = 'skills/qa-plan-gap-miner/scripts/run.sh'

// #374: each spawn here does ~0.4-3s of real work (nvm source + node), so the
// former 30s-per-spawn budget was 10-75x over-provisioned — and AC-D-2 issued
// THREE of them inside a single 30s vitest test, a 90s worst case that could
// never fit.
//
// These spawns still get signal-killed on a saturated host (`status: null`),
// which is what #374 originally reported. spawnResilient retries ONLY that case
// — never a real non-zero exit — and names the cause on failure, so a genuine
// signal kill can no longer masquerade as an unexplained flake.
//
// Budget arithmetic, since retries multiply the worst case:
//   worst case = spawns x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS
//   AC-D-1: 1 x 2 x 10s = 20s  -> default 30s budget
//   AC-D-3: 2 x 2 x 10s = 40s  -> explicit 60s budget
//   AC-D-2: 3 x 2 x 10s = 60s  -> explicit 75s budget
// Guarded repo-wide by lib/tests/spawn-timeout-budget.test.mjs.
const SPAWN_TIMEOUT_MS = 10000
let tmp
beforeEach(() => { tmp = mkdtempSync(join(tmpdir(), 'gap-miner-mf-')) })
afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

const env = (extra = {}) => ({
  ...process.env,
  GAP_MINER_REPO_ROOT: tmp,
  SUBAGENT_RUNTIME: 'copilot',
  SPAWN_BRIDGE: 'orchestrator',
  ...extra,
})

function seedInputs(key) {
  const planDir = join(tmp, 'output/qa-plan-orchestrator', key)
  const defectsDir = join(tmp, 'output/defects-analysis', key)
  mkdirSync(planDir, { recursive: true })
  mkdirSync(defectsDir, { recursive: true })
  writeFileSync(join(planDir, 'qa_plan_final.md'), 'plan')
  writeFileSync(join(defectsDir, `${key}_REPORT_FINAL.md`), 'defects')
}

describe('runPhase.mjs missing gap_findings.json handling (AC-D-1..5)', () => {
  it('AC-D-1: phase1 manifest_emitted + findings absent ⇒ exit 0 with awaiting-subagent log', () => {
    seedInputs('X-1')
    const r = spawnResilient('bash', [RUN_SH, 'X-1'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: SPAWN_TIMEOUT_MS })
    expect(r.status, `AC-D-1 spawn did not exit cleanly :: ${describeSpawn(r)}`).toBe(0)
    expect(r.stdout + r.stderr).toMatch(/manifest emitted; awaiting subagent output/i)
    // run.json should still record phase1 as 'manifest_emitted'
    const runJson = JSON.parse(readFileSync(join(tmp, 'output/qa-plan-gap-miner/X-1/run.json'), 'utf8'))
    expect(runJson.phases.phase1).toBe('manifest_emitted')
  })

  it('AC-D-3: phase1 manifest_emitted + findings present ⇒ phase 2 runs (existing behavior preserved)', () => {
    seedInputs('X-2')
    // First call to emit manifest:
    spawnResilient('bash', [RUN_SH, 'X-2'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: SPAWN_TIMEOUT_MS })
    // Seed gap_findings.json simulating subagent output:
    const findingsPath = join(tmp, 'output/qa-plan-gap-miner/X-2/gap_findings.json')
    writeFileSync(findingsPath, JSON.stringify({ feature_key: 'X-2', gaps_found: [], non_gaps: [] }))
    // Second call with --resume:
    const r = spawnResilient('bash', [RUN_SH, 'X-2', '--resume'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: SPAWN_TIMEOUT_MS })
    expect(r.status).toBe(0)
    const runJson = JSON.parse(readFileSync(join(tmp, 'output/qa-plan-gap-miner/X-2/run.json'), 'utf8'))
    expect(runJson.phases.phase1).toBe('complete')
    expect(runJson.phases.phase2).toBe('complete')
  }, 60000)

  it('AC-D-2: phase1 complete + findings absent ⇒ exit 1 with corruption error', () => {
    seedInputs('X-3')
    // First call:
    spawnResilient('bash', [RUN_SH, 'X-3'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: SPAWN_TIMEOUT_MS })
    // Seed and complete phase2:
    const findingsPath = join(tmp, 'output/qa-plan-gap-miner/X-3/gap_findings.json')
    writeFileSync(findingsPath, JSON.stringify({ feature_key: 'X-3', gaps_found: [], non_gaps: [] }))
    spawnResilient('bash', [RUN_SH, 'X-3', '--resume'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: SPAWN_TIMEOUT_MS })
    // Delete the findings file simulating corruption:
    rmSync(findingsPath)
    // Re-run with --resume — phase1 is 'complete' in run.json but file is gone:
    const r = spawnResilient('bash', [RUN_SH, 'X-3', '--resume'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: SPAWN_TIMEOUT_MS })
    expect(r.status, `AC-D-2 spawn did not exit cleanly :: ${describeSpawn(r)}`).toBe(1)
    expect(r.stderr).toMatch(/gap_findings\.json missing.*phase1 marked complete/i)
    expect(r.stderr).toMatch(/remove run\.json to restart/i)
  }, 75000)
})
