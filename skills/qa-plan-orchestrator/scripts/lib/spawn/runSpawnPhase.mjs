// Phase-spawn dispatcher — moved out of runPhase.mjs (batch-8, spawn/CLI
// domain seam). Sole caller is cli/phaseDispatch.mjs's dispatch table,
// which imports it directly from its physical home (runPhase.mjs's former
// re-export facade over this file was removed in batch 9).
//
// *** HIGH-RISK MOVE — signal-propagation invariant *** repairPoisonedCacheOnError's
// catch holds one of this codebase's two `instanceof OrchestratorSpawnSignal` checks
// (the other is runPhaseCli's own outer catch in runPhase.mjs, unmoved). Moved only
// after batch-8 step 22 landed characterization tests (scripts/test/runPhase.test.mjs,
// describe "repairPoisonedCacheOnError — OrchestratorSpawnSignal/
// OrchestratorMaxAttemptsError bypass") pinning: a fresh signal or an already-decided
// max-attempts error over cachedResume=true passes through untouched (no archive/
// attempt/feedback), while a genuine poisoned-cache error IS repaired and rethrown
// unmodified — never swallowed. The try/catch is relocated byte-for-byte.
import { loadState, saveState } from '../workflowState/runStateIO.mjs'
import { isPhasePast } from '../workflowState/phaseOrder.mjs'
import { nowCompactTimestamp } from '../workflowState/workflowStateDefaults.mjs'
import { isExhaustiveMode, draftingModeContradictsEnv } from '../promptDrafting/exhaustiveDraftEnv.mjs'
import { buildSinglePhaseAgent, buildSinglePhaseReviewAgent } from '../promptDrafting/phaseAgentBuilders.mjs'
import { resolvePhaseSpawnOutputFiles } from '../promptDrafting/phasePaths.mjs'
import { runSingleAgent, OrchestratorSpawnSignal } from '../spawnAgents.mjs'
import { writeRoundFeedbackArtifact } from '../postValidate/validationRunner.mjs'
import { archiveFailedRoundOutputs } from '../postValidate/roundArchival.mjs'
import { runPostValidation } from '../postValidate/runPostValidation.mjs'
import { preparePhase3Artifacts, isPhase3ResumeAfterDispatch } from '../postValidate/postValidatePhase3.mjs'
import { resolvePreviousDraftPath, seedOutputDraftCopy } from '../draftPaths/draftPathResolver.mjs'
import { emitGestureLintArtifact } from './gestureLintArtifact.mjs'
import { spawnPhase1Agents } from './spawnPhase1.mjs'
import { spawnPhase4aShards } from './spawnPhase4a.mjs'
import { spawnPhase4cAgents } from './spawnPhase4c.mjs'
import { OrchestratorMaxAttemptsError, resolveMaxAttemptsCeiling, isCachedOutputResume } from './maxAttemptsGuardrail.mjs'

// Re-exported: this module is the spawn dispatcher's public surface;
// maxAttemptsGuardrail.mjs is its private implementation split.
export { OrchestratorMaxAttemptsError, resolveMaxAttemptsCeiling, isCachedOutputResume }

const PHASE_TO_GATE = {
  phase1: 'phase_1_evidence_gathering',
  phase3: 'phase_3_coverage_mapping',
  phase4a: 'phase_4a_subcategory_draft',
  phase4c: 'phase_4c_compress',
  phase4b: 'phase_4b_top_category_draft',
  phase4_5: 'phase_4_5_xf_audit',
  phase5a: 'phase_5a_review_refactor',
  phase5b: 'phase_5b_checkpoint_refactor',
  phase6: 'phase_6_quality_refactor',
}

