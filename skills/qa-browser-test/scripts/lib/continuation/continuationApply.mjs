import { existsSync } from 'node:fs'
import { copyFile, mkdir, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { writeFileAtomic, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { readRunState, STATUSES } from '../../../../../lib/strategy-test/runStateStore.mjs'
import { beginStrategyTestRun as beginStrategyTestRunDefault } from '../pipeline/strategyTestBegin.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { saveState } from '../run-context/workflowState.mjs'
import { reopenForContinuation } from '../run-context/continuationState.mjs'
import { appendEvent } from '../unit-commit/eventsLogger.mjs'
import { updateObjectsManifest } from '../object-provisioning/objectsRepository.mjs'
import { undeferEntries } from '../object-provisioning/scopeDeferral.mjs'
import { renderTestObjectManifestMd } from '../object-provisioning/testObjectManifestMd.mjs'
import { scenarioIdsForExpression } from '../scenario-execution/scopeScenarioIds.mjs'
import { envIdentitySha256 } from './continuationPreconditions.mjs'

const MOVED = Object.freeze(['final_report.md', 'reverification_report.md', 'reverification_data.json'])
const COPIED = Object.freeze(['execution_scope.json', 'test_objects_manifest.json', 'task.json'])
const DECISIONS = 'test_objects_decisions.json'

function pad2(value) {
  return String(value).padStart(2, '0')
}

export async function resolveSegmentStrategyTestRun({
  runDir, featureKey, segmentIndex, beginStrategyTestRun = beginStrategyTestRunDefault,
}) {
  const kk = pad2(segmentIndex)
  const runsRoot = join(runDir, 'strategy-test', `segment-${kk}`)
  const segmentRunDir = join(runsRoot, featureKey)
  const existing = await readRunState(segmentRunDir)
  if (existing.ok && existing.state?.status === STATUSES.ACTIVE) {
    return { runDir: segmentRunDir, repoRoot: resolveRepoRoot(), reused: true }
  }
  return beginStrategyTestRun({
    runDir,
    featureKey,
    env: { ...process.env, QA_STRATEGY_TEST_RUNS_ROOT: runsRoot },
  })
}

async function archiveNamed(runDir, archiveDir, archiveKey, names, move) {
  const archived = []
  for (const name of names) {
    const from = join(runDir, name)
    if (!existsSync(from)) continue
    if (move) await rename(from, join(archiveDir, name))
    else await copyFile(from, join(archiveDir, name))
    archived.push(`continuation/segment-${archiveKey}/${name}`)
  }
  return archived
}

export async function archiveSuperseded(runDir, archiveKey) {
  const archiveDir = join(runDir, 'continuation', `segment-${archiveKey}`)
  await mkdir(archiveDir, { recursive: true })
  return [
    ...(await archiveNamed(runDir, archiveDir, archiveKey, MOVED, true)),
    ...(await archiveNamed(runDir, archiveDir, archiveKey, COPIED, false)),
  ]
}

function undeferredAliasesOf(aggregate, segment) {
  return (aggregate?.strategy_objects ?? [])
    .filter((entry) => entry?.undeferred_by?.segment === segment)
    .map((entry) => entry.name)
}

async function writeOpenedArtifacts({ runDir, manifest, decisions, persist, persistOperator, plan }) {
  await writeJsonAtomic(join(runDir, 'test_objects_manifest.json'), manifest)
  await writeJsonAtomic(join(runDir, 'execution_scope.json'), plan.scope)
  await writeFileAtomic(join(runDir, 'test_objects_manifest.md'), renderTestObjectManifestMd(manifest))
  if (persist) {
    await writeJsonAtomic(join(runDir, DECISIONS), {
      ...decisions,
      decided_by: persistOperator ? 'operator' : decisions.decided_by,
    })
  }
}

async function persistOpenedState({ runDir, context, plan, updated, begun, archived, now }) {
  const undeferredAliases = undeferredAliasesOf(updated, plan.segment.index)
  const reopened = reopenForContinuation(context.task, context.run, {
    segment: plan.segment.index,
    unionExpression: plan.scope.expression,
    expression: plan.segment.expression,
    addedIds: plan.addedIds,
    addedScenarioIds: plan.addedScenarioIds,
    undeferredAliases,
    deltaAliases: plan.deltaAliases ?? [],
    planSha256: context.recorded?.planSha256 ?? context.aggregate?.source_plan_sha256,
    envIdentitySha256: envIdentitySha256(context.recorded?.envIdentity),
    now,
    strategyTestRunDir: begun.runDir,
    previousStrategyTestRunDir: context.run.strategy_test_run_dir,
    repoRoot: begun.repoRoot,
    archived,
  })
  await saveState({
    taskPath: join(runDir, 'task.json'),
    runPath: join(runDir, 'run.json'),
    task: reopened.task,
    run: reopened.run,
  })
  await appendEvent(runDir, {
    kind: 'continuation_opened',
    stage: 'continue',
    attempt: plan.segment.index,
    id: plan.segment.request_sha256,
    segment: plan.segment.index,
    expression: plan.segment.expression,
    added_ids: plan.addedIds,
    timestamp: now,
  })
  return { ...reopened, undeferredAliases, archived, strategyTestRunDir: begun.runDir }
}

export async function applyContinuation({
  runDir, context, plan, manifest, decisions, persist = false, persistOperator = false, now,
  beginStrategyTestRun = beginStrategyTestRunDefault,
}) {
  const begun = await resolveSegmentStrategyTestRun({
    runDir,
    featureKey: context.task.run_id,
    segmentIndex: plan.segment.index,
    beginStrategyTestRun,
  })
  const archived = await archiveSuperseded(runDir, pad2(plan.segment.index - 1))
  const unionScenarioIds = scenarioIdsForExpression({
    expression: plan.scope.expression, scenarios: context.scenarios,
  })
  const updated = await updateObjectsManifest(runDir, (aggregate) => undeferEntries({
    aggregate, scenarioIds: unionScenarioIds, undeferredAt: now, segment: plan.segment.index,
  }))
  await writeOpenedArtifacts({ runDir, manifest, decisions, persist, persistOperator, plan })
  await rm(join(runDir, 'continuation', 'pending'), { recursive: true, force: true })
  return persistOpenedState({ runDir, context, plan, updated, begun, archived, now })
}
