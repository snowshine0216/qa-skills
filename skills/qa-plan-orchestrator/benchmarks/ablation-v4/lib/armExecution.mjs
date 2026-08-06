import { createHash } from 'node:crypto'
import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { buildLlmRecord } from '../../../../../lib/run-trace/events.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { TRACE_PIPELINE } from '../../../scripts/lib/workflowState/phasePipeline.mjs'
import { assertScoreReady, nextDynamicAction, recordDynamicCompletion } from './dynamicWorkflow.mjs'
import { riskIdsFromAnalysis, validateGeneratedPlan } from './planValidation.mjs'
import { buildDynamicPrompt, buildTemplateOnlyPrompt } from './prompts.mjs'
import { REQUIRED_SOURCE_FAMILIES } from './contracts.mjs'
import { buildExperimentComparison, buildObservedCoverage, scoreArm } from './scoring.mjs'
import { commitPendingDispatch, reconcilePendingDispatchBudget } from '../../lib/dispatchCommit.mjs'
import {
  CANDIDATE_PATH, CONFIG_PATH, EXPERIMENT, closeStage, json, now, openStage, outputNameFor,
  readJson, refreshReport, stageFor, traceFile, traceGate, traceStep, writeJson,
} from './runContext.mjs'

async function buildPromptFor(runDir, action) {
  const snapshot = await readJson(join(runDir, 'source_snapshot.json'))
  const outputPath = join(runDir, outputNameFor(action))
  const run = await readJson(join(runDir, 'run.json'))
  if (action === 'draft' && run.experiment.arm_id === 'template-only') {
    return { outputPath, prompt: buildTemplateOnlyPrompt({ snapshot, templatePath: join(runDir, 'qa-plan-template.md'), outputPath }) }
  }
  const artifacts = {}
  if (action !== 'analyze') artifacts.analysis = join(runDir, 'evidence_analysis.md')
  if (['review', 'refactor'].includes(action)) artifacts.draft = join(runDir, 'qa_plan_final.md')
  if (action === 'review') artifacts.validation = join(runDir, 'plan_validation.json')
  if (action === 'refactor') artifacts.review = join(runDir, 'review_findings.md')
  return { outputPath, prompt: buildDynamicPrompt({ action, snapshot, artifacts, outputPath, templatePath: join(runDir, 'qa-plan-template.md') }) }
}

async function actionForRun(runDir) {
  const run = await readJson(join(runDir, 'run.json'))
  const task = await readJson(join(runDir, 'task.json'))
  if (run.experiment.arm_id === 'template-only') return task.template_completed ? { action: 'complete' } : { action: 'draft', reason: 'single direct planner call' }
  return nextDynamicAction(task.dynamic_state)
}

export async function dispatchNext(runDir) {
  const run = await readJson(join(runDir, 'run.json'))
  const task = await readJson(join(runDir, 'task.json'))
  if (task.pending_action) return reconcilePendingDispatchBudget({ runDir, task, run, writeJson })
  const decision = await actionForRun(runDir)
  await traceStep(runDir, stageFor(decision.action) ?? 'experiment_score', `route_${decision.action}`, decision.action === 'complete' ? 'skipped' : 'ok', decision.reason)
  if (decision.action === 'complete') return decision
  const used = run.experiment.subagent_calls_used
  if (Number.isInteger(run.experiment.subagent_budget) && used >= run.experiment.subagent_budget) {
    throw new Error(`subagent budget exhausted: ${used}/${run.experiment.subagent_budget}`)
  }
  const { outputPath, prompt } = await buildPromptFor(runDir, decision.action)
  const promptPath = join(runDir, `${decision.action}.prompt.md`)
  const manifestPath = join(runDir, `${decision.action}.manifest.json`)
  await writeFile(promptPath, `${prompt}\n`, 'utf8')
  const pending = { action: decision.action, prompt_path: promptPath, output_path: outputPath, manifest_path: manifestPath, reason: decision.reason }
  await writeJson(manifestPath, { agent: 'default', ...pending })
  await openStage(runDir, stageFor(decision.action), decision.reason)
  await appendTrace(runDir, buildLlmRecord({
    stage: stageFor(decision.action), attempt: 1, timestamp: now(), callId: `${run.experiment.arm_id}:${decision.action}`,
    agentName: 'default', runtime: 'codex', lifecycle: 'dispatched', manifestPath, promptPath, outputPath,
    receiptRequired: true, receiptStatus: 'pending', reason: decision.reason,
  }))
  const committed = await commitPendingDispatch({ runDir, run, task, pending, used, writeJson })
  refreshReport(runDir)
  return committed
}

