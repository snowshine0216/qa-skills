import { randomUUID } from 'node:crypto'
import { appendFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCloseEvent, buildFailEvent, buildOpenEvent } from '../../../../../lib/cost-tracker/lifecycle.mjs'
import { buildGateRecord, buildIoRecord, buildStageRecord, buildStepRecord } from '../../../../../lib/run-trace/events.mjs'
import { generateRunReport } from '../../../../../lib/run-trace/reportIo.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { V5_PIPELINE } from './pipeline.mjs'

export const BENCHMARK_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const REPO_ROOT = resolve(BENCHMARK_ROOT, '../../../..')
export const SKILL = 'qa-plan-orchestrator-dynamic-template-v5'
export const FEATURE = 'BCIN-8194'
export const EXPERIMENT = 'qpo-dynamic-boilerplate-v5'
export const WORKFLOW = 'adaptive-coverage-boilerplate-v2'
export const TEMPLATE_PATH = resolve(BENCHMARK_ROOT, 'templates/qa-plan-coverage-boilerplate.md')
export const CONFIG_PATH = resolve(BENCHMARK_ROOT, 'config.json')

export const now = () => new Date().toISOString()
export const json = (value) => `${JSON.stringify(value, null, 2)}\n`
export const runIdFor = (trialId) => `dynamic-template-v5-${trialId}`
export const stageFor = (action) => ({ analyze: 'evidence_analysis', draft: 'plan_generation', review: 'conditional_review', refactor: 'conditional_review' })[action]
export const outputNameFor = (action) => ({ analyze: 'coverage_brief.json', draft: 'qa_plan_final.md', review: 'review_findings.md', refactor: 'qa_plan_refactored.md' })[action]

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
  await appendTrace(runDir, buildStageRecord({ stage, attempt: 1, timestamp, lifecycle: 'fail', error: message, reason: 'v5 benchmark command failed' }))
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

export function experimentMetadata(trialId, sourceSha, templateSha) {
  return {
    experiment_id: EXPERIMENT,
    arm_id: 'dynamic-template-v5',
    trial_id: trialId,
    workflow_id: WORKFLOW,
    source_snapshot_sha256: sourceSha,
    template_sha256: templateSha,
    subagent_budget: 4,
    subagent_calls_used: 0,
  }
}

export function initialRun(trialId, sourceSha, templateSha) {
  return {
    run_key: randomUUID(),
    started_at: now(),
    finalized_at: null,
    version_at_start: null,
    flags: ['--dynamic-template-v5'],
    experiment: experimentMetadata(trialId, sourceSha, templateSha),
  }
}

export function refreshReport(runDir) {
  return generateRunReport({ runDir, pipeline: V5_PIPELINE })
}
