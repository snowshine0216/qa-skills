import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readJson } from '../../../../../lib/json-io.mjs'
import { assertStrategyTestRunUsable } from '../../../../../lib/strategy-test/runBinding.mjs'
import { readRunState, seedRunState, STATUSES, writeRunState } from '../../../../../lib/strategy-test/runStateStore.mjs'
import { applyExclusiveClones } from '../../lib/object-provisioning/exclusiveCloneApply.mjs'
import { buildCloneCreationSteps } from '../../lib/object-provisioning/cloneSteps.mjs'
import { deferOutOfScopeEntries, deferredCloneAliases, undeferEntries } from '../../lib/object-provisioning/scopeDeferral.mjs'
import { installObjectsManifest, readObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { buildExecutionScope } from '../../lib/scenario-execution/executionScope.mjs'
import { resolveScopeContinuation } from '../../lib/scenario-execution/scopeSegments.mjs'
import { scenarioIdsForExpression } from '../../lib/scenario-execution/scopeScenarioIds.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { resolveRepoRoot } from '../../lib/run-context/repoRoot.mjs'
import { applyContinuation } from '../../lib/continuation/continuationApply.mjs'
import { rebuildScopedManifest } from '../../lib/continuation/continuationManifestDelta.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'

const FIXTURE_DIR = new URL('../fixtures/bcin9446-shared-fixture/', import.meta.url)
const readFixture = (name) => JSON.parse(readFileSync(new URL(name, FIXTURE_DIR), 'utf8'))
const FEATURE = 'BCIN-9446'
const NOW = '2026-09-16T18:00:00.000Z'
const FINALIZED_AT = '2026-09-16T00:00:00Z'
const DEFERRED_AT = '2026-09-16T17:00:00.000Z'
const PLAN_SHA = 'a'.repeat(64)

const consumptionExpression = (count) => Array.from({ length: count }, (_, index) => {
  const digits = String(index + 1).padStart(2, '0')
  return `scenario-${digits}--Library-Report--consumption`
}).join(',')

const candidates = Array.from({ length: 40 }, (_, index) => {
  const digits = String(index + 1).padStart(2, '0')
  return { id: `scenario-${digits}--Library-Report--consumption`, priority: index < 33 ? 'P0' : 'P1' }
})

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
      ...stage, status: 'completed', started_at: FINALIZED_AT, completed_at: FINALIZED_AT,
    }])),
  }
}

function envIdentity() {
  return {
    envs: {
      library: {
        urls: { default: 'https://library.example.test' },
        users: { default: { user: 'qa', pass_env: 'X' } },
      },
    },
    project: FEATURE,
    headless: true,
  }
}

function deferredFixture() {
  const scenarios = readFixture('scenarios.json')
  const cloned = applyExclusiveClones({
    aggregate: { ...readFixture('objects_aggregate.json'), source_plan_sha256: PLAN_SHA },
    scenarios,
    buildCreationSteps: buildCloneCreationSteps,
  }).aggregate
  const scenarioIds = scenarioIdsForExpression({ expression: consumptionExpression(33), scenarios })
  return {
    aggregate: deferOutOfScopeEntries({
      aggregate: cloned,
      deferredAliases: deferredCloneAliases({ aggregate: cloned, scenarioIds }),
      deferredAt: DEFERRED_AT,
    }),
    scenarios,
    inventoryManifest: readFixture('inventory_reuse_manifest.json'),
    scenarioIds,
  }
}

async function injectBegin({ featureKey, env }) {
  const segmentRunDir = join(env.QA_STRATEGY_TEST_RUNS_ROOT, featureKey)
  mkdirSync(segmentRunDir, { recursive: true })
  await seedRunState(segmentRunDir, { runId: featureKey })
  return { runDir: segmentRunDir, repoRoot: resolveRepoRoot() }
}

