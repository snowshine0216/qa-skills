// skills/qa-plan-gap-miner/scripts/test/run.missingFindings.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT_REAL = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const RUN_SH = 'skills/qa-plan-gap-miner/scripts/run.sh'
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
    const r = spawnSync('bash', [RUN_SH, 'X-1'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: 30000 })
    expect(r.status).toBe(0)
    expect(r.stdout + r.stderr).toMatch(/manifest emitted; awaiting subagent output/i)
    // run.json should still record phase1 as 'manifest_emitted'
    const runJson = JSON.parse(readFileSync(join(tmp, 'output/qa-plan-gap-miner/X-1/run.json'), 'utf8'))
    expect(runJson.phases.phase1).toBe('manifest_emitted')
  })

  it('AC-D-3: phase1 manifest_emitted + findings present ⇒ phase 2 runs (existing behavior preserved)', () => {
    seedInputs('X-2')
    // First call to emit manifest:
    spawnSync('bash', [RUN_SH, 'X-2'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: 30000 })
    // Seed gap_findings.json simulating subagent output:
    const findingsPath = join(tmp, 'output/qa-plan-gap-miner/X-2/gap_findings.json')
    writeFileSync(findingsPath, JSON.stringify({ feature_key: 'X-2', gaps_found: [], non_gaps: [] }))
    // Second call with --resume:
    const r = spawnSync('bash', [RUN_SH, 'X-2', '--resume'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: 30000 })
    expect(r.status).toBe(0)
    const runJson = JSON.parse(readFileSync(join(tmp, 'output/qa-plan-gap-miner/X-2/run.json'), 'utf8'))
    expect(runJson.phases.phase1).toBe('complete')
    expect(runJson.phases.phase2).toBe('complete')
  })

  it('AC-D-2: phase1 complete + findings absent ⇒ exit 1 with corruption error', () => {
    seedInputs('X-3')
    // First call:
    spawnSync('bash', [RUN_SH, 'X-3'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: 30000 })
    // Seed and complete phase2:
    const findingsPath = join(tmp, 'output/qa-plan-gap-miner/X-3/gap_findings.json')
    writeFileSync(findingsPath, JSON.stringify({ feature_key: 'X-3', gaps_found: [], non_gaps: [] }))
    spawnSync('bash', [RUN_SH, 'X-3', '--resume'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: 30000 })
    // Delete the findings file simulating corruption:
    rmSync(findingsPath)
    // Re-run with --resume — phase1 is 'complete' in run.json but file is gone:
    const r = spawnSync('bash', [RUN_SH, 'X-3', '--resume'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: 30000 })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/gap_findings\.json missing.*phase1 marked complete/i)
    expect(r.stderr).toMatch(/remove run\.json to restart/i)
  })
})
