import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { cp } from 'node:fs/promises'
import { join } from 'node:path'
import { defaultTask } from '../../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../../lib/run-context/runIdentity.mjs'
import { buildTestObjectManifest } from '../../../lib/object-provisioning/testObjectManifest.mjs'
import { proseFixture, approveProseFixture } from '../../progress-tracking/proseLifecycle.fixtures.mjs'
import { materializeProgressSnapshot } from '../../../lib/progress-tracking/progressRepository.mjs'
import { initializeProgressStore } from '../../../lib/progress-tracking/progressStore.mjs'
import { buildExecutionScope } from '../../../lib/scenario-execution/executionScope.mjs'
import { freezeManifest } from '../../../lib/coverage-contract/manifestFreeze.mjs'
import { sha256Bytes } from '../../../../../../lib/canonical-json.mjs'
import { parseQaPlan } from '../../../lib/test-plan/parseQaPlan.mjs'
import { createCheckpointPresentation } from '../../../lib/test-plan/checkpointPresentation.mjs'

const FIXTURE_DIR = new URL('../../fixtures/bcin9446-shared-fixture/', import.meta.url)
export const ALIAS = 'RPT_NormalObjectPrompt'
export const STALE_SHA = '0'.repeat(64)
export const readFixture = (name) => JSON.parse(readFileSync(new URL(name, FIXTURE_DIR), 'utf8'))

export const fixtureManifest = () => buildTestObjectManifest({
  aggregate: readFixture('objects_aggregate.json'),
  inventoryManifest: readFixture('inventory_reuse_manifest.json'),
  scenarios: readFixture('scenarios.json'),
  runId: 'BCIN-9446',
  generatedAt: '2026-09-16T00:00:00.000Z',
})

export const withUnresolvedPrompt = (manifest) => ({
  ...manifest,
  rows: manifest.rows.map((row) => (row.alias === ALIAS
    ? { ...row, decision: 'unresolved', default_decision: 'unresolved' }
    : row)),
})

export const withCompleted = (task, keys) => ({
  ...task,
  stages: Object.fromEntries(Object.entries(task.stages).map(([key, stage]) => [key,
    keys.includes(key) ? { ...stage, status: 'completed', completed_at: '2026-09-16T00:00:00.000Z' } : stage])),
})

export const swapDecision = (markdown, alias, token) => markdown.split('\n')
  .map((line) => (line.startsWith(`| ${alias} |`) ? line.replace(/`[a-z_]+`/, `\`${token}\``) : line))
  .join('\n')

export function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

export function approvalTask(overrides = {}) {
  const base = withCompleted(defaultTask('BCIN-9446', 'plan.md', null, { skip_confirm: true }), ['review'])
  return { ...base, ...overrides, flags: { ...base.flags, ...(overrides.flags ?? {}) }, stages: overrides.stages ?? base.stages }
}

export function persistState(runDir, task) {
  const run = defaultRun('BCIN-9446')
  writeJson(join(runDir, 'task.json'), task)
  writeJson(join(runDir, 'run.json'), run)
  return { taskPath: join(runDir, 'task.json'), runPath: join(runDir, 'run.json'), task, run }
}

// Bind the selected report fixture to real source, manifest and prose inputs.
function approvalContext() {
  const base = proseFixture()
  const sourcePlanBytes = base.sourcePlanBytes.replaceAll('Sort', `${ALIAS} Sort`)
  const parsedPlan = parseQaPlan(sourcePlanBytes)
  const step = parsedPlan.scenarios[0].steps[0]
  const coverageManifest = freezeManifest({ ...base.coverageManifest,
    checks: base.coverageManifest.checks.map((check) => ({ ...check, ...step, fixture_name: ALIAS })),
    source_scenarios: [{ id: 'scenario-01', title: parsedPlan.scenarios[0].title }],
  })
  const objectsAggregate = { standalone_files: [], strategy_objects: [
    { name: ALIAS, object_type: 'report', scenarios: [parsedPlan.scenarios[0].title] },
  ] }
  const sourcePlanSha256 = sha256Bytes(sourcePlanBytes)
  const checkpointPresentation = createCheckpointPresentation({ manifest: coverageManifest, parsedPlan, sourcePlanSha256,
    entries: base.checkpointPresentation.entries.map((entry) => ({ ...entry, text: `Open ${ALIAS} Sort; the Sort panel appears.` })),
  })
  return { ...base, coverageManifest, parsedPlan, sourcePlanBytes, sourcePlanSha256, checkpointPresentation, objectsAggregate }
}

export async function seedReviewedApproval(runDir) {
  const context = approvalContext()
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context/qa_plan_input.md'), context.sourcePlanBytes)
  writeJson(join(runDir, 'coverage_execution_manifest.json'), context.coverageManifest)
  writeJson(join(runDir, 'objects_to_create.json'), context.objectsAggregate)
  writeJson(join(runDir, 'execution_scope.json'), buildExecutionScope({
    candidates: context.coverageManifest.execution_units, sourceDigest: context.coverageManifest.content_hash,
  }))
  await initializeProgressStore(runDir, context)
  await approveProseFixture(runDir, context, {}, { stageOnly: true })
  await cp(join(runDir, '.staging/reviews/test-plan'), join(runDir, 'reviews/test-plan'), { recursive: true })
  const state = persistState(runDir, withCompleted(approvalTask(), ['test_plan', 'review']))
  const snapshot = await materializeProgressSnapshot(runDir, context)
  return { state, context, snapshot }
}