const blockingFindings = (text) => String(text).split('\n')
  .filter((line) => /^\s*(?:[-*]\s*)?BLOCKING_FINDING\b/i.test(line)).map((line) => line.trim())

export async function completeAction(runDir, action) {
  const task = await readJson(join(runDir, 'task.json'))
  const run = await readJson(join(runDir, 'run.json'))
  if (task.pending_action?.action !== action) throw new Error(`pending action is ${task.pending_action?.action ?? 'none'}, not ${action}`)
  const outputPath = task.pending_action.output_path
  const output = await readFile(outputPath, 'utf8')
  const receiptPath = join(runDir, `${action}.receipt.json`)
  await writeJson(receiptPath, { action, output_path: outputPath, observed_at: now(), status: 'completed' })
  await appendTrace(runDir, buildLlmRecord({
    stage: stageFor(action), attempt: 1, timestamp: now(), callId: `${run.experiment.arm_id}:${action}`,
    agentName: 'default', runtime: 'codex', lifecycle: 'completed', manifestPath: task.pending_action.manifest_path,
    promptPath: task.pending_action.prompt_path, outputPath, receiptRequired: true, receiptStatus: 'verified', verdict: 'completed',
  }))
  await traceFile(runDir, stageFor(action), 'out', outputPath)
  await traceFile(runDir, stageFor(action), 'out', receiptPath)
  let nextTask = { ...task, pending_action: null }
  if (run.experiment.arm_id === 'template-only') {
    const validation = validateGeneratedPlan(output)
    await writeJson(join(runDir, 'plan_validation.json'), validation)
    await traceFile(runDir, stageFor(action), 'out', join(runDir, 'plan_validation.json'))
    await traceGate(runDir, stageFor(action), 'plan_contract', validation.blocking_gaps.length === 0 ? 'pass' : 'fail', validation.blocking_gaps)
    await traceStep(runDir, stageFor(action), 'deterministic_plan_validation', validation.blocking_gaps.length === 0 ? 'ok' : 'failed', `${validation.blocking_gaps.length} structural gaps`)
    nextTask = { ...nextTask, template_completed: true, validation }
  } else {
    let dynamicState = recordDynamicCompletion(task.dynamic_state, { action, output_path: outputPath })
    if (action === 'draft' || action === 'refactor') {
      const analysis = await readFile(join(runDir, 'evidence_analysis.md'), 'utf8')
      const riskIds = riskIdsFromAnalysis(analysis)
      const validation = validateGeneratedPlan(output, { requiredRiskIds: riskIds, requireRiskIds: true })
      await writeJson(join(runDir, 'plan_validation.json'), validation)
      await traceFile(runDir, stageFor(action), 'out', join(runDir, 'plan_validation.json'))
      await traceGate(runDir, stageFor(action), 'analysis_to_plan_retention', validation.blocking_gaps.length === 0 ? 'pass' : 'fail', validation.blocking_gaps)
      await traceStep(runDir, stageFor(action), 'deterministic_plan_validation', validation.blocking_gaps.length === 0 ? 'ok' : 'failed', `${validation.retained_risk_ids.length}/${riskIds.length} analysis risk ids retained`)
      dynamicState = { ...dynamicState, validation }
      if (action === 'refactor') await copyFile(outputPath, join(runDir, 'qa_plan_final.md'))
    }
    if (action === 'review') dynamicState = { ...dynamicState, review: { blocking_findings: blockingFindings(output) } }
    nextTask = { ...nextTask, dynamic_state: dynamicState }
  }
  await closeStage(runDir, stageFor(action), `${action} output and validators observed`)
  await writeJson(join(runDir, 'task.json'), nextTask)
  refreshReport(runDir)
  return actionForRun(runDir)
}

function candidateObserved(run, validation, snapshot) {
  const calls = Number(run.experiment.subagent_calls_used) || 0
  return {
    covered_obligation_ids: [],
    traced_source_families: snapshot.families.map((family) => family.id),
    required_source_families: REQUIRED_SOURCE_FAMILIES,
    deterministic_quality: validation.deterministic_quality,
    efficiency: 1 / Math.max(1, calls),
  }
}

async function sha256(path) {
  return createHash('sha256').update(await readFile(path)).digest('hex')
}

