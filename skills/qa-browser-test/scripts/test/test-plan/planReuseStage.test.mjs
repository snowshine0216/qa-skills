import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { runTestPlan } from '../../lib/test-plan/testPlanStage.mjs'
import { loadState, saveState, updateStageStatus } from '../../lib/run-context/workflowState.mjs'
import { seedStrategyTestRun } from '../helpers/strategyTestRun.mjs'
import { hashPlanBytes } from '../../lib/test-plan/planReuseFingerprint.mjs'

const PLAN = `Metric Data Type QA Plan
- Formatting
    - Metric formatting
        - <P1> Metric data type renders correctly
            - Applies to: Library-Report/authoring
            - Iterates: metric-data-type = Date
                - Given a report
                    - Then it renders
`

const ENV = { project: 'ORD', envs: {} }
const SEED = { strategy_objects: [{ name: 'QA-MetricType-Report' }] }
const SCOPE = { selected_ids: ['scenario-01--Library-Report--authoring'] }
const SPAWN_MANIFEST = 'spawn_manifest_test_plan.json'

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

function seedContext(dir) {
  mkdirSync(join(dir, 'context'), { recursive: true })
  writeFileSync(join(dir, 'context', 'qa_plan_input.md'), PLAN)
  writeJson(join(dir, 'context', 'environment.json'), ENV)
  writeJson(join(dir, 'objects_to_create.seed.json'), SEED)
  writeJson(join(dir, 'execution_scope.json'), SCOPE)
  writeJson(join(dir, 'run.json'), { invalidated: false })
  writeJson(join(dir, 'task.json'), { flags: {} })
}

function seedSourceArtifacts(dir) {
  writeJson(join(dir, 'coverage_execution_manifest.json'), {
    coverage_contract_version: 2,
    manifest_schema_version: 2,
    plan_sha256: hashPlanBytes(PLAN),
    env_build_identity: ENV,
    content_hash: 'frozen-hash-aaa',
    execution_units: [{ id: 'scenario-01--Library-Report--authoring' }],
  })
  mkdirSync(join(dir, 'test_progress', 'shards'), { recursive: true })
  writeFileSync(join(dir, 'test_progress', 'header.md'), '# Header\n')
  writeFileSync(join(dir, 'test_progress', 'shards', 'library-01.md'), '<!-- unit: scenario-01 -->\n')
  mkdirSync(join(dir, 'reviews', 'test-plan'), { recursive: true })
  writeJson(join(dir, 'reviews', 'test-plan', 'library-01.json'), {
    target: { kind: 'shard', shard_id: 'library-01' },
    verdict: 'PASS',
    input_hashes: { target_sha256: hashPlanBytes('<!-- unit: scenario-01 -->\n') },
  })
  mkdirSync(join(dir, 'scenarios', 'foo'), { recursive: true })
  writeJson(join(dir, 'scenarios', 'foo', 'result.json'), { status: 'pass' })
}

describe('runTestPlan — reuse-plan-from', () => {
  let sourceDir
  let runDir
  let priorMode
  let priorDebug

  beforeEach(() => {
    sourceDir = mkdtempSync(join(tmpdir(), 'plan-reuse-stage-src-'))
    runDir = mkdtempSync(join(tmpdir(), 'plan-reuse-stage-dst-'))
    seedContext(sourceDir)
    seedSourceArtifacts(sourceDir)
    seedContext(runDir)
    priorMode = process.env.QA_EXECUTION_CONTRACT_MODE
    priorDebug = process.env.DEBUG_MODE
    process.env.QA_EXECUTION_CONTRACT_MODE = 'enforce'
    process.env.QA_CLARIFICATION_LEGACY = '1'
    delete process.env.DEBUG_MODE
  })

  afterEach(() => {
    delete process.env.QA_CLARIFICATION_LEGACY
    if (priorMode === undefined) delete process.env.QA_EXECUTION_CONTRACT_MODE
    else process.env.QA_EXECUTION_CONTRACT_MODE = priorMode
    if (priorDebug === undefined) delete process.env.DEBUG_MODE
    else process.env.DEBUG_MODE = priorDebug
    rmSync(sourceDir, { recursive: true, force: true })
    rmSync(runDir, { recursive: true, force: true })
  })

  async function seedState() {
    const seeded = await loadState(runDir, { runId: 'ORD-1', qaPlanPath: '/plan.md', flags: { headless: true } })
    const withInit = updateStageStatus(seeded.task, 'init', 'completed')
    const task = updateStageStatus(withInit, 'test_plan', 'pending')
    const run = {
      ...seeded.run,
      strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId: 'ORD-1' }),
    }
    await saveState({ ...seeded, task, run })
    return loadState(runDir, { runId: 'ORD-1', qaPlanPath: '/plan.md', flags: { headless: true } })
  }

  it('A1: matching reuse copies frozen artifacts and does not spawn the planner', async () => {
    const state = await seedState()
    const result = await runTestPlan(state, { runDir, reusePlanFrom: sourceDir })

    expect(result.task.stages.test_plan.status).toBe('completed')
    expect(existsSync(join(runDir, SPAWN_MANIFEST))).toBe(false)
    const sidecar = JSON.parse(readFileSync(join(runDir, 'context', 'plan_reuse.json'), 'utf8'))
    expect(sidecar.copied.length).toBeGreaterThan(0)
    expect(sidecar.copied).toEqual([
      'coverage_execution_manifest.json',
      'test_progress/',
      'reviews/test-plan/',
    ])
    expect(sidecar.skipped_reason).toBeNull()
    expect(existsSync(join(runDir, 'scenarios'))).toBe(false)
  })

  it('does not recopy when test_plan is already completed', async () => {
    const state = await seedState()
    const first = await runTestPlan(state, { runDir, reusePlanFrom: sourceDir })
    expect(first.task.stages.test_plan.status).toBe('completed')
    writeFileSync(join(runDir, 'test_progress', 'header.md'), '# dest-owned header\n')
    const second = await runTestPlan(first, { runDir, reusePlanFrom: sourceDir })
    expect(second.task.stages.test_plan.status).toBe('completed')
    expect(readFileSync(join(runDir, 'test_progress', 'header.md'), 'utf8')).toBe('# dest-owned header\n')
  })

  it('falls through to generate when fingerprints do not match', async () => {
    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), `${PLAN}\nchanged\n`)
    const state = await seedState()
    const error = await runTestPlan(state, { runDir, reusePlanFrom: sourceDir }).then(() => null, (e) => e)
    expect(JSON.parse(readFileSync(join(runDir, 'context', 'plan_reuse.json'), 'utf8')).skipped_reason)
      .toBe('fingerprint_mismatch')
    expect(error?.type === 'SpawnSignal' || existsSync(join(runDir, SPAWN_MANIFEST)) || error != null).toBe(true)
  })
})
