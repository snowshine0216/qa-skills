import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { validateOutputSet, validateRunArtifacts } from './artifactContracts.mjs'
import { validateFinalPlan } from './planValidation.mjs'
import { validateManifestIdentity, validateManifestInputs } from './manifestContract.mjs'
import { validateProfile } from './profileContract.mjs'
import { readJson, refreshReport, writeJson } from './runContext.mjs'
import { scoreAnalyst } from './scoring.mjs'
import { validateDistinctSeeds } from './semanticEvaluation.mjs'
import { validateStaticWorkflow } from './staticWorkflow.mjs'

const exists = async (path) => { try { await access(path); return true } catch { return false } }
const traceRows = async (runDir) => {
  try { return (await readFile(join(runDir, 'trace.jsonl'), 'utf8')).split('\n').filter(Boolean).map(JSON.parse) } catch { return [] }
}

async function outputsFor(runDir, manifest) {
  return Object.fromEntries(await Promise.all(manifest.output_paths.map(async (path) => {
    const text = await readFile(join(runDir, path), 'utf8')
    return [path, path.endsWith('.json') ? JSON.parse(text) : text]
  })))
}

async function generationContract(runDir, profile, task, trialId) {
  const violations = []
  for (const [index, completion] of task.static_state.completed_calls.entries()) {
    const manifest = await readJson(join(runDir, completion.manifest_path)).catch(() => null)
    const receipt = await readJson(join(runDir, completion.receipt_path)).catch(() => null)
    if (!manifest) { violations.push(`missing call manifest at sequence index ${index}`); continue }
    if (manifest.sequence_index !== index || manifest.responsibility !== profile.call_sequence[index]) violations.push(`call order mismatch at sequence index ${index}`)
    const identityViolations = validateManifestIdentity(profile, trialId, manifest, index, profile.call_sequence[index])
    if (identityViolations.length > 0) violations.push(`call identity mismatch at sequence index ${index}`)
    violations.push(...(await validateManifestInputs(runDir, manifest)).map((row) => `${manifest.responsibility}: ${row}`))
    let outputs
    try { outputs = await outputsFor(runDir, manifest) } catch { violations.push(`missing output for ${manifest.responsibility}`); continue }
    violations.push(...validateOutputSet(manifest, outputs).map((row) => `${manifest.responsibility}: ${row}`))
    if (receipt?.status !== 'accepted') violations.push(`missing accepted output receipt: ${manifest.responsibility}`)
    for (const path of manifest.usage_sidecar_paths ?? []) if (!await exists(join(runDir, path))) violations.push(`missing usage sidecar: ${manifest.responsibility}`)
  }
  return violations
}

async function evaluationContract(runDir, task) {
  const violations = []
  const receipts = []
  for (const [index, completion] of (task.evaluations_completed ?? []).entries()) {
    const expected = `evaluator-${index + 1}`
    if (completion.evaluator !== expected) violations.push(`evaluation order mismatch: expected ${expected}`)
    const receipt = await readJson(join(runDir, completion.receipt_path)).catch(() => null)
    if (receipt?.status !== 'accepted') { violations.push(`missing accepted evaluation receipt: ${expected}`); continue }
    receipts.push(receipt)
    const manifest = await readJson(join(runDir, `semantic-${index + 1}.manifest.json`)).catch(() => null)
    for (const field of ['agent_name', 'model_id', 'reasoning_effort', 'randomized_order_seed', 'evaluator_prompt_sha256', 'evaluator_rubric_sha256', 'evaluation_bundle_sha256', 'candidate_sha256', 'reference_sha256']) {
      if (!receipt[field]) violations.push(`${expected} receipt is missing ${field}`)
    }
    for (const field of ['randomized_order_seed', 'evaluator_prompt_sha256', 'evaluator_rubric_sha256', 'evaluation_bundle_sha256', 'candidate_sha256', 'reference_sha256']) {
      if (manifest?.[field] !== receipt[field]) violations.push(`${expected} receipt ${field} mismatch`)
    }
    if (!await exists(join(runDir, receipt.usage_sidecar_path ?? ''))) violations.push(`${expected} usage sidecar is missing`)
  }
  violations.push(...validateDistinctSeeds(receipts.map((receipt) => receipt.randomized_order_seed)))
  if (new Set(receipts.map((receipt) => receipt.evaluation_bundle_sha256)).size > 1) violations.push('evaluation bundle identity mismatch')
  return violations
}

async function sourcePaths(runDir) {
  const snapshot = await readJson(join(runDir, 'source_snapshot.json'))
  return new Set(snapshot.files.map((file) => `sources/${file.path}`))
}

async function auditPackage(runDir, profileId) {
  if (profileId !== 'static-s6') return (await readJson(join(runDir, 'audit_package.json'))).responsibilities
  const [coverage, checkpoint] = await Promise.all([
    readJson(join(runDir, 'coverage_xf_audit.json')), readJson(join(runDir, 'checkpoint_quality_audit.json')),
  ])
  return { ...coverage.responsibilities, ...checkpoint.responsibilities }
}

