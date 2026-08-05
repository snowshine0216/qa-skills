import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildLlmRecord } from '../../../../../lib/run-trace/events.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import {
  buildBlindEvaluationPrompt, extractReferenceRows,
  randomizeReferences, validateDistinctSeeds, validateEvaluatorOutput,
} from './semanticEvaluation.mjs'
import {
  closeStage, failStage, now, openStage, readJson, refreshReport,
  sha256, traceFile, traceGate, writeJson,
} from './runContext.mjs'
import { nextStaticCall } from './staticWorkflow.mjs'
import { writeUsageSidecar } from './usage.mjs'
import { validatePinnedInputs } from './pinnedInputs.mjs'
import { finalizeSemanticComparison } from './evaluationFinalization.mjs'
import {
  cleanupEvaluationStaging, createEvaluationStaging, ingestEvaluationOutput,
} from './evaluationStaging.mjs'

const EVALUATORS = Object.freeze(['evaluator-1', 'evaluator-2'])
const stageFor = (evaluator) => `semantic_${evaluator.replace('-', '_')}`
const evaluatorNumber = (evaluator) => EVALUATORS.indexOf(evaluator) + 1
const EVALUATION_INPUT_PATHS = Object.freeze([
  'qa_plan_final_candidate.md', 'semantic-reference-v4-control.md',
  'semantic-evaluator-prompt-v1.md', 'semantic-evaluator-rubric-v1.md',
])

const bundleBytes = (prompt, rubric) => Buffer.concat([
  Buffer.from(`${Buffer.byteLength(prompt)}:${prompt}\n`),
  Buffer.from(`${Buffer.byteLength(rubric)}:${rubric}\n`),
])

async function evaluationInputs(runDir) {
  const [candidate, control, prompt, rubric] = await Promise.all([
    ...EVALUATION_INPUT_PATHS.map((path) => readFile(join(runDir, path), 'utf8')),
  ])
  return { candidate, control, prompt, rubric }
}

function llmRecord(run, manifest, lifecycle, usage = {}) {
  const stage = stageFor(manifest.evaluator)
  return buildLlmRecord({
    runId: run.run_key, stage, attempt: 1, timestamp: now(),
    callId: `${run.experiment.experiment_id}:${manifest.trial_id}:${manifest.evaluator}`,
    agentName: 'qa-plan-comparator', model: usage.model ?? 'unreported',
    modelSource: usage.model ? 'evaluator-output' : 'harness-default', runtime: 'codex', lifecycle,
    manifestPath: join(manifest.run_dir, manifest.manifest_path), promptPath: join(manifest.run_dir, manifest.prompt_path),
    outputPath: manifest.staging_output_path, receiptRequired: true,
    receiptStatus: lifecycle === 'dispatched' ? 'pending' : 'verified', tokens: usage.tokens,
    tokenSource: usage.tokenSource, verdict: usage.verdict, reason: 'blind 53-row semantic comparison',
  })
}

function validateEvaluatorOrder(task, evaluator) {
  const completed = task.evaluations_completed ?? []
  const expected = EVALUATORS[completed.length]
  if (expected !== evaluator) throw new Error(`expected ${expected ?? 'no further evaluator'}, received ${evaluator}`)
}

