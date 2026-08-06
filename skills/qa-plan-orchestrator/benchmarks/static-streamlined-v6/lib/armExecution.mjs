import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildLlmRecord } from '../../../../../lib/run-trace/events.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { mandatoryOutputsFor, validateOutputSet } from './artifactContracts.mjs'
import { renderGenerationPrompt } from './prompts.mjs'
import { validateManifestIdentity, validateManifestInputs, validatePersistedManifest, validateRenderedPrompt } from './manifestContract.mjs'
import { validateProfile, validateProfilePromptBundle } from './profileContract.mjs'
import { validatePinnedInputs } from './pinnedInputs.mjs'
import {
  closeStage, failStage, now, openStage, readJson, refreshReport, sha256,
  traceFile, traceGate, traceStep, writeJson,
} from './runContext.mjs'
import { nextStaticCall, recordStaticCompletion } from './staticWorkflow.mjs'
import { writeUsageSidecar } from './usage.mjs'
import {
  buildGenerationInputRows, inputPathsForResponsibility, validateExpandedSourceInputs,
  validateRuntimeSourceSnapshotIdentity,
} from './sourceInputContract.mjs'

async function inputRows(runDir, responsibility, profileId, verifiedSnapshot) {
  const names = inputPathsForResponsibility(responsibility, profileId)
  return buildGenerationInputRows(runDir, names, verifiedSnapshot)
}

const prefixFor = (sequenceIndex, responsibility) => `${String(sequenceIndex + 1).padStart(2, '0')}-${responsibility}`
const identity = (profile, trialId, decision) => ({
  profile_id: profile.profile_id, profile_revision: profile.profile_revision,
  cohort_generation: profile.cohort_generation, profile_sha256: profile.profile_sha256,
  trial_id: trialId, sequence_index: decision.sequence_index, responsibility: decision.responsibility,
})

function llmRecord(run, manifest, lifecycle, usage = {}) {
  return buildLlmRecord({
    runId: run.run_key, stage: manifest.responsibility, attempt: 1, timestamp: now(),
    callId: `${run.experiment.experiment_id}:${manifest.trial_id}:${manifest.sequence_index}:${manifest.responsibility}`,
    agentName: 'default', model: usage.model ?? 'unreported', modelSource: usage.model ? 'runtime' : 'harness-default',
    runtime: 'codex', lifecycle, manifestPath: join(manifest.run_dir, manifest.manifest_path),
    promptPath: join(manifest.run_dir, manifest.prompt_path), outputPath: join(manifest.run_dir, manifest.output_paths[0]),
    receiptRequired: true, receiptStatus: lifecycle === 'dispatched' ? 'pending' : 'verified',
    tokens: usage.tokens, tokenSource: usage.tokenSource, verdict: usage.verdict,
    reason: 'pinned static profile sequence',
  })
}

