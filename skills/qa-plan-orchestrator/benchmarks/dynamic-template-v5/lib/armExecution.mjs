import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  buildGateRecord,
  buildIoRecord,
  buildLlmRecord,
  buildStageRecord,
  buildStepRecord,
} from '../../../../../lib/run-trace/events.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { renderCoverageBrief, validateCoverageBrief } from './analysisContract.mjs'
import { writeUsageSidecar } from './usage.mjs'
import { nextAction, recordCompletion } from './workflow.mjs'

const stageFor = (action) => ({
  analyze: 'evidence_analysis',
  draft: 'plan_generation',
  review: 'conditional_review',
  refactor: 'conditional_review',
})[action]

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))
const writeJson = (path, value) => writeFile(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8')

async function promoteAnalysis(runDir, outputText) {
  const parsed = JSON.parse(outputText)
  const validation = validateCoverageBrief(parsed)
  if (!validation.ok) throw new Error(`invalid coverage brief: ${validation.errors.join('; ')}`)
  await writeFile(join(runDir, 'coverage_brief.md'), renderCoverageBrief(validation.brief), 'utf8')
  return validation
}

function completionRecord(run, pending, action, usage, runtimeUsage) {
  return buildLlmRecord({
    runId: run.run_key,
    stage: stageFor(action),
    attempt: 1,
    timestamp: new Date().toISOString(),
    callId: `dynamic-template-v5:${action}`,
    agentName: 'default',
    model: runtimeUsage?.model ?? 'unreported',
    modelSource: runtimeUsage?.model ? 'runtime' : 'harness-default',
    runtime: 'codex',
    lifecycle: 'completed',
    manifestPath: pending.manifest_path,
    promptPath: pending.prompt_path,
    outputPath: pending.output_path,
    tokens: usage.classification.tokens,
    tokenSource: usage.classification.tokenSource,
    verdict: 'completed',
    receiptRequired: true,
    receiptStatus: 'verified',
  })
}

function traceMeta(run, action) {
  return { runId: run.run_key, stage: stageFor(action), attempt: 1 }
}

async function recordSuccessfulBoundary(runDir, { run, pending, action, usage, validation, elapsedMs }) {
  const meta = traceMeta(run, action)
  const timestamp = () => new Date().toISOString()
  const outputBytes = Buffer.byteLength(await readFile(pending.output_path, 'utf8'))
  const gate = action === 'analyze' ? {
    gate: 'coverage_brief_contract',
    verdict: validation?.ok ? 'pass' : 'fail',
    violations: validation?.errors ?? [],
  } : {
    gate: 'action_output_contract',
    verdict: 'pass',
    violations: [],
  }
  const records = [
    buildStageRecord({ ...meta, timestamp: timestamp(), lifecycle: 'open', reason: 'resuming a completed dynamic action' }),
    buildStepRecord({ ...meta, timestamp: timestamp(), name: `${action}_output_validation`, status: 'ok', durationMs: elapsedMs }),
    buildGateRecord({ ...meta, timestamp: timestamp(), ...gate }),
    buildIoRecord({ ...meta, timestamp: timestamp(), direction: 'out', path: pending.output_path, bytes: outputBytes, declared: true, present: true }),
    buildStageRecord({ ...meta, timestamp: timestamp(), lifecycle: 'close', reason: 'action output accepted' }),
  ]
  for (const record of records) await appendTrace(runDir, record)
}

async function writeRunReport(runDir, { run, action, next, usage, dynamicState }) {
  await writeJson(join(runDir, 'run_report.json'), {
    schema_version: '1.0.0',
    run_key: run.run_key,
    experiment: run.experiment,
    route: {
      completed_action: action,
      next_action: next.action,
      reason: next.reason,
      calls_used: dynamicState.calls.length,
      calls_remaining: next.calls_remaining,
    },
    usage: {
      source: usage.classification.tokenSource,
      tokens: usage.classification.tokens,
      sidecar_path: usage.path,
    },
  })
}

export async function completeAction(runDir, action, { runtimeUsage } = {}) {
  const startedAt = Date.now()
  const taskPath = join(runDir, 'task.json')
  const [run, task] = await Promise.all([
    readJson(join(runDir, 'run.json')),
    readJson(taskPath),
  ])
  const pending = task.pending_action
  if (!pending || pending.action !== action) {
    throw new Error(`pending action mismatch: expected ${pending?.action ?? 'none'}, received ${action}`)
  }

  const outputText = await readFile(pending.output_path, 'utf8')
  const usage = await writeUsageSidecar({
    promptPath: pending.prompt_path,
    outputPath: pending.output_path,
    runtimeUsage,
  })
  const validation = action === 'analyze' ? await promoteAnalysis(runDir, outputText) : task.dynamic_state.validation
  const dynamicState = recordCompletion({ ...task.dynamic_state, validation }, {
    action,
    output_path: pending.output_path,
  })

  await recordSuccessfulBoundary(runDir, {
    run,
    pending,
    action,
    usage,
    validation,
    elapsedMs: Date.now() - startedAt,
  })
  await appendTrace(runDir, completionRecord(run, pending, action, usage, runtimeUsage))
  await writeJson(taskPath, { ...task, pending_action: null, dynamic_state: dynamicState })
  const next = nextAction(dynamicState)
  await writeRunReport(runDir, { run, action, next, usage, dynamicState })
  return next
}