export async function prepareEvaluation(runDir, evaluator, { seed } = {}) {
  const [run, task, profile] = await Promise.all([
    readJson(join(runDir, 'run.json')), readJson(join(runDir, 'task.json')), readJson(join(runDir, 'profile.json')),
  ])
  if (task.invalid) throw new Error('trial is invalid; in-trial retry is forbidden')
  if (task.pending_action || task.pending_evaluation) throw new Error('another call is already pending')
  if (!nextStaticCall(profile, task.static_state).complete) throw new Error('generation sequence is incomplete')
  validateEvaluatorOrder(task, evaluator)
  const pinnedViolations = await validatePinnedInputs(runDir, run)
  if (pinnedViolations.length > 0) {
    await traceGate(runDir, 'experiment_finalize', 'pinned_input_identity', 'fail', pinnedViolations)
    await writeJson(join(runDir, 'task.json'), { ...task, invalid: true, failure: { evaluator, violations: pinnedViolations } })
    await refreshReport(runDir)
    throw new Error(pinnedViolations.join('; '))
  }
  const inputs = await evaluationInputs(runDir)
  const references = extractReferenceRows(inputs.control)
  if (references.length !== 53) throw new Error(`expected exactly 53 reference rows, found ${references.length}`)
  const orderSeed = seed ?? `${run.experiment.trial_id}/${evaluator}`
  if (task.evaluations_completed.length > 0) {
    const previous = await readJson(join(runDir, task.evaluations_completed[0].receipt_path))
    const seedViolations = validateDistinctSeeds([previous.randomized_order_seed, orderSeed])
    if (seedViolations.length > 0) throw new Error(seedViolations.join('; '))
  }
  const randomized = randomizeReferences(references, orderSeed)
  const prefix = `semantic-${evaluatorNumber(evaluator)}`
  const staging = await createEvaluationStaging()
  const inputPaths = EVALUATION_INPUT_PATHS.map((path) => ({ path, sha256: sha256(inputs[path === 'qa_plan_final_candidate.md' ? 'candidate' : path === 'semantic-reference-v4-control.md' ? 'control' : path === 'semantic-evaluator-prompt-v1.md' ? 'prompt' : 'rubric']) }))
  const baseManifest = {
    evaluation_manifest_schema_version: 1, evaluator, trial_id: run.experiment.trial_id,
    reference_count: references.length, reference_ids: randomized.map((row) => row.reference_id),
    randomized_order_seed: orderSeed, agent_name: 'qa-plan-comparator',
    evaluator_prompt_sha256: sha256(inputs.prompt), evaluator_rubric_sha256: sha256(inputs.rubric),
    evaluation_bundle_sha256: sha256(bundleBytes(inputs.prompt, inputs.rubric)),
    candidate_sha256: sha256(inputs.candidate), reference_sha256: sha256(inputs.control),
    input_paths: inputPaths,
    prompt_path: `${prefix}.prompt.md`, manifest_path: `${prefix}.manifest.json`, output_path: `${prefix}.output.json`,
    final_output_path: `${prefix}.output.json`, ...staging,
    usage_sidecar_path: `${prefix}.usage.json`, output_receipt_path: `${prefix}.output-receipt.json`, run_dir: runDir,
  }
  const promptText = buildBlindEvaluationPrompt({
    candidateText: inputs.candidate, references: randomized, evaluatorPrompt: inputs.prompt,
    evaluatorRubric: inputs.rubric, seed: orderSeed,
    outputPath: baseManifest.staging_output_path,
  })
  const manifest = { ...baseManifest, rendered_prompt_sha256: sha256(`${promptText}\n`) }
  await Promise.all([
    writeFile(join(runDir, manifest.prompt_path), `${promptText}\n`, 'utf8'),
    writeJson(join(runDir, manifest.manifest_path), manifest),
  ])
  const stage = stageFor(evaluator)
  await openStage(runDir, stage, `blind evaluator ${evaluatorNumber(evaluator)}/2`)
  await traceFile(runDir, stage, 'in', join(runDir, manifest.prompt_path))
  await traceFile(runDir, stage, 'in', join(runDir, manifest.manifest_path))
  await appendTrace(runDir, llmRecord(run, manifest, 'dispatched'))
  await writeJson(join(runDir, 'task.json'), { ...task, current_phase: stage, pending_evaluation: manifest })
  await refreshReport(runDir)
  return manifest
}

async function contractViolations(runDir, manifest, output, inputs) {
  const references = extractReferenceRows(inputs.control)
  const randomized = randomizeReferences(references, manifest.randomized_order_seed)
  const violations = validateEvaluatorOutput(output, randomized).violations
  if (manifest.evaluator_prompt_sha256 !== sha256(inputs.prompt)) violations.push('evaluator prompt digest mismatch')
  if (manifest.evaluator_rubric_sha256 !== sha256(inputs.rubric)) violations.push('evaluator rubric digest mismatch')
  if (manifest.evaluation_bundle_sha256 !== sha256(bundleBytes(inputs.prompt, inputs.rubric))) violations.push('evaluation bundle digest mismatch')
  if (manifest.candidate_sha256 !== sha256(inputs.candidate)) violations.push('candidate digest mismatch')
  if (manifest.reference_sha256 !== sha256(inputs.control)) violations.push('reference artifact mismatch')
  if (manifest.rendered_prompt_sha256 !== sha256(await readFile(join(runDir, manifest.prompt_path)))) violations.push('rendered evaluator prompt digest mismatch')
  return violations
}

const outputBindings = (manifest, outputSha256 = null) => ({
  staging_workspace_path: manifest.staging_workspace_path,
  staging_output_path: manifest.staging_output_path,
  final_output_path: manifest.output_path,
  staging_output_sha256: outputSha256,
  output_sha256: outputSha256,
})

