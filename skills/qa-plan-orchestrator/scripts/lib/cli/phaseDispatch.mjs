// CLI phase-dispatch table — moved out of runPhase.mjs (batch-8, spawn/CLI
// domain seam). Sole caller is runPhaseCli, which stays resident in
// runPhase.mjs (the file run.sh:170 invokes as the operator contract) along
// with its own outer catch — the OTHER `instanceof OrchestratorSpawnSignal`
// check in this codebase (the first lives in repairPoisonedCacheOnError,
// spawn/runSpawnPhase.mjs). Deliberately NOT moved here: keeps the CLI's
// top-level SPAWN_MANIFEST relay as close as possible to the isMainModule
// bootstrap it protects, so only ONE catch site in the whole batch (the one
// in spawn/runSpawnPhase.mjs) ever needed the mandatory pre-move
// characterization tests.
import { join } from 'node:path'
import { recordNonLlmUsage } from '../../../../../lib/cost-tracker/recordNonLlmUsage.mjs'
import { loadState, saveState } from '../workflowState/runStateIO.mjs'
import { updateRequestFulfillmentForPhase } from '../workflowState/requestFulfillmentTracking.mjs'
import { writeArtifactLookup } from '../artifact/artifactLookup.mjs'
import { runPhase0 } from '../phase0/runPhase0.mjs'
import { runSpawnPhase } from '../spawn/runSpawnPhase.mjs'
import { runPhase7 } from '../final/phase7Finalization.mjs'
import { beginPhaseTrace, endPhaseTrace } from './phaseTrace.mjs'

// S10 finding #3 moved both of these to final/wikiInjectionHook.mjs, so
// `--refine` — a second, complete finalization path that ran none of this —
// executes the same hook rather than a second copy of it. Re-exported here
// because this module is the CLI's dispatch surface and existing callers
// (including runPhase.test.mjs) import it from this path.
export { handleWikiInjectionResult } from '../final/wikiInjectionHook.mjs'

async function runPhase2(featureId, runDir) {
  if (process.env.EVAL_FIXTURES_DIR) {
    // artifact_lookup already copied by phase0 bypass
    await recordNonLlmUsage('phase2', 1, runDir)
    console.log(`PHASE_2_COMPLETE: ${join(runDir, 'context', `artifact_lookup_${featureId}.md`)} (eval mode)`)
    return
  }

  const state = await loadState(featureId, runDir)
  await writeArtifactLookup(featureId, runDir)
  state.task.current_phase = 'phase_2_artifact_index'
  state.task.overall_status = 'in_progress'
  state.run.artifact_index_generated_at = new Date().toISOString()
  await updateRequestFulfillmentForPhase(state, 'phase2', [])
  await saveState(state)
  await recordNonLlmUsage('phase2', 1, runDir)
  console.log(`PHASE_2_COMPLETE: ${join(runDir, 'context', `artifact_lookup_${featureId}.md`)}`)
}

// The phase-id -> handler routing table. Throws (including
// OrchestratorSpawnSignal, from any runSpawnPhase branch) propagate straight up
// to runPhaseCli's own catch, unmodified.
async function routePhase(phaseId, featureId, runDir, dryRun) {
  if (phaseId === 'phase0') {
    await runPhase0(featureId, runDir)
  } else if (phaseId === 'phase0_5') {
    const { runPhase0_5 } = await import('../runPhase0_5.mjs')
    await runPhase0_5(featureId, runDir)
  } else if (phaseId === 'phase1') {
    await runSpawnPhase(featureId, runDir, 'phase1')
  } else if (phaseId === 'phase2') {
    await runPhase2(featureId, runDir)
  } else if (phaseId === 'phase2_5') {
    const { runPhase2_5 } = await import('../runPhase2_5.mjs')
    await runPhase2_5(featureId, runDir)
  } else if (phaseId === 'phase_clarification') {
    const { runPhaseClarification } = await import('../clarification/runPhaseClarification.mjs')
    await runPhaseClarification(featureId, runDir)
  } else if (phaseId === 'phase_v5_outline') {
    const { runPhaseV5Outline } = await import('../outline/runPhaseV5Outline.mjs')
    await runPhaseV5Outline(featureId, runDir)
  } else if (
    phaseId === 'phase_v5_analyze'
    || phaseId === 'phase_v5_draft'
    || phaseId === 'phase_v5_review'
    || phaseId === 'phase_v5_refactor'
  ) {
    const { runPhaseV5Generate } = await import('../generator/runPhaseV5Generate.mjs')
    await runPhaseV5Generate(phaseId, featureId, runDir)
  } else if (phaseId === 'phase3') {
    await runSpawnPhase(featureId, runDir, 'phase3')
  } else if (phaseId === 'phase4a') {
    await runSpawnPhase(featureId, runDir, 'phase4a')
  } else if (phaseId === 'phase4c') {
    await runSpawnPhase(featureId, runDir, 'phase4c')
  } else if (phaseId === 'phase4b') {
    await runSpawnPhase(featureId, runDir, 'phase4b')
  } else if (phaseId === 'phase4_5') {
    const { runPhase4_5 } = await import('../runPhase4_5.mjs')
    await runPhase4_5(featureId, runDir)
  } else if (phaseId === 'phase5a') {
    await runSpawnPhase(featureId, runDir, 'phase5a')
  } else if (phaseId === 'phase5b') {
    await runSpawnPhase(featureId, runDir, 'phase5b')
  } else if (phaseId === 'phase6') {
    await runSpawnPhase(featureId, runDir, 'phase6')
  } else if (phaseId === 'phase7') {
    await runPhase7(featureId, runDir, dryRun)
  } else {
    throw new Error(`Unsupported phase: ${phaseId}`)
  }
}

// Dispatch, bracketed by a stage trace (S3).
//
// The catch here OBSERVES and rethrows the identical value — it never converts
// one. That distinction is the whole reason this file previously carried no
// try/catch at all: OrchestratorSpawnSignal is not a failure. runPhase.mjs
// catches it, prints SPAWN_MANIFEST and exits 0, so a naive
// catch -> record-fail -> rethrow would classify every normal spawn pause as a
// phase failure. endPhaseTrace makes that distinction; see phaseTrace.mjs for
// why a spawn is recorded as a PAUSE (open, no terminal row) rather than as a
// stage verdict.
export async function dispatchPhase(phaseId, featureId, runDir, dryRun) {
  const trace = await beginPhaseTrace(phaseId, featureId, runDir)
  try {
    await routePhase(phaseId, featureId, runDir, dryRun)
  } catch (error) {
    await endPhaseTrace(trace, error)
    throw error
  }
  await endPhaseTrace(trace, null)
}
