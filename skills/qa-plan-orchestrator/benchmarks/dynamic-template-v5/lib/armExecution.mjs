import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildGateRecord, buildIoRecord, buildLlmRecord, buildStepRecord } from '../../../../../lib/run-trace/events.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { renderCoverageBrief, validateCoverageBrief } from './analysisContract.mjs'
import { coverageLenses } from './coverageLenses.mjs'
import { validateDynamicPlan } from './planContract.mjs'
import { buildAnalyzePrompt, buildDraftPrompt, buildRefactorPrompt, buildReviewPrompt } from './prompts.mjs'
import {
  closeStage, now, openStage, outputNameFor, refreshReport, stageFor,
} from './runContext.mjs'
import { writeUsageSidecar } from './usage.mjs'
import { nextAction, recordCompletion } from './workflow.mjs'
import { commitPendingDispatch, reconcilePendingDispatchBudget } from '../../lib/dispatchCommit.mjs'

const REQUIRED_FAMILIES = Object.freeze(['jira', 'confluence', 'github', 'figma', 'wiki', 'xf'])
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))
const writeJson = (path, value) => writeFile(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8')

async function buildPrompt(runDir, action, run) {
  const snapshot = await readJson(join(runDir, 'source_snapshot.json'))
  const featureId = snapshot.feature_id || 'BCIN-8194'
  const outputPath = join(runDir, outputNameFor(action))
  const common = {
    briefPath: join(runDir, 'coverage_brief.json'),
    planPath: join(runDir, 'qa_plan_final.md'),
    validationPath: join(runDir, 'plan_validation.json'),
    outputPath,
    featureId,
  }
  if (action === 'analyze') {
    return {
      outputPath,
      prompt: buildAnalyzePrompt({
        snapshot,
        lensRegistry: coverageLenses(),
        outputJsonPath: outputPath,
        outputMarkdownPath: join(runDir, 'coverage_brief.md'),
        featureId,
      }),
    }
  }
  if (action === 'draft') {
    return {
      outputPath,
      prompt: buildDraftPrompt({
        snapshot,
        briefPath: common.briefPath,
        templatePath: join(runDir, 'qa-plan-coverage-boilerplate.md'),
        templateSha256: run.experiment.template_sha256,
        outputPath,
        featureId,
      }),
    }
  }
  if (action === 'review') return { outputPath, prompt: buildReviewPrompt(common) }
  return {
    outputPath,
    prompt: buildRefactorPrompt({
      ...common,
      reviewPath: join(runDir, 'review_findings.md'),
    }),
  }
}

function llmRecord(run, pending, action, lifecycle, extra = {}) {
  return buildLlmRecord({
    runId: run.run_key,
    stage: stageFor(action),
    attempt: 1,
    timestamp: now(),
    callId: `dynamic-template-v5:${action}`,
    agentName: 'default',
    model: extra.model ?? 'unreported',
    modelSource: extra.model ? 'runtime' : 'harness-default',
    runtime: 'codex',
    lifecycle,
    manifestPath: pending.manifest_path,
    promptPath: pending.prompt_path,
    outputPath: pending.output_path,
    receiptRequired: true,
    receiptStatus: lifecycle === 'dispatched' ? 'pending' : 'verified',
    reason: pending.reason,
    ...extra,
  })
}

export async function dispatchNext(runDir) {
  const [run, task] = await Promise.all([
    readJson(join(runDir, 'run.json')),
    readJson(join(runDir, 'task.json')),
  ])
  if (task.pending_action) return reconcilePendingDispatchBudget({ runDir, task, run, writeJson })
  const decision = nextAction(task.dynamic_state)
  if (decision.action === 'complete') return decision
  const used = Number(run.experiment.subagent_calls_used) || 0
  if (used >= run.experiment.subagent_budget) throw new Error(`subagent budget exhausted: ${used}/${run.experiment.subagent_budget}`)
  const { outputPath, prompt } = await buildPrompt(runDir, decision.action, run)
  const promptPath = join(runDir, `${decision.action}.prompt.md`)
  const manifestPath = join(runDir, `${decision.action}.manifest.json`)
  const pending = {
    action: decision.action,
    prompt_path: promptPath,
    output_path: outputPath,
    manifest_path: manifestPath,
    reason: decision.reason,
  }
  await writeFile(promptPath, `${prompt}\n`, 'utf8')
  await writeJson(manifestPath, { schema_version: '1.0.0', agent: 'default', ...pending })
  await openStage(runDir, stageFor(decision.action), decision.reason)
  await appendTrace(runDir, llmRecord(run, pending, decision.action, 'dispatched'))
  const committed = await commitPendingDispatch({ runDir, run, task, pending, used, writeJson })
  await refreshReport(runDir)
  return committed
}

async function promoteAnalysis(runDir, outputText) {
  const parsed = JSON.parse(outputText)
  const snapshot = await readJson(join(runDir, 'source_snapshot.json')).catch(() => ({}))
  const validation = validateCoverageBrief(parsed, { expectedFeatureId: snapshot.feature_id || 'BCIN-8194' })
  if (!validation.ok) throw new Error(`invalid coverage brief: ${validation.errors.join('; ')}`)
  await writeFile(join(runDir, 'coverage_brief.md'), renderCoverageBrief(validation.brief), 'utf8')
  return { coverageValidation: validation, statePatch: {} }
}

async function validatePlanOutput(runDir, outputText, run, action) {
  const brief = await readJson(join(runDir, 'coverage_brief.json'))
  const snapshot = await readJson(join(runDir, 'source_snapshot.json')).catch(() => ({}))
  const validation = validateDynamicPlan(outputText, {
    brief,
    requiredFamilies: REQUIRED_FAMILIES,
    templateSha256: run.experiment.template_sha256,
    featureId: snapshot.feature_id || 'BCIN-8194',
  })
  await writeJson(join(runDir, 'plan_validation.json'), validation)
  if (action === 'refactor') await copyFile(join(runDir, 'qa_plan_refactored.md'), join(runDir, 'qa_plan_final.md'))
  return { planValidation: validation, statePatch: { validation } }
}

const reviewFindings = (text) => String(text).split('\n')
  .filter((line) => /^\s*(?:[-*]\s*)?BLOCKING_FINDING\b/i.test(line))
  .map((line) => line.trim())

async function evaluateOutput(runDir, action, outputText, run) {
  if (action === 'analyze') return promoteAnalysis(runDir, outputText)
  if (action === 'draft' || action === 'refactor') return validatePlanOutput(runDir, outputText, run, action)
  return { statePatch: { review: { blocking_findings: reviewFindings(outputText) } } }
}

function gateFor(action, evaluation) {
  if (action === 'analyze') {
    return { gate: 'coverage_brief_contract', verdict: evaluation.coverageValidation.ok ? 'pass' : 'fail', violations: evaluation.coverageValidation.errors }
  }
  if (action === 'draft' || action === 'refactor') {
    const gaps = evaluation.planValidation.blocking_gaps
    return { gate: 'dynamic_plan_contract', verdict: gaps.length === 0 ? 'pass' : 'fail', violations: gaps }
  }
  return { gate: 'conditional_review_findings', verdict: 'pass', violations: [] }
}

async function recordSuccessfulBoundary(runDir, { run, pending, action, usage, evaluation, elapsedMs }) {
  const meta = { runId: run.run_key, stage: stageFor(action), attempt: 1 }
  const gate = gateFor(action, evaluation)
  const outputBytes = Buffer.byteLength(await readFile(pending.output_path, 'utf8'))
  const records = [
    buildStepRecord({ ...meta, timestamp: now(), name: `${action}_output_validation`, status: gate.verdict === 'pass' ? 'ok' : 'failed', reason: `${gate.violations.length} blocking gaps`, durationMs: elapsedMs }),
    buildGateRecord({ ...meta, timestamp: now(), ...gate }),
    buildIoRecord({ ...meta, timestamp: now(), direction: 'out', path: pending.output_path, bytes: outputBytes, declared: true, present: true }),
  ]
  if (usage.path) {
    const bytes = Buffer.byteLength(await readFile(usage.path, 'utf8'))
    records.push(buildIoRecord({ ...meta, timestamp: now(), direction: 'out', path: usage.path, bytes, declared: true, present: true }))
  }
  for (const record of records) await appendTrace(runDir, record)
}

export async function completeAction(runDir, action, { runtimeUsage } = {}) {
  const startedAt = Date.now()
  const taskPath = join(runDir, 'task.json')
  const [run, task] = await Promise.all([readJson(join(runDir, 'run.json')), readJson(taskPath)])
  const pending = task.pending_action
  if (!pending || pending.action !== action) throw new Error(`pending action mismatch: expected ${pending?.action ?? 'none'}, received ${action}`)
  const outputText = await readFile(pending.output_path, 'utf8')
  const usage = await writeUsageSidecar({ promptPath: pending.prompt_path, outputPath: pending.output_path, runtimeUsage })
  const evaluation = await evaluateOutput(runDir, action, outputText, run)
  const stateBeforeCompletion = { ...task.dynamic_state, ...evaluation.statePatch }
  const dynamicState = recordCompletion(stateBeforeCompletion, { action, output_path: pending.output_path })
  await recordSuccessfulBoundary(runDir, { run, pending, action, usage, evaluation, elapsedMs: Date.now() - startedAt })
  await appendTrace(runDir, llmRecord(run, pending, action, 'completed', {
    model: runtimeUsage?.model,
    tokens: usage.classification.tokens,
    tokenSource: usage.classification.tokenSource,
    verdict: 'completed',
  }))
  await closeStage(runDir, stageFor(action), `${action} output and validators observed`)
  await writeJson(taskPath, { ...task, pending_action: null, dynamic_state: dynamicState })
  const next = nextAction(dynamicState)
  await appendTrace(runDir, buildStepRecord({
    runId: run.run_key,
    stage: stageFor(action),
    attempt: 1,
    timestamp: now(),
    name: `route_${next.action}`,
    status: next.action === 'complete' ? 'skipped' : 'ok',
    reason: next.reason,
    durationMs: 0,
  }))
  await refreshReport(runDir)
  return next
}
