// Batch-8 extraction from runPhase.mjs: phase 7 (finalization). Moved, then
// split into helpers (and a sibling module, phase7PlanPromotion.mjs) purely
// to satisfy the 200-line module / 50-line function limits — no behavior
// change, no reordering. See scripts/test/final/phase7Finalization.test.mjs
// and scripts/test/runPhaseCli.smoke.test.mjs / cliMatrix.runPhase.test.mjs
// for the subprocess-level coverage this still needs to go through
// runPhase.mjs's CLI dispatcher.
import { join } from 'node:path'
import { writeJson } from '../../../../../lib/json-io.mjs'
import { loadState, saveState, getSkillRoot } from '../workflowState/runStateIO.mjs'
import { assertRequestFulfillmentReady } from '../workflowState/requestFulfillmentTracking.mjs'
import { buildRefineEvidenceManifest, capabilityLifecycleHashes } from './refineEvidenceManifest.mjs'
import { isFeatureTypeResolutionPersistable, persistFeatureTypeResolution } from '../capability/featureTypeResolutionPersist.mjs'
import { resolveParityMapDir } from '../capability/parityMapStore.mjs'
import { notifyFeishu, notifyTeams } from '../notify/notify.mjs'
import { recordNonLlmUsage } from '../../../../../lib/cost-tracker/recordNonLlmUsage.mjs'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { selectPromotionSource, promoteAndWriteFinalPlan, writeFinalizationCompanions, completePhase7Finalization } from './phase7PlanPromotion.mjs'
import { recordFailedStep } from '../trace/stepTrace.mjs'
import { clearPhaseHalt, persistPhaseHalt } from '../workflowState/phaseHaltPersistence.mjs'
import { OrchestratorSpawnSignal } from '../spawnAgents.mjs'
import { runWikiInjectionHook } from './wikiInjectionHook.mjs'
import { isPendingWikiResume, isTerminalWikiStatus, migrateLegacyWikiGeneration, sanitizePersistedError } from './wikiGenerationState.mjs'

export { selectPromotionSource }

// S4: both hooks below already print, so S3's tee persists them to
// logs/phase7-r<n>.log — but a log line is not a record, and the S6 reducer
// reads trace.jsonl. A finalization that lost the capability-draft promote or
// the Teams card is a fact about the run, and the run report has to carry it.
// (The Feishu leg is not converted here: its catch already writes a durable
// run.json.notification_pending entry, so it was never silent.)
export const CAPABILITY_DRAFT_REVIEW_STEP = 'capability_draft_review_hook'
export const TEAMS_NOTIFY_STEP = 'teams_notify'

export async function runPhase7(featureId, runDir, dryRun = false) {
  const state = await loadState(featureId, runDir)
  const priorFinalizedAt = state.run.finalized_at ?? null
  try {
    await finalizePhase7({ featureId, runDir, dryRun, state })
  } catch (error) {
    if (!(error instanceof OrchestratorSpawnSignal)) state.run.finalized_at = priorFinalizedAt
    await persistPhaseHalt({ featureId, runDir, phaseId: 'phase7', state, error })
    throw error
  }
}

async function finalizePhase7({ featureId, runDir, dryRun, state }) {
  state.run.wiki_generation = migrateLegacyWikiGeneration(state.run, runDir)
  if (!isPendingWikiResume(state.run) && !state.run.phase7_core_completed_at) {
    await runPhase7Core({ featureId, runDir, dryRun, state })
  }
  await runWikiInjectionHook({ featureId, runDir, state, phaseId: 'phase7' })
  if (!isTerminalWikiStatus(state.run.wiki_generation?.status)) return
  await completePhase7Finalization({ runDir, state })
  await saveState(state)
  await logPhase7Completion({ featureId, runDir })
}

async function runPhase7Core({ featureId, runDir, dryRun, state }) {
  const pendingReview = state.task.capability_draft_pending_review ?? null
  await assertRequestFulfillmentReady(featureId, runDir, state.run)
  const promoted = await promoteAndWriteFinalPlan({ featureId, runDir, state, pendingReview })
  await writeFinalizationCompanions({ featureId, runDir, pendingReview, ...promoted })
  state.task.current_phase = 'phase_7_finalization'
  clearPhaseHalt({ phaseId: 'phase7', state })
  await applyPostFinalizationHooks({ featureId, runDir, state, pendingReview })
  await sendPhase7Notifications({ featureId, runDir, state, dryRun, pendingReview })
  const stamped = new Date().toISOString()
  state.run.phase7_core_completed_at = stamped
  if (!state.run.plan_generated_at) state.run.plan_generated_at = stamped
  await saveState(state)
  await recordNonLlmUsage('phase7', 1, runDir)
}

