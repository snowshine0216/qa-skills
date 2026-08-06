import { randomUUID, createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { appendFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCloseEvent, buildFailEvent, buildOpenEvent } from '../../../../../lib/cost-tracker/lifecycle.mjs'
import { buildGateRecord, buildIoRecord, buildStageRecord, buildStepRecord } from '../../../../../lib/run-trace/events.mjs'
import { generateRunReport } from '../../../../../lib/run-trace/reportIo.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { pipelineForProfile } from './pipeline.mjs'
import { PINNED_INPUTS_FILE } from './pinnedInputs.mjs'
import { initialWorkflowState } from './staticWorkflow.mjs'

export const BENCHMARK_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const SKILL = 'qa-plan-orchestrator-static-streamlined-v6'
export const FEATURE = 'BCIN-8194'
export const EXPERIMENT = 'qpo-static-streamlined-v6'
export const now = () => new Date().toISOString()
export const json = (value) => `${JSON.stringify(value, null, 2)}\n`
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

export async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'))
}

export async function writeJson(path, value) {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, json(value), 'utf8')
}

const gitSha = () => {
  try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: BENCHMARK_ROOT, encoding: 'utf8' }).trim() } catch { return null }
}

const experimentMetadata = (manifest, profile, pinnedInputsSha256) => ({
  experiment_id: EXPERIMENT,
  arm_id: profile.profile_id,
  trial_id: manifest.trial_id,
  workflow_id: 'static-profile-ladder-v1',
  profile_id: profile.profile_id,
  profile_revision: profile.profile_revision,
  cohort_generation: profile.cohort_generation,
  profile_sha256: profile.profile_sha256,
  source_snapshot_sha256: profile.source_snapshot_sha256,
  template_sha256: profile.template_sha256,
  matrix_registry_sha256: profile.matrix_registry_sha256,
  prompt_bundle_sha256: profile.prompt_bundle_sha256,
  pinned_inputs_sha256: pinnedInputsSha256,
  subagent_budget: profile.call_budget,
  subagent_calls_used: 0,
})

export async function initializePreparedRun(manifest) {
  const runDir = manifest.run_dir
  const [profile, pinnedInputs] = await Promise.all([
    readJson(join(runDir, 'profile.json')), readFile(join(runDir, PINNED_INPUTS_FILE)),
  ])
  await Promise.all([
    writeJson(join(runDir, 'run.json'), {
      run_key: randomUUID(), started_at: now(), finalized_at: null, git_sha: gitSha(),
      flags: ['--static-streamlined-v6'], experiment: experimentMetadata(manifest, profile, sha256(pinnedInputs)),
    }),
    writeJson(join(runDir, 'task.json'), {
      current_phase: 'experiment_prepare', pending_action: null, pending_evaluation: null,
      static_state: initialWorkflowState(profile), evaluations_completed: [], invalid: false,
    }),
  ])
  await openStage(runDir, 'experiment_prepare', 'bind immutable profile, source, template, prompt, and matrix identities')
  for (const name of ['profile.json', 'profile.sha256', PINNED_INPUTS_FILE, 'source_snapshot.json', 'qa-plan-coverage-boilerplate.md', 'matrix-registry-v1.json', 'matrix_inventory.json', 'prompts.json', 'semantic-evaluator-prompt-v1.md', 'semantic-evaluator-rubric-v1.md', 'semantic-reference-v4-control.md']) {
    await traceFile(runDir, 'experiment_prepare', 'in', join(runDir, name))
  }
  await traceGate(runDir, 'experiment_prepare', 'static_identity', 'pass')
  await closeStage(runDir, 'experiment_prepare', 'static identities and inventory bound')
  await refreshReport(runDir)
  return manifest
}

async function appendCost(runDir, record) {
  await appendFile(join(runDir, 'cost_events.jsonl'), `${JSON.stringify(record)}\n`, 'utf8')
}

export async function openStage(runDir, stage, reason) {
  const timestamp = now()
  await appendCost(runDir, buildOpenEvent({ stage, attempt: 1, timestamp }))
  await appendTrace(runDir, buildStageRecord({ stage, attempt: 1, timestamp, lifecycle: 'open', reason }))
}

export async function closeStage(runDir, stage, reason) {
  const timestamp = now()
  await appendTrace(runDir, buildStageRecord({ stage, attempt: 1, timestamp, lifecycle: 'close', reason }))
  await appendCost(runDir, buildCloseEvent({ stage, attempt: 1, timestamp }))
}

export async function failStage(runDir, stage, error) {
  const message = error instanceof Error ? error.message : String(error)
  const timestamp = now()
  await appendTrace(runDir, buildStageRecord({ stage, attempt: 1, timestamp, lifecycle: 'fail', error: message, reason: 'trial invalidated; no in-trial retry' }))
  await appendCost(runDir, buildFailEvent({ stage, attempt: 1, timestamp, error: message }))
}

export async function traceFile(runDir, stage, direction, path) {
  const info = await stat(path)
  const bytes = await readFile(path)
  await appendTrace(runDir, buildIoRecord({ stage, attempt: 1, timestamp: now(), direction, path, bytes: info.size, sha256: sha256(bytes), declared: true, present: true }))
}

export async function traceGate(runDir, stage, gate, verdict, violations = []) {
  await appendTrace(runDir, buildGateRecord({ stage, attempt: 1, timestamp: now(), gate, verdict, violations }))
}

export async function traceStep(runDir, stage, name, status, reason) {
  await appendTrace(runDir, buildStepRecord({ stage, attempt: 1, timestamp: now(), name, status, reason, durationMs: 0 }))
}

export async function refreshReport(runDir) {
  const profile = await readJson(join(runDir, 'profile.json'))
  return generateRunReport({ runDir, pipeline: pipelineForProfile(profile.profile_id) })
}

export async function recordRunFailure(runDir, error) {
  const task = await readJson(join(runDir, 'task.json')).catch(() => ({}))
  const stage = task.pending_action?.responsibility ?? (task.pending_evaluation ? `semantic_${task.pending_evaluation.evaluator.replace('-', '_')}` : task.current_phase ?? 'experiment_prepare')
  await failStage(runDir, stage, error)
  await refreshReport(runDir)
}