export async function dispatchNext(runDir) {
  const [run, task, profile, promptTemplates] = await Promise.all([
    readJson(join(runDir, 'run.json')), readJson(join(runDir, 'task.json')),
    readJson(join(runDir, 'profile.json')), readJson(join(runDir, 'prompt_templates.json')),
  ])
  if (task.invalid) throw new Error('trial is invalid; in-trial retry is forbidden')
  if (task.pending_action) throw new Error(`call already pending: ${task.pending_action.responsibility}`)
  const verifiedSnapshot = await validateRuntimeSourceSnapshotIdentity(runDir, { profile, run })
  const profileViolations = [
    ...validateProfile(profile),
    ...validateProfilePromptBundle(profile, promptTemplates),
    ...await validatePinnedInputs(runDir, run),
    ...verifiedSnapshot.violations,
  ]
  if (profileViolations.length > 0) {
    await traceGate(runDir, 'experiment_prepare', 'pinned_input_identity', 'fail', profileViolations)
    await writeJson(join(runDir, 'task.json'), { ...task, invalid: true, failure: { responsibility: 'experiment_prepare', violations: profileViolations } })
    await refreshReport(runDir)
  }
  if (profileViolations.length > 0) throw new Error(profileViolations.join('; '))
  const decision = nextStaticCall(profile, task.static_state)
  if (decision.complete) return decision
  const prefix = prefixFor(decision.sequence_index, decision.responsibility)
  const outputPaths = mandatoryOutputsFor(decision.responsibility)
  const baseManifest = {
    call_manifest_schema_version: 1, ...identity(profile, run.experiment.trial_id, decision),
    call_budget: profile.call_budget,
    input_paths: await inputRows(runDir, decision.responsibility, profile.profile_id, verifiedSnapshot),
    output_paths: outputPaths, usage_sidecar_paths: [`${prefix}.usage.json`],
    prompt_path: `${prefix}.prompt.md`, manifest_path: `${prefix}.manifest.json`,
    output_receipt_path: `${prefix}.output-receipt.json`, run_dir: runDir,
  }
  const sourceViolations = await validateExpandedSourceInputs(runDir, baseManifest, verifiedSnapshot)
  if (sourceViolations.length > 0) {
    await traceGate(runDir, 'experiment_prepare', 'expanded_source_inputs', 'fail', sourceViolations)
    await writeJson(join(runDir, 'task.json'), { ...task, invalid: true, failure: { responsibility: decision.responsibility, violations: sourceViolations } })
    await refreshReport(runDir)
    throw new Error(sourceViolations.join('; '))
  }
  const prompt = renderGenerationPrompt({
    promptTemplate: promptTemplates[decision.responsibility], manifest: baseManifest,
  })
  const manifest = { ...baseManifest, rendered_prompt_sha256: sha256(`${prompt}\n`) }
  await Promise.all([
    writeFile(join(runDir, manifest.prompt_path), `${prompt}\n`, 'utf8'),
    writeJson(join(runDir, manifest.manifest_path), manifest),
  ])
  await openStage(runDir, decision.responsibility, `static call ${decision.sequence_index + 1}/${profile.call_budget}`)
  await traceFile(runDir, decision.responsibility, 'in', join(runDir, manifest.prompt_path))
  await traceFile(runDir, decision.responsibility, 'in', join(runDir, manifest.manifest_path))
  await appendTrace(runDir, llmRecord(run, manifest, 'dispatched'))
  await writeJson(join(runDir, 'task.json'), { ...task, current_phase: decision.responsibility, pending_action: manifest })
  await writeJson(join(runDir, 'run.json'), { ...run, experiment: { ...run.experiment, subagent_calls_used: decision.sequence_index + 1 } })
  await refreshReport(runDir)
  return manifest
}

async function readOutputs(runDir, manifest) {
  return Object.fromEntries(await Promise.all(manifest.output_paths.map(async (path) => {
    const text = await readFile(join(runDir, path), 'utf8')
    return [path, path.endsWith('.json') ? JSON.parse(text) : text]
  })))
}

async function outputRows(runDir, manifest) {
  return Promise.all(manifest.output_paths.map(async (path) => {
    const bytes = await readFile(join(runDir, path))
    return { path, sha256: sha256(bytes), bytes: bytes.length }
  }))
}

async function invalidate(runDir, run, task, manifest, usage, violations) {
  const receipt = {
    output_receipt_schema_version: 1, status: 'rejected',
    ...identity(await readJson(join(runDir, 'profile.json')), manifest.trial_id, manifest),
    violations, usage_sidecar_path: manifest.usage_sidecar_paths[0], token_source: usage.classification.tokenSource,
  }
  await writeJson(join(runDir, manifest.output_receipt_path), receipt)
  await traceFile(runDir, manifest.responsibility, 'out', join(runDir, manifest.usage_sidecar_paths[0]))
  await traceFile(runDir, manifest.responsibility, 'out', join(runDir, manifest.output_receipt_path))
  await traceGate(runDir, manifest.responsibility, 'stage_output_contract', 'fail', violations)
  await appendTrace(runDir, llmRecord(run, manifest, 'failed', { model: usage?.model, tokens: usage.classification.tokens, tokenSource: usage.classification.tokenSource, verdict: 'failed' }))
  await failStage(runDir, manifest.responsibility, violations.join('; '))
  await writeJson(join(runDir, 'task.json'), { ...task, pending_action: null, invalid: true, failure: { responsibility: manifest.responsibility, violations } })
  await refreshReport(runDir)
}

