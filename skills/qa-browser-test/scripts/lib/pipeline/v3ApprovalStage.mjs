// Stage 4.5 for coverage-contract v3. Approval binds directly to the frozen,
// content-addressed execution manifest; v3 deliberately has no legacy progress
// repository to snapshot or mutate.
import { rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { beginStageWithEvent, finishStageWithEvent, saveState } from '../run-context/workflowState.mjs'
import { appendSpawnEvent } from '../unit-commit/eventsLogger.mjs'
import { assertV3ManifestIntegrity } from '../coverage-contract/v3ManifestIntegrity.mjs'
import { recordGateOutcome } from '../trace/gateTrace.mjs'

const MANIFEST_FILENAME = 'coverage_execution_manifest.json'
const APPROVAL_FILENAME = 'spawn_manifest_user_approval.json'
const RESULT_FILENAME = 'user_approval_result.json'

const spawnSignal = (path) => Object.assign(new Error('spawn'), { type: 'SpawnSignal', manifestPath: path })

async function snapshotOf(runDir) {
  const path = join(runDir, MANIFEST_FILENAME)
  const manifest = assertV3ManifestIntegrity(await readJson(path, null))
  return { path, sha256: manifest.content_hash }
}

async function dispatch(state, opts, { begin }) {
  const snapshot = await snapshotOf(opts.runDir)
  const path = join(opts.runDir, APPROVAL_FILENAME)
  await writeJson(path, {
    type: 'user_plan_approval',
    test_plan_path: snapshot.path,
    snapshot_path: snapshot.path,
    snapshot_sha256: snapshot.sha256,
    iteration: state.task.user_plan_approval_iteration ?? 0,
    coverage_contract_version: 3,
  })
  if (begin) {
    const { task, run } = await beginStageWithEvent(state.task, state.run, 'user_plan_approval', { runDir: opts.runDir })
    await appendSpawnEvent(opts.runDir, {
      stage: 'user_plan_approval', subagent: 'orchestrator', attempt: 1,
      manifest_path: path, timestamp: nowIso(),
    })
    await saveState({ ...state, task, run })
  }
  throw spawnSignal(path)
}

async function complete(state, opts, snapshot) {
  const approvedTask = { ...state.task, user_plan_approved_snapshot_sha256: snapshot.sha256 }
  const { task, run } = await finishStageWithEvent(approvedTask, state.run, 'user_plan_approval', { runDir: opts.runDir })
  return { ...state, task, run }
}

async function consume(state, opts, result) {
  const snapshot = await snapshotOf(opts.runDir)
  const dispatched = await readJson(join(opts.runDir, APPROVAL_FILENAME), null)
  const approvedSha = result.snapshot_sha256 ?? dispatched?.snapshot_sha256 ?? null
  if (result.approved && approvedSha === snapshot.sha256) {
    await recordGateOutcome(opts.runDir, {
      stage: 'user_plan_approval', gate: 'user_plan_approval_snapshot', verdict: 'pass',
    })
    return complete(state, opts, snapshot)
  }
  if (result.approved) {
    await recordGateOutcome(opts.runDir, {
      stage: 'user_plan_approval', gate: 'user_plan_approval_snapshot', verdict: 'fail',
      violations: [`approved snapshot ${approvedSha ?? 'missing'} does not match current ${snapshot.sha256}`],
    })
    await rename(join(opts.runDir, RESULT_FILENAME), join(opts.runDir, `user_approval_result.stale.${snapshot.sha256.slice(0, 12)}.json`))
    return dispatch(state, opts, { begin: false })
  }
  await recordGateOutcome(opts.runDir, {
    stage: 'user_plan_approval', gate: 'user_plan_approval_snapshot', verdict: 'fail',
    violations: [String(result.feedback ?? '').trim() || 'operator rejected the execution plan'],
  })
  await unlink(join(opts.runDir, RESULT_FILENAME))
  await writeFile(join(opts.runDir, 'v3_user_feedback.md'), String(result.feedback ?? ''), 'utf8')
  const error = new Error('coverage-contract v3 approval was rejected; regenerate qa_execution_contract.json from planner feedback before resuming')
  error.code = 'V3_APPROVAL_REJECTED_REGENERATION_REQUIRED'
  throw error
}

export async function runV3ApprovalStage(state, opts) {
  if (state.task.stages.user_plan_approval.status === 'completed') return state
  if (state.task.flags?.skip_confirm || process.env.QA_BROWSER_SKIP_CONFIRM === 'true') {
    const { task: startedTask, run: startedRun } = await beginStageWithEvent(state.task, state.run, 'user_plan_approval', { runDir: opts.runDir })
    await recordGateOutcome(opts.runDir, {
      stage: 'user_plan_approval', gate: 'user_plan_approval_snapshot', verdict: 'pass',
    })
    const { task, run } = await finishStageWithEvent(startedTask, startedRun, 'user_plan_approval', { runDir: opts.runDir })
    return { ...state, task, run }
  }
  if (state.task.stages.test_plan?.status !== 'completed' || state.task.stages.review?.status !== 'completed') {
    throw new Error('coverage-contract v3 approval requires completed test_plan and review stages')
  }
  if (state.task.stages.user_plan_approval.status !== 'in_progress') return dispatch(state, opts, { begin: true })
  const result = await readJson(join(opts.runDir, RESULT_FILENAME), null)
  return result ? consume(state, opts, result) : dispatch(state, opts, { begin: false })
}