async function rejectEvaluation({ runDir, run, task, manifest, usage, output, outputSha256, violations }) {
  const stage = stageFor(manifest.evaluator)
  await writeJson(join(runDir, manifest.output_receipt_path), {
    evaluation_receipt_schema_version: 1, status: 'rejected', evaluator: manifest.evaluator, violations,
    usage_sidecar_path: manifest.usage_sidecar_path, ...outputBindings(manifest, outputSha256),
  })
  if (outputSha256) await traceFile(runDir, stage, 'out', join(runDir, manifest.output_path))
  await traceFile(runDir, stage, 'out', join(runDir, manifest.usage_sidecar_path))
  await traceFile(runDir, stage, 'out', join(runDir, manifest.output_receipt_path))
  await traceGate(runDir, stage, 'evaluation_output_contract', 'fail', violations)
  await appendTrace(runDir, llmRecord(run, manifest, 'failed', {
    model: output?.metadata?.model_id, tokens: usage.classification.tokens,
    tokenSource: usage.classification.tokenSource, verdict: 'failed',
  }))
  await failStage(runDir, stage, violations.join('; '))
  await writeJson(join(runDir, 'task.json'), {
    ...task, pending_evaluation: null, invalid: true, failure: { evaluator: manifest.evaluator, violations },
  })
  await refreshReport(runDir)
}

export async function completeEvaluation(runDir, evaluator, { runtimeUsage } = {}) {
  const [run, task] = await Promise.all([readJson(join(runDir, 'run.json')), readJson(join(runDir, 'task.json'))])
  const manifest = task.pending_evaluation
  if (!manifest || manifest.evaluator !== evaluator) throw new Error(`pending evaluator mismatch: expected ${manifest?.evaluator ?? 'none'}, received ${evaluator}`)
  const inputs = await evaluationInputs(runDir)
  let ingested
  try { ingested = await ingestEvaluationOutput(runDir, manifest) } catch (error) {
    const usage = await writeUsageSidecar({ promptPath: join(runDir, manifest.prompt_path), outputPath: manifest.staging_output_path, runtimeUsage, path: join(runDir, manifest.usage_sidecar_path) })
    const violations = [`malformed evaluator output: ${error.message}`]
    await cleanupEvaluationStaging(manifest)
    await rejectEvaluation({ runDir, run, task, manifest, usage, output: null, outputSha256: null, violations })
    throw error
  }
  await cleanupEvaluationStaging(manifest)
  const outputSha256 = sha256(ingested.bytes)
  const usage = await writeUsageSidecar({ promptPath: join(runDir, manifest.prompt_path), outputPath: ingested.finalPath, runtimeUsage, path: join(runDir, manifest.usage_sidecar_path) })
  let output
  try { output = JSON.parse(ingested.bytes.toString('utf8')) } catch (error) {
    const violations = [`malformed evaluator output: ${error.message}`]
    await rejectEvaluation({ runDir, run, task, manifest, usage, output: null, outputSha256, violations })
    throw error
  }
  const violations = await contractViolations(runDir, manifest, output, inputs)
  const stage = stageFor(evaluator)
  if (violations.length > 0) {
    await rejectEvaluation({ runDir, run, task, manifest, usage, output, outputSha256, violations })
    throw new Error(violations.join('; '))
  }
  const receipt = {
    evaluation_receipt_schema_version: 1, status: 'accepted', evaluator, trial_id: manifest.trial_id,
    agent_name: output.metadata.agent_name, model_id: output.metadata.model_id, reasoning_effort: output.metadata.reasoning_effort,
    randomized_order_seed: manifest.randomized_order_seed, evaluator_prompt_sha256: manifest.evaluator_prompt_sha256,
    evaluator_rubric_sha256: manifest.evaluator_rubric_sha256, evaluation_bundle_sha256: manifest.evaluation_bundle_sha256,
    rendered_prompt_sha256: manifest.rendered_prompt_sha256,
    candidate_sha256: manifest.candidate_sha256, reference_sha256: manifest.reference_sha256,
    ...outputBindings(manifest, outputSha256), usage_sidecar_path: manifest.usage_sidecar_path,
  }
  await writeJson(join(runDir, manifest.output_receipt_path), receipt)
  for (const path of [manifest.output_path, manifest.usage_sidecar_path, manifest.output_receipt_path]) await traceFile(runDir, stage, 'out', join(runDir, path))
  await traceGate(runDir, stage, 'evaluation_output_contract', 'pass')
  await appendTrace(runDir, llmRecord(run, manifest, 'completed', { model: output.metadata.model_id, tokens: usage.classification.tokens, tokenSource: usage.classification.tokenSource, verdict: 'completed' }))
  await closeStage(runDir, stage, '53 evaluator rows, metadata, usage, and receipt verified')
  const completed = [...task.evaluations_completed, { evaluator, receipt_path: manifest.output_receipt_path }]
  const updated = { ...task, pending_evaluation: null, evaluations_completed: completed }
  await writeJson(join(runDir, 'task.json'), updated)
  if (completed.length === 2) await finalizeSemanticComparison(runDir, updated)
  await refreshReport(runDir)
  return { complete: completed.length === 2, evaluations_completed: completed.length }
}
