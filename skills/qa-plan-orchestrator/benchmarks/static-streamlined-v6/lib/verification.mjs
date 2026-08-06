import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { validateOutputSet, validateRunArtifacts } from './artifactContracts.mjs'
import { validateFinalPlan } from './planValidation.mjs'
import { validateManifestIdentity, validateManifestInputs, validateRenderedPrompt } from './manifestContract.mjs'
import { validateProfile, validateProfilePromptBundle } from './profileContract.mjs'
import { validatePinnedInputs } from './pinnedInputs.mjs'
import { readJson, refreshReport, sha256, writeJson } from './runContext.mjs'
import { analystPredicates, scoreAnalyst } from './scoring.mjs'
import { verifyEvaluations } from './evaluationVerification.mjs'
import { validateStaticWorkflow } from './staticWorkflow.mjs'
import {
  validateExpandedSourceInputs, validateRuntimeSourceSnapshotIdentity,
} from './sourceInputContract.mjs'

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

async function generationContract(runDir, profile, task, trialId, verifiedSnapshot) {
  const violations = []
  for (const [index, completion] of task.static_state.completed_calls.entries()) {
    const manifest = await readJson(join(runDir, completion.manifest_path)).catch(() => null)
    const receipt = await readJson(join(runDir, completion.receipt_path)).catch(() => null)
    if (!manifest) { violations.push(`missing call manifest at sequence index ${index}`); continue }
    if (manifest.sequence_index !== index || manifest.responsibility !== profile.call_sequence[index]) violations.push(`call order mismatch at sequence index ${index}`)
    const identityViolations = validateManifestIdentity(profile, trialId, manifest, index, profile.call_sequence[index])
    if (identityViolations.length > 0) violations.push(`call identity mismatch at sequence index ${index}`)
    violations.push(...(await validateManifestInputs(runDir, manifest)).map((row) => `${manifest.responsibility}: ${row}`))
    violations.push(...(await validateExpandedSourceInputs(runDir, manifest, verifiedSnapshot)).map((row) => `${manifest.responsibility}: ${row}`))
    violations.push(...(await validateRenderedPrompt(runDir, manifest)).map((row) => `${manifest.responsibility}: ${row}`))
    let outputs
    try { outputs = await outputsFor(runDir, manifest) } catch { violations.push(`missing output for ${manifest.responsibility}`); continue }
    violations.push(...validateOutputSet(manifest, outputs).map((row) => `${manifest.responsibility}: ${row}`))
    if (receipt?.status !== 'accepted') violations.push(`missing accepted output receipt: ${manifest.responsibility}`)
    if (receipt && validateManifestIdentity(profile, trialId, receipt, index, manifest.responsibility).length > 0) violations.push(`output receipt identity mismatch: ${manifest.responsibility}`)
    if (receipt?.rendered_prompt_sha256 !== manifest.rendered_prompt_sha256) violations.push(`output receipt prompt digest mismatch: ${manifest.responsibility}`)
    for (const row of receipt?.outputs ?? []) {
      const bytes = await readFile(join(runDir, row.path)).catch(() => null)
      if (!bytes || sha256(bytes) !== row.sha256 || bytes.length !== row.bytes) violations.push(`output receipt digest mismatch: ${manifest.responsibility}/${row.path}`)
    }
    for (const path of manifest.usage_sidecar_paths ?? []) if (!await exists(join(runDir, path))) violations.push(`missing usage sidecar: ${manifest.responsibility}`)
  }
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

async function qualityResult(runDir, profile, receiptComplete, comparison) {
  const [spine, ledger, matrixInventory, matrixCoverage, finalText, audits, resolutions, finalValidation] = await Promise.all([
    readJson(join(runDir, 'coverage_spine.json')), readJson(join(runDir, 'coverage_ledger.json')),
    readJson(join(runDir, 'matrix_inventory.json')), readJson(join(runDir, 'matrix_coverage.json')),
    readFile(join(runDir, 'qa_plan_final_candidate.md'), 'utf8'), auditPackage(runDir, profile.profile_id),
    readJson(join(runDir, 'finding_resolutions.json')), readJson(join(runDir, 'final_validation.json')),
  ])
  const ledgerBindingIds = new Set((Array.isArray(ledger.coordinates) ? ledger.coordinates : []).map((row) => row.coordinate_id))
  const plan = validateFinalPlan(finalText, { templateSha256: profile.template_sha256, existingPaths: await sourcePaths(runDir), ledgerBindingIds })
  const artifacts = validateRunArtifacts({
    spine, ledger, matrixInventory, matrixCoverage, finalScenarioIds: plan.final_scenario_ids,
    journeyScenarioIds: plan.journey_scenario_ids, finalText,
    audits, findingResolutions: resolutions.resolutions,
  })
  const reported = Array.isArray(finalValidation.violations) ? finalValidation.violations : ['final_validation violations must be an array']
  const qualityViolations = [...new Set([...plan.violations, ...artifacts, ...reported])]
  const predicates = analystPredicates({
    planViolations: plan.violations, artifactViolations: artifacts, audits,
    journeyOk: plan.journey_ok, receiptsComplete: receiptComplete,
  })
  const analyst = scoreAnalyst({
    conservative_retention: comparison.conservative_retention,
    populated_canonical_layers: plan.populated_canonical_layers, valid_source_families: plan.valid_source_families,
    ...predicates,
  })
  return { qualityViolations, plan, analyst, bindingOk: predicates.binding_ok, auditClosureOk: predicates.audit_closure_ok }
}

async function receiptPredicate(runDir, profile, task, trace) {
  const generation = await Promise.all(task.static_state.completed_calls.map(async (row) => {
    const receipt = await readJson(join(runDir, row.receipt_path)).catch(() => null)
    const usage = await readJson(join(runDir, receipt?.usage_sidecar_path ?? '')).catch(() => null)
    return receipt?.status === 'accepted' && ['exact', 'estimated'].includes(usage?.source)
  }))
  const evaluations = await Promise.all((task.evaluations_completed ?? []).map(async (row) => {
    const receipt = await readJson(join(runDir, row.receipt_path)).catch(() => null)
    const usage = await readJson(join(runDir, receipt?.usage_sidecar_path ?? '')).catch(() => null)
    return receipt?.status === 'accepted' && ['exact', 'estimated'].includes(usage?.source)
  }))
  const stages = new Set(trace.filter((row) => row.kind === 'stage' && row.lifecycle === 'close').map((row) => row.stage))
  const expectedStages = [...profile.call_sequence, 'semantic_evaluator_1', 'semantic_evaluator_2']
  return generation.length === profile.call_budget && generation.every(Boolean)
    && evaluations.length === 2 && evaluations.every(Boolean)
    && expectedStages.every((stage) => stages.has(stage))
}

function traceContract(trace, expectedCalls) {
  const violations = []
  const completions = trace.filter((row) => row.kind === 'llm' && row.lifecycle === 'completed')
  if (completions.length !== expectedCalls) violations.push(`expected ${expectedCalls} completed LLM calls, found ${completions.length}`)
  for (const row of completions) if (!row.tokens?.measurable || !['exact', 'estimated'].includes(row.token_source)) violations.push(`unmeasured completed call: ${row.call_id}`)
  return violations
}

export async function verifyRun(runDir) {
  const [run, task, profile, trace, promptTemplates] = await Promise.all([
    readJson(join(runDir, 'run.json')), readJson(join(runDir, 'task.json')),
    readJson(join(runDir, 'profile.json')), traceRows(runDir),
    readJson(join(runDir, 'prompt_templates.json')),
  ])
  const verifiedSnapshot = await validateRuntimeSourceSnapshotIdentity(runDir, { profile, run })
  const evaluation = await verifyEvaluations(runDir, task)
  const violations = [
    ...validateProfile(profile), ...validateProfilePromptBundle(profile, promptTemplates),
    ...await validatePinnedInputs(runDir, run), ...validateStaticWorkflow(profile, task.static_state),
    ...verifiedSnapshot.violations,
    ...(task.invalid ? ['trial is marked invalid'] : []),
    ...(task.pending_action || task.pending_evaluation ? ['a call remains pending'] : []),
    ...(task.static_state.completed_calls.length === profile.call_budget ? [] : ['generation sequence is incomplete']),
    ...await generationContract(runDir, profile, task, run.experiment.trial_id, verifiedSnapshot), ...evaluation.violations,
  ]
  const evaluationCount = task.evaluations_completed?.length ?? 0
  if (evaluationCount !== 2) violations.push(`expected 2 completed evaluations, found ${evaluationCount}`)
  violations.push(...traceContract(trace, profile.call_budget + 2))
  const receiptComplete = await receiptPredicate(runDir, profile, task, trace)
  const quality = evaluationCount === 2 && evaluation.comparison
    ? await qualityResult(runDir, profile, receiptComplete, evaluation.comparison)
    : { qualityViolations: ['semantic comparison is incomplete'], plan: { scenario_count: 0, p0_count: 0 }, analyst: { total: 0 }, bindingOk: false, auditClosureOk: false }
  const comparison = evaluation.comparison
  const result = {
    verification_schema_version: 1, ok: violations.length === 0, contract_ok: violations.length === 0,
    quality_ok: quality.qualityViolations.length === 0, profile_id: profile.profile_id,
    trial_id: run.experiment.trial_id, calls_used: task.static_state.completed_calls.length,
    evaluations_completed: evaluationCount, violations, quality_violations: quality.qualityViolations,
    conservative_retention: comparison?.conservative_retention ?? null, agreement: comparison?.agreement ?? null,
    missing: comparison?.summary?.missing ?? null, skipped: comparison?.summary?.skipped ?? null,
    comparison_rows: comparison?.rows ?? [],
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
