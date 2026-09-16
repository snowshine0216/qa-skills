import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seedRunState } from '../../../../../lib/strategy-test/runStateStore.mjs'
import { hashPlanBytes } from '../../lib/test-plan/planReuseFingerprint.mjs'
import { buildExecutionScope } from '../../lib/scenario-execution/executionScope.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { resolveRepoRoot } from '../../lib/run-context/repoRoot.mjs'
import { installObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { buildTestObjectManifest, testObjectManifestDigest } from '../../lib/object-provisioning/testObjectManifest.mjs'
import { applyScopeToManifest } from '../../lib/object-provisioning/scopeDeferral.mjs'
import { runContinueCli } from '../../lib/continuation/continuationCli.mjs'
import { runInvalidateCli } from '../../lib/run-context/runInvalidationCli.mjs'

const FEATURE = 'CONT-CLI'
const NOW_STAMP = '2026-09-16T00:00:00Z'
const DEFERRED_AT = '2026-09-16T17:00:00.000Z'
const CLONE = 'RPT_A__x02'
const PLAN_TEXT = `CONT-CLI QA Plan
- Reports
    - Prompted report
        - Open the report <P0>
            - Open
                - Grid renders
        - Edit then Save <P1>
            - Edit a filter then Save
                - Stays saved after reopen
`

const CANDIDATES = [
  { id: 'scenario-01--Library-Report--consumption', priority: 'P0' },
  { id: 'scenario-02--Library-Report--consumption', priority: 'P1' },
]

const ENVS = {
  library: {
    urls: { default: 'https://library.example.test' },
    users: { default: { user: 'qa', pass_env: 'X' } },
  },
}

function envIdentity() {
  return { envs: ENVS, project: FEATURE, headless: true }
}

function shaMap(root) {
  const out = {}
  function walk(dir, prefix = '') {
    for (const name of readdirSync(dir).sort()) {
      const rel = prefix ? `${prefix}/${name}` : name
      const path = join(dir, name)
      if (statSync(path).isDirectory()) walk(path, rel)
      else out[rel] = createHash('sha256').update(readFileSync(path)).digest('hex')
    }
  }
  if (existsSync(root)) walk(root)
  return out
}

function withCompleted(task) {
  return {
    ...task,
    status: 'completed',
    stages: Object.fromEntries(Object.entries(task.stages).map(([key, stage]) => [key, {
      ...stage, status: 'completed', started_at: NOW_STAMP, completed_at: NOW_STAMP,
    }])),
  }
}

function tinyAggregate(planSha) {
  return {
    source_plan_sha256: planSha,
    strategy_objects: [
      {
        name: 'RPT_A', kind: 'strategy_object', object_type: 'report',
        source: 'inventory', status: 'created', created: true, reused_from_inventory: true,
      },
      {
        name: CLONE, kind: 'strategy_object', object_type: 'report',
        source: 'clone', clone_of: 'RPT_A',
        clone_owner: { scenario_id: 'scenario-02', surface: 'Library-Report' },
        status: 'out_of_scope', created: false,
        status_reason: {
          code: 'EXECUTION_SCOPE_DEFERRED',
          detail: 'clone owner scenario-02 is outside the frozen execution scope',
        },
        deferred_at: DEFERRED_AT,
      },
    ],
    iteration_fixture_bindings: [
      { fixture_name: 'RPT_A', source_scenario_id: 'scenario-01' },
      { fixture_name: CLONE, source_scenario_id: 'scenario-02' },
    ],
  }
}

async function injectBegin({ featureKey, env }) {
  const segmentRunDir = join(env.QA_STRATEGY_TEST_RUNS_ROOT, featureKey)
  mkdirSync(segmentRunDir, { recursive: true })
  await seedRunState(segmentRunDir, { runId: featureKey })
  return { runDir: segmentRunDir, repoRoot: resolveRepoRoot() }
}

async function seedCliRun(runDir) {
  const planSha = hashPlanBytes(Buffer.from(PLAN_TEXT))
  const aggregate = tinyAggregate(planSha)
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), PLAN_TEXT)
  writeFileSync(join(runDir, 'context', 'environment.json'), `${JSON.stringify(envIdentity(), null, 2)}\n`)
  await installObjectsManifest(runDir, aggregate, { expectedFormat: 'missing' })

  const scope = buildExecutionScope({
    expression: 'priority:P0', candidates: CANDIDATES, sourceDigest: 'abc',
  })
  const previousManifest = applyScopeToManifest({
    manifest: buildTestObjectManifest({
      aggregate, inventoryManifest: {}, scenarios: [], runId: FEATURE, generatedAt: NOW_STAMP,
    }),
    scenarioIds: ['scenario-01'],
    expression: scope.expression,
  })
  const decisions = {
    schema_version: 1,
    manifest_sha256: testObjectManifestDigest(previousManifest),
    decided_by: 'operator',
    decided_at: NOW_STAMP,
    decisions: [
      { alias: 'RPT_A', decision: 'reuse_inventory' },
      { alias: CLONE, decision: 'unresolved' },
    ],
  }
  const task = withCompleted(defaultTask(FEATURE, 'plan.md', ENVS, { scenario_filter: 'priority:P0' }))
  const originalDir = join(runDir, 'strategy-test', FEATURE)
  mkdirSync(originalDir, { recursive: true })
  await seedRunState(originalDir, { runId: FEATURE })
  const run = {
    ...defaultRun(FEATURE),
    strategy_test_run_dir: originalDir,
    strategy_test_run_checkout: resolveRepoRoot(),
    finalized_at: NOW_STAMP,
  }
  writeFileSync(join(runDir, 'task.json'), `${JSON.stringify(task, null, 2)}\n`)
  writeFileSync(join(runDir, 'run.json'), `${JSON.stringify(run, null, 2)}\n`)
  writeFileSync(join(runDir, 'execution_scope.json'), `${JSON.stringify(scope, null, 2)}\n`)
  writeFileSync(join(runDir, 'test_objects_manifest.json'), `${JSON.stringify(previousManifest, null, 2)}\n`)
  writeFileSync(join(runDir, 'test_objects_decisions.json'), `${JSON.stringify(decisions, null, 2)}\n`)
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), `${JSON.stringify({
    coverage_contract_version: 2,
    content_hash: 'abc',
    env_build_identity: envIdentity(),
    execution_units: CANDIDATES,
  }, null, 2)}\n`)
  return { planSha, previousManifest }
}