async function qualityResult(runDir, profile, receiptComplete) {
  const [spine, ledger, matrixInventory, matrixCoverage, finalText, audits, resolutions, finalValidation] = await Promise.all([
    readJson(join(runDir, 'coverage_spine.json')), readJson(join(runDir, 'coverage_ledger.json')),
    readJson(join(runDir, 'matrix_inventory.json')), readJson(join(runDir, 'matrix_coverage.json')),
    readFile(join(runDir, 'qa_plan_final_candidate.md'), 'utf8'), auditPackage(runDir, profile.profile_id),
    readJson(join(runDir, 'finding_resolutions.json')), readJson(join(runDir, 'final_validation.json')),
  ])
  const plan = validateFinalPlan(finalText, { templateSha256: profile.template_sha256, existingPaths: await sourcePaths(runDir) })
  const artifacts = validateRunArtifacts({
    spine, ledger, matrixInventory, matrixCoverage, finalScenarioIds: plan.final_scenario_ids,
    journeyScenarioIds: plan.journey_scenario_ids, finalText,
    audits, findingResolutions: resolutions.resolutions,
  })
  const reported = Array.isArray(finalValidation.violations) ? finalValidation.violations : ['final_validation violations must be an array']
  const qualityViolations = [...new Set([...plan.violations, ...artifacts, ...reported])]
  const bindingOk = !artifacts.some((row) => /coordinate|scenario|risk/.test(row))
  const auditClosureOk = Object.values(audits).every((row) => row.status === 'pass') && !artifacts.some((row) => /audit|finding|resolution/.test(row))
  const analyst = scoreAnalyst({
    conservative_retention: (await readJson(join(runDir, 'semantic_comparison.json'))).conservative_retention,
    populated_canonical_layers: plan.populated_canonical_layers, valid_source_families: plan.valid_source_families,
    final_contract_ok: plan.final_contract_ok, binding_ok: bindingOk, audit_closure_ok: auditClosureOk,
    journey_ok: plan.journey_ok, receipts_complete: receiptComplete,
  })
  return { qualityViolations, plan, analyst, bindingOk, auditClosureOk }
}

function traceContract(trace, expectedCalls) {
  const violations = []
  const completions = trace.filter((row) => row.kind === 'llm' && row.lifecycle === 'completed')
  if (completions.length !== expectedCalls) violations.push(`expected ${expectedCalls} completed LLM calls, found ${completions.length}`)
  for (const row of completions) if (!row.tokens?.measurable || !['exact', 'estimated'].includes(row.token_source)) violations.push(`unmeasured completed call: ${row.call_id}`)
  return violations
}

export async function verifyRun(runDir) {
  const [run, task, profile, trace] = await Promise.all([
    readJson(join(runDir, 'run.json')), readJson(join(runDir, 'task.json')),
    readJson(join(runDir, 'profile.json')), traceRows(runDir),
  ])
  const violations = [
    ...validateProfile(profile), ...validateStaticWorkflow(profile, task.static_state),
    ...(task.invalid ? ['trial is marked invalid'] : []),
    ...(task.pending_action || task.pending_evaluation ? ['a call remains pending'] : []),
    ...(task.static_state.completed_calls.length === profile.call_budget ? [] : ['generation sequence is incomplete']),
    ...await generationContract(runDir, profile, task, run.experiment.trial_id), ...await evaluationContract(runDir, task),
  ]
  const evaluationCount = task.evaluations_completed?.length ?? 0
  if (evaluationCount !== 2) violations.push(`expected 2 completed evaluations, found ${evaluationCount}`)
  violations.push(...traceContract(trace, profile.call_budget + 2))
  const receiptComplete = violations.length === 0
  const quality = evaluationCount === 2 && await exists(join(runDir, 'semantic_comparison.json'))
    ? await qualityResult(runDir, profile, receiptComplete)
    : { qualityViolations: ['semantic comparison is incomplete'], plan: { scenario_count: 0, p0_count: 0 }, analyst: { total: 0 }, bindingOk: false, auditClosureOk: false }
  const comparison = await readJson(join(runDir, 'semantic_comparison.json')).catch(() => null)
  const result = {
    verification_schema_version: 1, ok: violations.length === 0, contract_ok: violations.length === 0,
    quality_ok: quality.qualityViolations.length === 0, profile_id: profile.profile_id,
    trial_id: run.experiment.trial_id, calls_used: task.static_state.completed_calls.length,
    evaluations_completed: evaluationCount, violations, quality_violations: quality.qualityViolations,
    conservative_retention: comparison?.conservative_retention ?? null, agreement: comparison?.agreement ?? null,
    missing: comparison?.summary?.missing ?? null, skipped: comparison?.summary?.skipped ?? null,
    scenario_count: quality.plan.scenario_count, p0_count: quality.plan.p0_count,
    analyst_score: quality.analyst.total, binding_ok: quality.bindingOk, audit_closure_ok: quality.auditClosureOk,
  }
  await Promise.all([
    writeJson(join(runDir, 'analyst_score.json'), quality.analyst),
    writeJson(join(runDir, 'run_verification.json'), result),
  ])
  await refreshReport(runDir)
  return result
}