// Loads state, applies the drafting-mode-stamp warning, and handles the
// already-complete/phase3-prep/phase1-eval-bypass early returns — the
// "load + early-return checks" half of prepareSpawnPhaseEntry. Split out to
// clear the 50-line function limit.
async function loadSpawnPhaseState(featureId, runDir, phaseId) {
  const state = await loadState(featureId, runDir)
  const gate = PHASE_TO_GATE[phaseId]
  const rerunRequested = String(state.task.return_to_phase || '').trim().toLowerCase() === phaseId
  const attemptsKey = `${phaseId}_attempts`

  // Item 003 fix round 1 (finding 1): task.drafting_mode is stamped ONCE (postValidatePhase3)
  // and read everywhere mode matters — never live env. A resume whose live env contradicts an
  // already-stamped mode is a loud, non-fatal warning; the stamp always wins.
  if (draftingModeContradictsEnv(state.task, process.env)) {
    console.warn(`[${phaseId}] drafting_mode stamp ("${state.task.drafting_mode}") contradicts the current FQPO_EXHAUSTIVE_DRAFT env value — honoring the stamp for the remainder of this run.`)
  }

  if (isPhasePast(state.task.current_phase, gate) && !rerunRequested) {
    if (Number(state.task[attemptsKey] || 0) > 0) {
      state.task[attemptsKey] = 0
      await saveState(state)
    }
    console.log(`PHASE_ALREADY_COMPLETE: ${phaseId}`)
    return { done: true }
  }

  if (phaseId === 'phase3' && !(await isPhase3ResumeAfterDispatch(runDir))) {
    await preparePhase3Artifacts(featureId, runDir, state)
    await saveState(state)
  }

  if (phaseId === 'phase1' && process.env.EVAL_FIXTURES_DIR) {
    // Fixtures already copied by phase0 bypass; skip agent spawning entirely
    // (before OrchestratorSpawnSignal can fire). Does not count as an attempt
    // so the guardrail is not triggered by intentional no-ops.
    console.log('PHASE_ALREADY_COMPLETE: phase1 (eval mode)')
    return { done: true }
  }

  return { done: false, state, attemptsKey }
}

// Per-phase max-attempts guardrail. Counts a *fresh attempt* to run the phase across
// --resume cycles. A cached-output resume (post-validation re-entry re-validating an
// already-produced output) does NOT consume an attempt — otherwise every completed
// review round would cost 2 attempts and a 3-round loop would be unreachable under
// the default ceiling of 5 (Defect A). A diverging loop that keeps producing fresh
// output still increments without bound and is stopped after `ceiling` attempts.
// Default ceiling 5; override via FQPO_PHASE_MAX_ATTEMPTS=N (0 disables, empty/invalid
// → default). Split out of prepareSpawnPhaseEntry to clear the 50-line function limit.
async function applyMaxAttemptsGuardrail(featureId, runDir, phaseId, state, attemptsKey) {
  const ceiling = resolveMaxAttemptsCeiling(process.env)
  const cachedResume = await isCachedOutputResume(phaseId, featureId, runDir, state.task)
  if (!cachedResume) {
    state.task[attemptsKey] = Number(state.task[attemptsKey] || 0) + 1
    await saveState(state)
    if (ceiling > 0 && state.task[attemptsKey] > ceiling) {
      throw new OrchestratorMaxAttemptsError(phaseId, ceiling, featureId)
    }
  }
  return { ceiling, cachedResume }
}

// Setup + gates half of runSpawnPhase: loads state, applies early-return
// gates, and runs the max-attempts guardrail. Returns { done: true } for an
// early return, or the full dispatch context otherwise.
async function prepareSpawnPhaseEntry(featureId, runDir, phaseId) {
  const loaded = await loadSpawnPhaseState(featureId, runDir, phaseId)
  if (loaded.done) return loaded
  const { ceiling, cachedResume } = await applyMaxAttemptsGuardrail(featureId, runDir, phaseId, loaded.state, loaded.attemptsKey)
  return { done: false, state: loaded.state, attemptsKey: loaded.attemptsKey, ceiling, cachedResume }
}

