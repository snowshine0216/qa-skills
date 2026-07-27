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
import { beginPhaseTrace, endPhaseTrace, tracePhaseSpawnPause } from './phaseTrace.mjs'

/**
 * Handle the result of injectKnowledge. Encapsulates all four branches:
 * compiled, no-files-collected, pending (orchestrator-bridge), and error.
 *
 * When result.pending is true: emits SPAWN_MANIFEST: <path> to stdout and exits 0.
 * The outer orchestrator loop detects SPAWN_MANIFEST, dispatches qa-wiki-compiler,
 * then re-runs with --resume so injectKnowledge is called again with opts.llmOutputFile.
 */
export async function handleWikiInjectionResult(result, { state, featureId, runDir } = {}) {
  if (result?.compiled) {
    console.log(`[wiki] Knowledge compiled for ${featureId ?? ''}`)
    if (state) {
      state.run.wiki_pending_llm_output_file = null
      state.run.wiki_compiled_article_path = result.articlePath || null
      await saveState(state)
    }
    return
  }

  if (result?.pending && result.manifestPath) {
    if (state) {
      state.run.wiki_pending_llm_output_file = result.llmOutputFile || null
      state.run.wiki_pending_manifest_path = result.manifestPath
      await saveState(state)
    }
    // This branch exits the process ITSELF, from inside the dispatch, so
    // dispatchPhase's catch never sees it — and process.exit does not flush a
    // pending async fs write. tracePhaseSpawnPause writes synchronously, and is
    // awaited here only because deriving the attempt reads the run dir.
    await tracePhaseSpawnPause(runDir, 'phase7', result.manifestPath)
    process.stdout.write(`SPAWN_MANIFEST: ${result.manifestPath}\n`)
    process.exit(0)
    return
  }

  if (result?.reason === 'no-files-collected') {
    console.log(`[wiki] No output files to ingest for ${featureId ?? ''}`)
    return
  }

  if (result?.error) {
    console.log(`[wiki] Injection failed (non-fatal): ${result.error}`)
    if (result.retryCommand) console.log(`[wiki] Retry: ${result.retryCommand}`)
    try {
      const { buildAdvisoryMessage } = await import('../../../../strategy-knowledge/scripts/lib/ingest/advisory.mjs')
      console.log(buildAdvisoryMessage('qa-plan-orchestrator', featureId ?? ''))
    } catch { /* advisory module unavailable */ }
    return
  }

  console.log(`[wiki] Unrecognized injection result for ${featureId ?? ''}: ${JSON.stringify(result)}`)
}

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

// Inject knowledge into wiki (non-fatal; skipped in eval mode) — the phase7
// follow-up half of dispatchPhase's phase7 branch. Split out to keep
// dispatchPhase itself under the 50-line function limit.
async function injectPhase7WikiKnowledge(featureId, runDir, state) {
  if (process.env.EVAL_FIXTURES_DIR) {
    console.log('[wiki] Skipping knowledge injection in eval mode')
    return
  }
  try {
    const { injectKnowledge } = await import('../../../../strategy-knowledge/scripts/lib/compile/knowledgeInjector.mjs')
    const opts = state?.run?.wiki_pending_llm_output_file
      ? { llmOutputFile: state.run.wiki_pending_llm_output_file }
      : {}
    const result = await injectKnowledge('qa-plan-orchestrator', featureId, runDir, opts)
    await handleWikiInjectionResult(result, { state, featureId, runDir })
  } catch (importErr) {
    // Module import failure → fall back to advisory
    try {
      const { buildAdvisoryMessage } = await import('../../../../strategy-knowledge/scripts/lib/ingest/advisory.mjs')
      console.log(buildAdvisoryMessage('qa-plan-orchestrator', featureId))
    } catch { /* advisory module unavailable — skip silently */ }
  }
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
    // Reload state so wiki injection can read fields written by runPhase7
    const state = await loadState(featureId, runDir)
    await injectPhase7WikiKnowledge(featureId, runDir, state)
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