function recordS4Refusal(part, body) {
  const dest = process.env.QBT_S4_EVIDENCE_DIR
  if (!dest) return
  mkdirSync(dest, { recursive: true })
  const text = String(body).endsWith('\n') ? String(body) : `${body}\n`
  writeFileSync(join(dest, `refusals-${part}.txt`), text)
  const chunks = ['runstage', 'check', 'continue', 'plan-reuse'].map((name) => {
    const path = join(dest, `refusals-${name}.txt`)
    return existsSync(path) ? readFileSync(path, 'utf8') : null
  })
  if (chunks.every(Boolean)) writeFileSync(join(dest, 'refusals.txt'), chunks.join(''))
}

function captureStdio() {
  const logs = []
  const errors = []
  const log = console.log
  const err = console.error
  console.log = (...args) => { logs.push(args.join(' ')) }
  console.error = (...args) => { errors.push(args.join(' ')) }
  return {
    logs, errors,
    restore() { console.log = log; console.error = err },
  }
}

describe('runContinueCli', () => {
  let runDir
  const previousExit = process.exitCode
  const previousEnvs = process.env.QA_BROWSER_ENVS_JSON

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qbt-continue-cli-'))
    process.exitCode = undefined
    delete process.env.QA_BROWSER_ENVS_JSON
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
    process.exitCode = previousExit
    if (previousEnvs === undefined) delete process.env.QA_BROWSER_ENVS_JSON
    else process.env.QA_BROWSER_ENVS_JSON = previousEnvs
  })

  it('runContinueCli writes nothing and exits 3 on a refusal', async () => {
    await seedCliRun(runDir)
    const before = shaMap(runDir)
    const io = captureStdio()
    await runContinueCli({
      runDir, scenarioFilter: 'scenario-02--Library-Report--consumption',
    })
    io.restore()
    expect(process.exitCode).toBe(3)
    expect(io.errors).toHaveLength(1)
    expect(io.errors[0]).toMatch(/^CONTINUATION_REFUSED \(env_build_identity_unavailable\): /)
    expect(shaMap(runDir)).toEqual(before)
  })

  it('runContinueCli writes only the test_objects spawn manifest and prints SPAWN_MANIFEST when a delta alias is unresolved', async () => {
    await seedCliRun(runDir)
    process.env.QA_BROWSER_ENVS_JSON = JSON.stringify(ENVS)
    const before = shaMap(runDir)
    const io = captureStdio()
    await runContinueCli({
      runDir, scenarioFilter: 'scenario-02--Library-Report--consumption',
    })
    io.restore()
    expect(process.exitCode ?? 0).toBe(0)
    expect(io.logs.some((line) => line.startsWith('SPAWN_MANIFEST: '))).toBe(true)
    const after = shaMap(runDir)
    const added = Object.keys(after).filter((key) => !Object.hasOwn(before, key)).sort()
    expect(added).toEqual([
      'continuation/pending/test_objects_decisions.json',
      'continuation/pending/test_objects_manifest.json',
      'continuation/pending/test_objects_manifest.md',
      'spawn_manifest_test_objects.json',
    ])
    for (const key of Object.keys(before)) expect(after[key]).toBe(before[key])
    const spawn = JSON.parse(readFileSync(join(runDir, 'spawn_manifest_test_objects.json'), 'utf8'))
    expect(spawn.manifest_md_path).toBe(join(runDir, 'continuation', 'pending', 'test_objects_manifest.md'))
    expect(spawn.manifest_json_path).toBe(join(runDir, 'continuation', 'pending', 'test_objects_manifest.json'))
    expect(spawn.decisions_path).toBe(join(runDir, 'continuation', 'pending', 'test_objects_decisions.json'))
    expect(spawn.continuation.delta_aliases).toContain(CLONE)

    const pendingMd = join(runDir, 'continuation', 'pending', 'test_objects_manifest.md')
    writeFileSync(pendingMd, readFileSync(pendingMd, 'utf8').split('\n').map((line) => (
      line.startsWith(`| ${CLONE} |`) ? line.replace(/`[a-z_]+`/, '`create_new`') : line
    )).join('\n'))

    const io2 = captureStdio()
    await runContinueCli({
      runDir,
      scenarioFilter: 'scenario-02--Library-Report--consumption',
      beginStrategyTestRun: injectBegin,
    })
    io2.restore()
    expect(io2.logs.some((line) => line.startsWith('CONTINUATION_OPENED segment=2'))).toBe(true)
    expect(existsSync(join(runDir, 'continuation', 'pending'))).toBe(false)
    const persisted = JSON.parse(readFileSync(join(runDir, 'test_objects_decisions.json'), 'utf8'))
    expect(persisted.decided_by).toBe('operator')
    expect(persisted.decisions.find((entry) => entry.alias === CLONE).decision).toBe('create_new')
  })

  it('runContinueCli refuses source_invalidated on a run invalidated by the Stage 4 verb and writes nothing', async () => {
    await seedCliRun(runDir)
    const reasonFile = join(runDir, 'seeded-reason.md')
    writeFileSync(reasonFile, 'seeded\n')
    await runInvalidateCli({ runDir, reasonFile })
    const before = shaMap(runDir)
    const io = captureStdio()
    await runContinueCli({
      runDir, scenarioFilter: 'scenario-02--Library-Report--consumption',
    })
    io.restore()
    expect(process.exitCode).toBe(3)
    expect(io.errors.some((line) => line.includes('CONTINUATION_REFUSED (source_invalidated)'))).toBe(true)
    expect(shaMap(runDir)).toEqual(before)
    recordS4Refusal('continue', io.errors.find((line) => line.includes('CONTINUATION_REFUSED (source_invalidated)')))
  })
})