// Parity-map persist + capability-draft-review promote gate + refine-evidence
// baseline write. Split out of runPhase7 (batch-8) purely to bring it under
// the 50-line function limit.
async function applyPostFinalizationHooks({ featureId, runDir, state, pendingReview }) {
  // Compatibility backstop (ADR 0025): phase 2.5 persists every decided answer
  // before dispatch, so by here the shard normally already carries it and this
  // is an idempotent no-op write. It stays for plans whose phase 2.5 predates
  // that change. The path is injectable so benchmarks never touch the committed
  // shards.
  if (isFeatureTypeResolutionPersistable(state.task)) {
    const parityMapDir = resolveParityMapDir(process.env)
    await persistFeatureTypeResolution(parityMapDir, featureId, {
      feature_type: state.task.feature_type,
      legacy_reference: state.task.legacy_reference ?? null,
      capability_applicability: state.task.capability_applicability,
    })
    console.log(`PHASE_7_PARITY_MAP_PERSISTED: ${join(parityMapDir, `${featureId}.json`)}`)
  }

  // Step 6 (plan 2026-07-18): the final-stage promote gate. If this run
  // CONSUMED a draft capability article (pendingReview), surface it + the
  // receipts it was grounded on for operator review, and promote draft->reviewed
  // ONLY on explicit confirmation (FQPO_PROMOTE_CONSUMED_DRAFTS). Never
  // auto-promotes; a no-op when no draft was consumed. Guarded so a promote
  // failure can never fail finalization.
  if (pendingReview) {
    try {
      const { finalizeConsumedDraftReview } = await import('../capability/capabilityDraftReview.mjs')
      const knowledgeDir = process.env.KNOWLEDGE_DIR || join(getSkillRoot(), '..', '..', 'knowledge')
      await finalizeConsumedDraftReview({
        pendingReview, featureId, runDir, knowledgeDir,
        mapDir: resolveParityMapDir(process.env), env: process.env,
      })
    } catch (error) {
      console.log(`CAPABILITY_DRAFT_REVIEW_HOOK_FAILED: ${error.message}`)
      await recordFailedStep(runDir, { phaseId: 'phase7', name: CAPABILITY_DRAFT_REVIEW_STEP, error })
    }
  }

  // refine-evidence-manifest (spec §5 step 6) — hashes of context/ +
  // coverage_spine.json; --refine's own no-op comparison (isRefineNoop) is
  // wired at the --refine call site, not here (phase 7 only records this
  // run's manifest as the baseline for the next refine). The capability
  // lifecycle fingerprint must be stamped HERE too: the next --refine compares
  // its hash SET against this baseline, and a missing key would make every
  // first refine after finalization look like an evidence change.
  await writeJson(
    join(runDir, 'refine_evidence_manifest.json'),
    await buildRefineEvidenceManifest(runDir, await capabilityLifecycleHashes(featureId, state.task)),
  )
}

// Feishu + (conditionally) Teams notification. Split out of runPhase7
// (batch-8) purely to bring it under the 50-line function limit.
async function sendPhase7Notifications({ featureId, runDir, state, dryRun, pendingReview }) {
  try {
    await notifyFeishu(featureId, runDir, dryRun, pendingReview)
    state.run.notification_pending = false
  } catch (error) {
    const notifyWarning = `FEISHU_NOTIFY_FAILED: ${sanitizePersistedError(error)}`
    state.run.notification_pending = {
      feature_id: featureId,
      channel: 'feishu',
      type: error.type ?? null,
      error: sanitizePersistedError(error),
      queued_at: new Date().toISOString(),
    }
    console.log(notifyWarning)
  }

  if (process.env.NOTIFY_TEAMS === 'true') {
    const summaryFile = join(runDir, 'context', `final_plan_summary_${featureId}.md`)
    try {
      await notifyTeams(featureId, summaryFile, '', dryRun, pendingReview, runDir)
    } catch (error) {
      console.log(`TEAMS_NOTIFY_FAILED: ${error.message}`)
      await recordFailedStep(runDir, { phaseId: 'phase7', name: TEAMS_NOTIFY_STEP, error })
    }
  }
}

// Final completion log lines. Split out of runPhase7 (batch-8) purely to
// bring it under the 50-line function limit.
async function logPhase7Completion({ featureId, runDir }) {
  const finalPath = join(runDir, 'qa_plan_final.md')
  console.log(`PHASE_7_COMPLETE: ${finalPath}`)
  const xmindmarkPath = join(runDir, 'qa_plan_final.xmindmark')
  if (await fileExists(xmindmarkPath)) {
    console.log(`PHASE_7_COMPLETE_XMINDMARK: ${xmindmarkPath}`)
    const xmindPath = xmindmarkPath.replace(/\.xmindmark$/, '.xmind')
    if (await fileExists(xmindPath)) console.log(`PHASE_7_COMPLETE_XMIND: ${xmindPath}`)
  }
  console.log('[wiki] Ingest advisory: run the following to feed lessons back into the wiki:')
  console.log(`[wiki]   bash skills/strategy-knowledge/scripts/run.sh collect --source qa-plan-orchestrator --run ${featureId}`)
  console.log(`[wiki]   bash skills/strategy-knowledge/scripts/run.sh compile --source qa-plan-orchestrator --run ${featureId}`)
}