export async function completeAction(runDir, responsibility, { runtimeUsage } = {}) {
  const [run, task, profile, promptTemplates] = await Promise.all([
    readJson(join(runDir, 'run.json')), readJson(join(runDir, 'task.json')),
    readJson(join(runDir, 'profile.json')), readJson(join(runDir, 'prompt_templates.json')),
  ])
  const manifest = task.pending_action
  if (!manifest || manifest.responsibility !== responsibility) throw new Error(`pending responsibility mismatch: expected ${manifest?.responsibility ?? 'none'}, received ${responsibility}`)
  const usage = await writeUsageSidecar({
    promptPath: join(runDir, manifest.prompt_path), outputPath: join(runDir, manifest.output_paths[0]),
    runtimeUsage, path: join(runDir, manifest.usage_sidecar_paths[0]),
  })
  const verifiedSnapshot = await validateRuntimeSourceSnapshotIdentity(runDir, { profile, run })
  const manifestViolations = [
    ...validateProfile(profile),
    ...validateProfilePromptBundle(profile, promptTemplates),
    ...verifiedSnapshot.violations,
    ...validateManifestIdentity(profile, run.experiment.trial_id, manifest, manifest.sequence_index, responsibility),
    ...await validatePersistedManifest(runDir, manifest),
    ...await validateManifestInputs(runDir, manifest),
    ...await validateExpandedSourceInputs(runDir, manifest, verifiedSnapshot),
    ...await validateRenderedPrompt(runDir, manifest),
  ]
  if (manifestViolations.length > 0) {
    await invalidate(runDir, run, task, manifest, usage, manifestViolations)
    throw new Error(manifestViolations.join('; '))
  }
  let outputs
  try { outputs = await readOutputs(runDir, manifest) } catch (error) {
    await invalidate(runDir, run, task, manifest, usage, [error.message])
    throw error
  }
  const violations = validateOutputSet(manifest, outputs)
  if (violations.length > 0) {
    await invalidate(runDir, run, task, manifest, usage, violations)
    throw new Error(violations.join('; '))
  }
  const receipt = {
    output_receipt_schema_version: 1, status: 'accepted', ...identity(profile, manifest.trial_id, manifest),
    outputs: await outputRows(runDir, manifest), usage_sidecar_path: manifest.usage_sidecar_paths[0],
    rendered_prompt_sha256: manifest.rendered_prompt_sha256,
    token_source: usage.classification.tokenSource, model_id: runtimeUsage?.model ?? 'unreported',
  }
  await writeJson(join(runDir, manifest.output_receipt_path), receipt)
  for (const path of [...manifest.output_paths, manifest.usage_sidecar_paths[0], manifest.output_receipt_path]) {
    await traceFile(runDir, responsibility, 'out', join(runDir, path))
  }
  await traceGate(runDir, responsibility, 'stage_output_contract', 'pass')
  await traceStep(runDir, responsibility, 'static_stage_completed', 'ok', `${manifest.output_paths.length} mandatory outputs accepted`)
  await appendTrace(runDir, llmRecord(run, manifest, 'completed', { model: runtimeUsage?.model, tokens: usage.classification.tokens, tokenSource: usage.classification.tokenSource, verdict: 'completed' }))
  await closeStage(runDir, responsibility, 'outputs, receipt, usage, and identity verified')
  const staticState = recordStaticCompletion(profile, task.static_state, { ...manifest, receipt_path: manifest.output_receipt_path })
  await writeJson(join(runDir, 'task.json'), { ...task, pending_action: null, static_state: staticState })
  await refreshReport(runDir)
  return nextStaticCall(profile, staticState)
}
