import { randomUUID } from 'node:crypto'
import { appendFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCloseEvent, buildFailEvent, buildOpenEvent } from '../../../../../lib/cost-tracker/lifecycle.mjs'
import { buildGateRecord, buildIoRecord, buildStageRecord, buildStepRecord } from '../../../../../lib/run-trace/events.mjs'
import { generateRunReport } from '../../../../../lib/run-trace/reportIo.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { ABLATION_PIPELINE } from './pipeline.mjs'

export const BENCHMARK_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const REPO_ROOT = resolve(BENCHMARK_ROOT, '../../../..')
export const SKILL = 'qa-plan-orchestrator-ablation-v4'
export const FEATURE = 'BCIN-8194'
export const EXPERIMENT = 'qpo-ablation-v4'
export const TEMPLATE_PATH = resolve(REPO_ROOT, 'skills/qa-plan-orchestrator/templates/qa-plan-template.md')
export const CANDIDATE_PATH = resolve(REPO_ROOT, 'skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/candidates/BCIN-8194/coverage-obligations.json')
export const CONFIG_PATH = resolve(BENCHMARK_ROOT, 'config.json')

export const now = () => new Date().toISOString()
export const json = (value) => `${JSON.stringify(value, null, 2)}\n`
export const armRunId = (arm, trialId) => `ablation-v4-${arm}-${trialId}`
export const stageFor = (action) => ({ analyze: 'evidence_analysis', draft: 'plan_generation', review: 'conditional_review', refactor: 'conditional_review' })[action]
export const outputNameFor = (action) => ({ analyze: 'evidence_analysis.md', draft: 'qa_plan_final.md', review: 'review_findings.md', refactor: 'qa_plan_refactored.md' })[action]

export async function writeJson(path, value) {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, json(value), 'utf8')
}

export async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'))
}

async function appendCost(runDir, record) {
  await appendFile(resolve(runDir, 'cost_events.jsonl'), `${JSON.stringify(record)}\n`, 'utf8')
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

export async function recordRunFailure(runDir, error) {
  const task = await readJson(resolve(runDir, 'task.json')).catch(() => ({}))
  const stage = task.pending_action ? stageFor(task.pending_action.action) : (task.current_phase ?? 'experiment_prepare')
  const message = error instanceof Error ? error.message : String(error)
  const timestamp = now()
  await appendCost(runDir, buildFailEvent({ stage, attempt: 1, timestamp, error: message }))
  await appendTrace(runDir, buildStageRecord({ stage, attempt: 1, timestamp, lifecycle: 'fail', error: message, reason: 'ablation command failed' }))
}

export async function traceStep(runDir, stage, name, status, reason) {
  await appendTrace(runDir, buildStepRecord({ stage, attempt: 1, timestamp: now(), name, status, reason, durationMs: 0 }))
}

export async function traceFile(runDir, stage, direction, path) {
  const info = await stat(path)
  await appendTrace(runDir, buildIoRecord({ stage, attempt: 1, timestamp: now(), direction, path, bytes: info.size, declared: true, present: true }))
}

export async function traceGate(runDir, stage, gate, verdict, violations = []) {
  await appendTrace(runDir, buildGateRecord({ stage, attempt: 1, timestamp: now(), gate, verdict, violations }))
}

export function experimentMetadata(arm, trialId, snapshotSha) {
  const budgets = { control: null, 'template-only': 1, 'dynamic-lt5': 4 }
  const workflows = { control: 'qpo-current', 'template-only': 'template-direct-v1', 'dynamic-lt5': 'adaptive-gated-v1' }
  return {
    experiment_id: EXPERIMENT, arm_id: arm, trial_id: trialId,
    source_snapshot_sha256: snapshotSha, workflow_id: workflows[arm],
    subagent_budget: budgets[arm], subagent_calls_used: 0,
  }
}

export function initialRun(arm, trialId, snapshotSha) {
  return {
    run_key: randomUUID(), started_at: now(), finalized_at: null, version_at_start: null,
    flags: ['--ablation-v4'], experiment: experimentMetadata(arm, trialId, snapshotSha),
  }
}

export function refreshReport(runDir, pipeline = ABLATION_PIPELINE) {
  return generateRunReport({ runDir, pipeline })
}