async function seedCompletedRun(runDir, { precreateSegment = false } = {}) {
  const fixture = deferredFixture()
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'scenarios', 'scenario-01--Library-Report--consumption'), { recursive: true })
  mkdirSync(join(runDir, 'test_progress'), { recursive: true })
  writeFileSync(join(runDir, 'scenarios', 'scenario-01--Library-Report--consumption', 'result.json'), '{"status":"pass"}\n')
  writeFileSync(join(runDir, 'test_progress', 'header.md'), '# progress\n')
  writeFileSync(join(runDir, 'final_report.md'), '# final\n')
  writeFileSync(join(runDir, 'reverification_report.md'), '# repro\n')
  writeFileSync(join(runDir, 'reverification_data.json'), '{}\n')
  writeFileSync(join(runDir, 'context', 'environment.json'), `${JSON.stringify(envIdentity(), null, 2)}\n`)
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'plan\n')
  writeFileSync(join(runDir, 'context', 'inventory_reuse_manifest.json'), JSON.stringify(fixture.inventoryManifest))

  await installObjectsManifest(runDir, fixture.aggregate, { expectedFormat: 'missing' })

  const originalDir = join(runDir, 'strategy-test', FEATURE)
  mkdirSync(originalDir, { recursive: true })
  await seedRunState(originalDir, { runId: FEATURE })
  const seeded = await readRunState(originalDir)
  await writeRunState(originalDir, { ...seeded.state, status: STATUSES.FINALIZED })
  writeFileSync(join(originalDir, 'cost_report.json'), '{}\n')

  const existing = buildExecutionScope({
    expression: consumptionExpression(33), candidates, sourceDigest: 'abc',
  })
  const previousManifest = rebuildScopedManifest({
    aggregate: fixture.aggregate,
    inventoryManifest: fixture.inventoryManifest,
    scenarios: fixture.scenarios,
    runId: FEATURE,
    generatedAt: FINALIZED_AT,
    scenarioIds: fixture.scenarioIds,
    expression: existing.expression,
  })
  const task = withCompleted(defaultTask(FEATURE, 'plan.md', envIdentity().envs, { scenario_filter: existing.expression }))
  const run = {
    ...defaultRun(FEATURE),
    strategy_test_run_dir: originalDir,
    strategy_test_run_checkout: resolveRepoRoot(),
    finalized_at: FINALIZED_AT,
  }
  writeFileSync(join(runDir, 'task.json'), `${JSON.stringify(task, null, 2)}\n`)
  writeFileSync(join(runDir, 'run.json'), `${JSON.stringify(run, null, 2)}\n`)
  writeFileSync(join(runDir, 'execution_scope.json'), `${JSON.stringify(existing, null, 2)}\n`)
  writeFileSync(join(runDir, 'test_objects_manifest.json'), `${JSON.stringify(previousManifest, null, 2)}\n`)
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), `${JSON.stringify({
    coverage_contract_version: 2,
    content_hash: 'abc',
    env_build_identity: envIdentity(),
    execution_units: candidates,
  }, null, 2)}\n`)

  if (precreateSegment) {
    const segmentDir = join(runDir, 'strategy-test', 'segment-02', FEATURE)
    mkdirSync(segmentDir, { recursive: true })
    await seedRunState(segmentDir, { runId: FEATURE })
  }

  const decided = resolveScopeContinuation({
    existing,
    expression: 'scenario-36--Library-Report--consumption',
    candidates,
    sourceDigest: 'abc',
    now: NOW,
  })
  const unionIds = scenarioIdsForExpression({
    expression: decided.scope.expression, scenarios: fixture.scenarios,
  })
  const manifest = rebuildScopedManifest({
    aggregate: undeferEntries({
      aggregate: fixture.aggregate, scenarioIds: unionIds, undeferredAt: NOW, segment: 2,
    }),
    inventoryManifest: fixture.inventoryManifest,
    scenarios: fixture.scenarios,
    runId: FEATURE,
    generatedAt: NOW,
    scenarioIds: unionIds,
    expression: decided.scope.expression,
  })
  return {
    fixture, task, run, existing, decided, manifest, previousManifest, originalDir, unionIds,
    context: {
      task, run, aggregate: fixture.aggregate, scenarios: fixture.scenarios,
      recorded: { planSha256: PLAN_SHA, envIdentity: envIdentity() },
    },
  }
}