// Dispatches to the phase-specific spawn logic — the "dispatch" half of
// runSpawnPhase. Split out to clear the 50-line function limit.
async function dispatchSpawnPhase(featureId, runDir, phaseId, { state, attemptsKey, ceiling, cachedResume }) {
  let phaseDurationMs = 0
  if (phaseId === 'phase1') {
    await spawnPhase1Agents(featureId, runDir, state)
  } else if (phaseId === 'phase4a' && isExhaustiveMode(state.task)) {
    await repairPoisonedCacheOnError(() => spawnPhase4aShards(featureId, runDir, state), { phaseId, featureId, runDir, state, attemptsKey, ceiling, cachedResume })
  } else if (phaseId === 'phase4c') {
    await repairPoisonedCacheOnError(() => spawnPhase4cAgents(featureId, runDir, state), { phaseId, featureId, runDir, state, attemptsKey, ceiling, cachedResume })
  } else if (phaseId === 'phase5a' || phaseId === 'phase5b') {
    // Split review: the subagent writes findings, the orchestrator applies them.
    // The guard that stood here rejected inline dispatch (CLAUDE.md "Spawn Bridge").
    if (phaseId === 'phase5a') {
      const phase5aDraftPath = await resolvePreviousDraftPath(state.task, runDir, 'phase5a')
      if (phase5aDraftPath) {
        try { await emitGestureLintArtifact(featureId, runDir, phase5aDraftPath) }
        catch (err) { console.warn(`[phase5a] gesture lint skipped: ${err.message}`) }
      }
    }
    const agent = await buildSinglePhaseReviewAgent(phaseId, featureId, runDir, state.task)
    await seedOutputDraftCopy({
      inputDraftPath: agent.inputDraftPath,
      outputDraftPath: agent.outputDraftPath,
    })
    await runSingleAgent(agent.agentId, agent.prompt, agent.outputFile, { phaseId, runDir, agentName: agent.agentName, outputDraftPath: agent.outputDraftPath })
  } else {
    const agent = await buildSinglePhaseAgent(phaseId, featureId, runDir, state.task, { exhaustiveDraft: isExhaustiveMode(state.task) })
    await seedOutputDraftCopy({
      inputDraftPath: agent.inputDraftPath,
      outputDraftPath: agent.outputDraftPath,
    })
    const _spawnStart = Date.now()
    await runSingleAgent(agent.agentId, agent.prompt, agent.outputFile, { phaseId, runDir, agentName: agent.agentName })
    phaseDurationMs = Date.now() - _spawnStart
  }
  return phaseDurationMs
}

// Replaces the spawn manifest protocol: builds prompts, calls agents inline, then validates
export async function runSpawnPhase(featureId, runDir, phaseId) {
  const entry = await prepareSpawnPhaseEntry(featureId, runDir, phaseId)
  if (entry.done) return
  const phaseDurationMs = await dispatchSpawnPhase(featureId, runDir, phaseId, entry)
  // Post-validation (replaces --post callback in source)
  await runPostValidation(featureId, runDir, phaseId, phaseDurationMs)
}

// Item 003 fix round 2 (finding 1 — poison-cache wedge): every hard error thrown from
// spawnPhase4aShards/spawnPhase4cAgents over CACHED spawn results (PHASE_4C_AGENT_FAILED,
// PHASE_4C_INVALID_DISPOSITION, membership errors, HALT_PHASE4A_SHARD_COLLISION,
// HALT_PHASE4C_SURVIVOR_NOT_FOUND, PHASE_4A_SHARD_FAILED, ...) previously bypassed the repair
// protocol: isCachedOutputResume was true so no attempt was consumed, and the throw happened
// BEFORE runValidations so archiveFailedRoundOutputs never ran and no round feedback was
// written — every --resume re-read the same poison file and threw identically, forever. This
// wrapper applies the same repair runValidations does: archive the offending cached output
// file(s), consume an attempt (bounded by FQPO_PHASE_MAX_ATTEMPTS), and write round feedback
// for the re-dispatched agent. Scoped to cachedResume entries only — a fresh dispatch has
// nothing cached to poison, and its OrchestratorSpawnSignal must pass through untouched.
async function repairPoisonedCacheOnError(spawnFn, { phaseId, featureId, runDir, state, attemptsKey, ceiling, cachedResume }) {
  try {
    return await spawnFn()
  } catch (err) {
    if (err instanceof OrchestratorSpawnSignal || err instanceof OrchestratorMaxAttemptsError || !cachedResume) throw err
    const outputFiles = resolvePhaseSpawnOutputFiles(phaseId, featureId, runDir, state.task)
    // {runDir, phaseId} is what lets archiveFailedRoundOutputs trace a failed
    // rename and re-declare a successful one. This call site passed neither
    // until the 2026-07-27 pilot found it, so a failed archive here was silent.
    const archived = await archiveFailedRoundOutputs(outputFiles, nowCompactTimestamp(), { runDir, phaseId })
    state.task[attemptsKey] = Number(state.task[attemptsKey] || 0) + 1
    await saveState(state)
    await writeRoundFeedbackArtifact({ runDir, phaseId, failures: [err.message] })
    console.warn(`[${phaseId}] poisoned cached spawn output: ${err.message} — archived ${archived.length} file(s); --resume will re-dispatch.`)
    if (ceiling > 0 && state.task[attemptsKey] > ceiling) {
      throw new OrchestratorMaxAttemptsError(phaseId, ceiling, featureId)
    }
    throw err
  }
}
