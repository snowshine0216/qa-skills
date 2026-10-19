import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildClarificationClosure } from '../../../../../qa-plan-orchestrator/scripts/lib/clarification/closure.mjs'
import { hashPlanBytes } from '../../../lib/test-plan/planReuseFingerprint.mjs'
import { defaultTask } from '../../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../../lib/run-context/runIdentity.mjs'
import { resolveRepoRoot } from '../../../lib/run-context/repoRoot.mjs'
import { installObjectsManifest, updateObjectsManifest } from '../../../lib/object-provisioning/objectsRepository.mjs'
import { seedRunState, writeRunState, readRunState, STATUSES } from '../../../../../../lib/strategy-test/runStateStore.mjs'
import { buildEnvironmentData } from '../../../lib/pipeline/initScaffold.mjs'

export const FEATURE = 'QBT-S34'
export const UNIT_01 = 'scenario-01--Library-Report--authoring'
export const UNIT_02 = 'scenario-02--Library-Report--authoring'
export const CLONE = 'RPT_A__x02'
export const NOW_STAMP = '2026-09-16T00:00:00.000Z'

export const PLAN_TEXT = `QBT-S34 QA Plan
- Reports
    - Prompted report
        - <P0> Open the report
            - Applies to: Library-Report/authoring
            - Iterates: metric-data-type = Date
                - Open the report
                    - Grid renders
        - <P1> Edit then Save As
            - Applies to: Library-Report/authoring
            - Iterates: metric-data-type = Date
                - Edit a filter then Save As
                    - Stays saved after reopen
`

export const ENVS = {
  library: {
    urls: { default: 'https://library.example.test' },
    users: { default: { user: 'qa', pass_env: 'X' } },
  },
}

export function envIdentity() {
  return { envs: ENVS, project: FEATURE, headless: true }
}

export function shaMap(root) {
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

export async function advertiseCloneCoverage(runDir) {
  await updateObjectsManifest(runDir, (aggregate) => {
    const base = (aggregate.strategy_objects ?? []).find((entry) => entry.name === 'RPT_A')
    const covers = base?.covers_iterates ?? [{ dimension: 'metric-data-type', values: ['Date'] }]
    return {
      ...aggregate,
      strategy_objects: (aggregate.strategy_objects ?? []).map((entry) => (
        entry.name === CLONE ? { ...entry, covers_iterates: covers } : entry
      )),
    }
  })
}

export async function injectBegin({ featureKey, env }) {
  const segmentRunDir = join(env.QA_STRATEGY_TEST_RUNS_ROOT, featureKey)
  mkdirSync(segmentRunDir, { recursive: true })
  await seedRunState(segmentRunDir, { runId: featureKey })
  return { runDir: segmentRunDir, repoRoot: resolveRepoRoot() }
}

function baseAggregate(planSha) {
  return {
    source_plan_sha256: planSha,
    standalone_files: [],
    strategy_objects: [{
      name: 'RPT_A',
      kind: 'strategy_object',
      object_type: 'report',
      source: 'inventory',
      status: 'created',
      created: true,
      reused_from_inventory: true,
      object_id: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      folder_path: '\\QA\\Fixtures',
      target_location: '\\QA\\Fixtures',
      creation_steps: 'Reuse the inventory report.',
      covers_iterates: [{ dimension: 'metric-data-type', values: ['Date'] }],
    }],
    iteration_fixture_bindings: [
      { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'RPT_A' },
      { source_scenario_id: 'scenario-02', dimension: 'metric-data-type', value: 'Date', fixture_name: 'RPT_A' },
    ],
  }
}

function preparedTask() {
  const task = defaultTask(FEATURE, 'plan.md', ENVS, {
    scenario_filter: UNIT_01, skip_confirm: true, headless: true,
  })
  const prepared = ['init', 'dependency_classification', 'profile_collection']
  return {
    ...task,
    status: 'in_progress',
    stages: Object.fromEntries(Object.entries(task.stages).map(([key, stage]) => [
      key,
      prepared.includes(key)
        ? { ...stage, status: 'completed', started_at: NOW_STAMP, completed_at: NOW_STAMP }
        : stage,
    ])),
  }
}

export function copyS3Evidence(runDir) {
  const dest = process.env.QBT_S3_EVIDENCE_DIR
  if (!dest) return
  mkdirSync(dest, { recursive: true })
  for (const name of ['execution_scope.json', 'run.json', 'test_objects_manifest.md']) {
    copyFileSync(join(runDir, name), join(dest, name))
  }
}

export async function seedCompletedV2Run(featureRoot) {
  const runsDir = join(featureRoot, 'runs')
  const runDir = join(runsDir, 'run-1')
  mkdirSync(join(runDir, 'context'), { recursive: true })
  const planSha = hashPlanBytes(Buffer.from(PLAN_TEXT))
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), PLAN_TEXT)
  writeFileSync(join(runDir, 'context', 'qa_clarification_closure.json'), JSON.stringify(buildClarificationClosure({
    featureId: FEATURE,
    planSha256: createHash('sha256').update(PLAN_TEXT).digest('hex'),
    claims: [],
    now: NOW_STAMP,
  })))
  const task = preparedTask()
  const environment = buildEnvironmentData(task)
  const historicalEnvironment = {
    envs: environment.envs,
    project: environment.project,
    headless: environment.headless,
  }
  writeFileSync(join(runDir, 'context', 'environment.json'), `${JSON.stringify(historicalEnvironment, null, 2)}\n`)
  writeFileSync(join(runDir, 'context', 'inventory_reuse_manifest.json'), `${JSON.stringify({ selected: [], rejected: [] })}\n`)
  await installObjectsManifest(runDir, baseAggregate(planSha), { expectedFormat: 'missing' })

  const originalDir = join(runDir, 'strategy-test', FEATURE)
  mkdirSync(originalDir, { recursive: true })
  await seedRunState(originalDir, { runId: FEATURE })
  const seeded = await readRunState(originalDir)
  await writeRunState(originalDir, { ...seeded.state, status: STATUSES.FINALIZED })
  writeFileSync(join(originalDir, 'cost_report.json'), '{}\n')

  const run = {
    ...defaultRun(FEATURE),
    strategy_test_run_dir: originalDir,
    strategy_test_run_checkout: resolveRepoRoot(),
    capture: { c3Enabled: false, reason: 'seeded' },
  }
  writeFileSync(join(runDir, 'task.json'), `${JSON.stringify(task, null, 2)}\n`)
  writeFileSync(join(runDir, 'run.json'), `${JSON.stringify(run, null, 2)}\n`)
  return { runDir, runsDir, originalDir, planSha, task, run }
}