describe('applyContinuation', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qbt-continue-apply-')) })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  it('applyContinuation begins a segment-scoped strategy-test run that the real assertStrategyTestRunUsable accepts and reuses it on re-entry', async () => {
    const seeded = await seedCompletedRun(runDir)
    let begins = 0
    const begin = async (args) => {
      begins += 1
      return injectBegin(args)
    }
    await applyContinuation({
      runDir,
      context: seeded.context,
      plan: {
        scope: seeded.decided.scope,
        segment: seeded.decided.segment,
        addedIds: seeded.decided.addedIds,
        addedScenarioIds: ['scenario-36'],
      },
      manifest: seeded.manifest,
      decisions: { schema_version: 1, decisions: [] },
      now: NOW,
      beginStrategyTestRun: begin,
    })
    expect(begins).toBe(1)
    const run = await readJson(join(runDir, 'run.json'))
    const resolved = await assertStrategyTestRunUsable(run, {
      repoRoot: resolveRepoRoot(), stage: 'object_creation',
    })
    expect(resolved).toBe(join(runDir, 'strategy-test', 'segment-02', FEATURE))

    const reuseDir = mkdtempSync(join(tmpdir(), 'qbt-continue-reuse-'))
    try {
      const reuseSeed = await seedCompletedRun(reuseDir, { precreateSegment: true })
      let reuseBegins = 0
      await applyContinuation({
        runDir: reuseDir,
        context: reuseSeed.context,
        plan: {
          scope: reuseSeed.decided.scope,
          segment: reuseSeed.decided.segment,
          addedIds: reuseSeed.decided.addedIds,
          addedScenarioIds: ['scenario-36'],
        },
        manifest: reuseSeed.manifest,
        decisions: { schema_version: 1, decisions: [] },
        now: NOW,
        beginStrategyTestRun: async () => {
          reuseBegins += 1
          throw new Error('RUN_DIR_EXISTS')
        },
      })
      expect(reuseBegins).toBe(0)
      const reused = await readJson(join(reuseDir, 'run.json'))
      await expect(assertStrategyTestRunUsable(reused, {
        repoRoot: resolveRepoRoot(), stage: 'object_creation',
      })).resolves.toBe(join(reuseDir, 'strategy-test', 'segment-02', FEATURE))
    } finally {
      rmSync(reuseDir, { recursive: true, force: true })
    }
  })

  it('applyContinuation archives the superseded reports, appends the segment, undefers the delta clones and leaves prior results byte-identical', async () => {
    const seeded = await seedCompletedRun(runDir)
    const before = {
      scenarios: shaMap(join(runDir, 'scenarios')),
      progress: shaMap(join(runDir, 'test_progress')),
    }
    await applyContinuation({
      runDir,
      context: seeded.context,
      plan: {
        scope: seeded.decided.scope,
        segment: seeded.decided.segment,
        addedIds: seeded.decided.addedIds,
        addedScenarioIds: ['scenario-36'],
      },
      manifest: seeded.manifest,
      decisions: { schema_version: 1, decisions: [] },
      now: NOW,
      beginStrategyTestRun: injectBegin,
    })

    expect(existsSync(join(runDir, 'continuation', 'segment-01', 'final_report.md'))).toBe(true)
    expect(existsSync(join(runDir, 'continuation', 'segment-01', 'reverification_report.md'))).toBe(true)
    expect(existsSync(join(runDir, 'continuation', 'segment-01', 'reverification_data.json'))).toBe(true)
    expect(existsSync(join(runDir, 'continuation', 'segment-01', 'execution_scope.json'))).toBe(true)
    expect(existsSync(join(runDir, 'continuation', 'segment-01', 'test_objects_manifest.json'))).toBe(true)
    expect(existsSync(join(runDir, 'continuation', 'segment-01', 'task.json'))).toBe(true)
    expect(existsSync(join(runDir, 'reverification_report.md'))).toBe(false)
    expect(existsSync(join(runDir, 'final_report.md'))).toBe(false)

    const scope = await readJson(join(runDir, 'execution_scope.json'))
    expect(scope.segments).toHaveLength(2)
    const objects = await readObjectsManifest(runDir)
    const x36 = objects.strategy_objects.find((entry) => entry.name === 'RPT_NormalObjectPrompt__x36')
    expect(x36.status).toBe('pending')
    expect(x36.undeferred_by.segment).toBe(2)

    const task = await readJson(join(runDir, 'task.json'))
    const run = await readJson(join(runDir, 'run.json'))
    expect(task.status).toBe('in_progress')
    expect(task.stages.object_creation.status).toBe('pending')
    expect(task.stages.execution.status).toBe('pending')
    expect(task.stages.knowledge_save.status).toBe('pending')
    expect(task.stages.final_report.status).toBe('pending')
    expect(run.finalized_at).toBe(null)
    expect(run.continuations[0].superseded_finalized_at).toBe(FINALIZED_AT)
    expect(run.continuations[0].previous_strategy_test_run_dir).toBe(seeded.originalDir)

    const events = await readEvents(runDir)
    const last = events[events.length - 1]
    expect(last).toMatchObject({
      kind: 'continuation_opened',
      stage: 'continue',
      attempt: 2,
      id: seeded.decided.segment.request_sha256,
    })
    expect(shaMap(join(runDir, 'scenarios'))).toEqual(before.scenarios)
    expect(shaMap(join(runDir, 'test_progress'))).toEqual(before.progress)
  })
})