export async function scoreRun(runDir, { goldenPath, coveragePath } = {}) {
  const run = await readJson(join(runDir, 'run.json'))
  const task = await readJson(join(runDir, 'task.json'))
  assertScoreReady({ armId: run.experiment.arm_id, task })
  const candidate = await readJson(CANDIDATE_PATH)
  const config = await readJson(CONFIG_PATH)
  const snapshot = await readJson(join(runDir, 'source_snapshot.json'))
  const plan = await readFile(join(runDir, 'qa_plan_final.md'), 'utf8')
  const commonValidation = validateGeneratedPlan(plan)
  const golden = goldenPath ? await readJson(goldenPath) : { status: 'candidate', obligations: candidate.obligations }
  if (golden.status === 'approved' && !coveragePath) throw new Error('approved scoring requires --coverage-path with explicit per-obligation adjudication')
  const coverage = coveragePath ? await readJson(coveragePath) : null
  const calls = Number(run.experiment.subagent_calls_used) || 0
  const observed = golden.status === 'approved'
    ? buildObservedCoverage({
      golden, coverage, requiredSourceFamilies: REQUIRED_SOURCE_FAMILIES,
      deterministicQuality: commonValidation.deterministic_quality, efficiency: 1 / Math.max(1, calls),
    })
    : candidateObserved(run, commonValidation, snapshot)
  const goldenSha = await sha256(goldenPath ?? CANDIDATE_PATH)
  const coverageSha = coveragePath ? await sha256(coveragePath) : null
  const isControl = run.experiment.arm_id === 'control'
  if (!isControl) await openStage(runDir, 'experiment_score', 'score or disclose candidate status')
  const score = scoreArm({ golden, observed, weights: config.weights })
  const boundScore = { arm_id: run.experiment.arm_id, ...score, golden_sha256: goldenSha, coverage_sha256: coverageSha }
  await writeJson(join(runDir, 'ablation_score.json'), boundScore)
  await writeFile(join(runDir, 'ablation_report.md'), `# ${EXPERIMENT} — ${run.experiment.arm_id}\n\nScore status: **${score.score_status}**\n\n${score.reason ?? ''}\n`, 'utf8')
  const scoreStage = isControl ? 'phase7' : 'experiment_score'
  await traceFile(runDir, scoreStage, 'out', join(runDir, 'ablation_score.json'))
  await traceFile(runDir, scoreStage, 'out', join(runDir, 'ablation_report.md'))
  await traceGate(runDir, scoreStage, 'golden_adjudication', score.score_status === 'scored' ? 'pass' : 'not_yet_evaluated')
  await traceStep(runDir, scoreStage, 'ablation_scoring', score.score_status === 'scored' ? 'ok' : 'skipped', `golden sha256 ${goldenSha}`)
  if (!isControl) {
    await closeStage(runDir, 'experiment_score', score.reason)
    await writeJson(join(runDir, 'run.json'), { ...run, finalized_at: now() })
    refreshReport(runDir)
  } else {
    refreshReport(runDir, TRACE_PIPELINE)
  }
  return boundScore
}

export async function writeExperimentComparison(manifestPath) {
  const manifest = await readJson(manifestPath)
  const scores = await Promise.all(Object.values(manifest.runs).map((runDir) => readJson(join(runDir, 'ablation_score.json'))))
  const comparison = buildExperimentComparison(scores)
  const outputDir = dirname(manifestPath)
  const comparisonJson = join(outputDir, 'comparison.json')
  const comparisonMd = join(outputDir, 'comparison.md')
  await writeJson(comparisonJson, comparison)
  const rows = comparison.arms.map((score) => `| ${score.arm_id} | ${score.score_status} | ${score.total ?? '—'} | ${score.delta_from_control ?? '—'} |`).join('\n')
  await writeFile(comparisonMd, `# ${EXPERIMENT} comparison\n\nScore status: **${comparison.score_status}**\n\nWinner: **${comparison.winner_arm_id ?? 'not determined'}**\n\n| Arm | Status | Total | Δ control |\n|---|---:|---:|---:|\n${rows}\n`, 'utf8')
  for (const runDir of Object.values(manifest.runs)) {
    const run = await readJson(join(runDir, 'run.json'))
    const isControl = run.experiment.arm_id === 'control'
    const stage = isControl ? 'phase7' : 'experiment_score'
    const localJson = join(runDir, 'experiment_comparison.json')
    const localMd = join(runDir, 'experiment_comparison.md')
    await copyFile(comparisonJson, localJson)
    await copyFile(comparisonMd, localMd)
    await traceFile(runDir, stage, 'out', localJson)
    await traceFile(runDir, stage, 'out', localMd)
    await traceGate(runDir, stage, 'comparison_integrity', comparison.score_status === 'invalid' ? 'fail' : 'pass')
    await traceStep(runDir, stage, 'aggregate_comparison', comparison.score_status === 'invalid' ? 'failed' : 'ok', `comparison status ${comparison.score_status}`)
    refreshReport(runDir, isControl ? TRACE_PIPELINE : undefined)
  }
  return comparison
}
