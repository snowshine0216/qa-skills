import { createHash } from 'node:crypto'
import { access, copyFile, cp, mkdir, mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { runDirFor } from '../../../../../lib/run-trace/layout.mjs'
import { buildSourceSnapshot, validateSnapshot } from '../../ablation-v4/lib/sourceSnapshot.mjs'
import {
  EXPERIMENT, FEATURE, SKILL, TEMPLATE_PATH, closeStage, experimentMetadata, initialRun, openStage, refreshReport,
  runIdFor, traceFile, traceGate, traceStep, writeJson,
} from './runContext.mjs'

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')

async function exists(path) {
  try { await access(path); return true } catch { return false }
}

async function freezeSnapshot(sourceRunDir, featureId = FEATURE, requiredFamilies) {
  const temp = await mkdtemp(join(tmpdir(), 'qpo-v5-snapshot-'))
  const snapshot = await buildSourceSnapshot({ sourceRunDir, outputDir: temp, featureId, requiredFamilies })
  await validateSnapshot(snapshot, temp, { requiredFamilies })
  return { temp, snapshot }
}

async function initializeRun({ mainRoot, experimentDir, snapshot, trialId, templateSha, featureId = FEATURE }) {
  const runDir = runDirFor(mainRoot, SKILL, featureId, runIdFor(trialId))
  if (await exists(runDir)) throw new Error(`trial already exists: ${trialId}`)
  await mkdir(dirname(runDir), { recursive: true })
  await mkdir(runDir, { recursive: false })
  await cp(join(experimentDir, 'sources'), join(runDir, 'sources'), { recursive: true })
  await copyFile(join(experimentDir, 'source_snapshot.json'), join(runDir, 'source_snapshot.json'))
  await copyFile(TEMPLATE_PATH, join(runDir, 'qa-plan-coverage-boilerplate.md'))
  await writeJson(join(runDir, 'run.json'), initialRun(trialId, snapshot.sha256, templateSha))
  await writeJson(join(runDir, 'task.json'), {
    current_phase: 'experiment_prepare',
    pending_action: null,
    dynamic_state: { calls: [], validation: null, review: null, max_calls: 4 },
  })
  await openStage(runDir, 'experiment_prepare', 'bind the pinned six-family evidence and coverage boilerplate')
  await traceFile(runDir, 'experiment_prepare', 'in', join(runDir, 'source_snapshot.json'))
  await traceFile(runDir, 'experiment_prepare', 'in', join(runDir, 'qa-plan-coverage-boilerplate.md'))
  for (const file of snapshot.files) await traceFile(runDir, 'experiment_prepare', 'in', join(runDir, 'sources', file.path))
  await traceGate(runDir, 'experiment_prepare', 'six_source_families', 'pass')
  await traceGate(runDir, 'experiment_prepare', 'source_and_template_identity', 'pass')
  await traceStep(runDir, 'experiment_prepare', 'frozen_inputs_bound', 'ok', `${snapshot.sha256}; ${templateSha}`)
  await closeStage(runDir, 'experiment_prepare', 'frozen inputs ready')
  await refreshReport(runDir)
  return runDir
}

async function readJsonIfPresent(path) {
  let text
  try {
    text = await readFile(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return {}
    throw error
  }
  return JSON.parse(text)
}

function mergedLiveTask(task) {
  return {
    ...task,
    pending_action: task.pending_action ?? null,
    dynamic_state: {
      calls: [], validation: null, review: null, max_calls: 4, ...task.dynamic_state,
    },
  }
}

function mergedLiveRun(run, trialId, sourceSha, templateSha) {
  const experiment = {
    ...experimentMetadata(trialId, sourceSha, templateSha),
    ...run.experiment,
    source_snapshot_sha256: sourceSha,
    template_sha256: templateSha,
    subagent_budget: run.experiment?.subagent_budget ?? 4,
    subagent_calls_used: run.experiment?.subagent_calls_used ?? 0,
  }
  return { ...run, experiment }
}

async function bindIntoExistingRun({ runDir, snapshot, temp, templateSha, trialId, featureId }) {
  await cp(join(temp, 'sources'), join(runDir, 'sources'), { recursive: true })
  await copyFile(join(temp, 'source_snapshot.json'), join(runDir, 'source_snapshot.json'))
  await copyFile(TEMPLATE_PATH, join(runDir, 'qa-plan-coverage-boilerplate.md'))
  const task = await readJsonIfPresent(join(runDir, 'task.json'))
  const run = await readJsonIfPresent(join(runDir, 'run.json'))
  await writeJson(join(runDir, 'task.json'), mergedLiveTask(task))
  await writeJson(join(runDir, 'run.json'), mergedLiveRun(run, trialId, snapshot.sha256, templateSha))
  return {
    experiment_id: EXPERIMENT,
    workflow_id: 'adaptive-coverage-boilerplate-v2',
    trial_id: trialId,
    source_snapshot_sha256: snapshot.sha256,
    template_sha256: templateSha,
    source_run_dir: runDir,
    run_dir: runDir,
    feature_id: featureId,
  }
}

export async function prepareExperiment({
  mainRoot,
  sourceRunDir,
  trialId = 'v5-pilot-1',
  expectedSourceSha = '494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0',
  expectedTemplateSha = '7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2',
  featureId = FEATURE,
  existingRunDir,
  requiredFamilies,
} = {}) {
  const templateSha = digest(await readFile(TEMPLATE_PATH))
  if (templateSha !== expectedTemplateSha) {
    throw new Error(`template digest mismatch: expected ${expectedTemplateSha}, got ${templateSha}`)
  }
  if (existingRunDir) {
    const { temp, snapshot } = await freezeSnapshot(sourceRunDir ?? existingRunDir, featureId, requiredFamilies)
    return bindIntoExistingRun({ runDir: existingRunDir, snapshot, temp, templateSha, trialId, featureId })
  }
  const experimentDir = join(mainRoot, 'output', SKILL, featureId, 'experiments', EXPERIMENT, trialId)
  const runDir = runDirFor(mainRoot, SKILL, featureId, runIdFor(trialId))
  if (await exists(experimentDir) || await exists(runDir)) throw new Error(`trial already exists: ${trialId}`)
  const { temp, snapshot } = await freezeSnapshot(sourceRunDir, featureId, requiredFamilies)
  if (snapshot.sha256 !== expectedSourceSha) throw new Error(`source snapshot digest mismatch: expected ${expectedSourceSha}, got ${snapshot.sha256}`)
  await mkdir(dirname(experimentDir), { recursive: true })
  await cp(temp, experimentDir, { recursive: true, errorOnExist: true, force: false })
  const initializedRunDir = await initializeRun({ mainRoot, experimentDir, snapshot, trialId, templateSha, featureId })
  const manifest = {
    experiment_id: EXPERIMENT,
    workflow_id: 'adaptive-coverage-boilerplate-v2',
    trial_id: trialId,
    source_snapshot_sha256: snapshot.sha256,
    template_sha256: templateSha,
    source_run_dir: sourceRunDir,
    run_dir: initializedRunDir,
  }
  await writeJson(join(experimentDir, 'experiment_manifest.json'), manifest)
  return manifest
}
