#!/usr/bin/env node
import { appendFile, rename, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { seedOutputDraftCopy } from './draftPaths/draftPathResolver.mjs'
import { writePhase4aBreakdown } from './promptDrafting/phase4aBreakdown.mjs'
import { recordNonLlmUsage } from '../../../../lib/cost-tracker/recordNonLlmUsage.mjs'
import { classifyReportState } from './workflowState/draftDiscovery.mjs'
import { isActiveStatus } from './workflowState/phaseOrder.mjs'
import { buildRequestFulfillmentModel } from './workflowState/requestModel.mjs'
import { getSkillRoot, loadState, resolveDefaultRunDir, saveState } from './workflowState/runStateIO.mjs'
import { DEFAULT_DEEP_RESEARCH_TOPICS, applyFigmaUrlSeed } from './workflowState/workflowStateDefaults.mjs'
import { buildRuntimeSetup } from './runtimeSetup/runtimeEnv.mjs'
import { buildWikiQueryTexts, formatWikiKnowledgeArtifact } from './knowledge/wikiHelpers.mjs'
import { convertMarkdownToXmindmark } from './xmind/xmindmarkConverter.mjs'
import { exportXMindFile } from './xmind/xmindExporter.mjs'
import { validateRequestFulfillmentStatus } from './context/contextRequestFulfillmentContract.mjs'
import { writeArtifactLookup } from './artifact/artifactLookup.mjs'
import { OrchestratorSpawnSignal } from './spawnAgents.mjs'
import { isKnowledgePromoteEnabled } from './knowledge/knowledgePromoteEnv.mjs'
import { copyFixtures, loadManifest, validateManifest } from './eval/evalFixtures.mjs'
import { generateFinalPlanSummaryFromRunDir } from './final/finalPlanSummary.mjs'
import { notifyFeishu, notifyTeams } from './notify/notify.mjs'
import {
  formatStructuredHalt,
  runValidations,
} from './postValidate/validationRunner.mjs'
import { isPhase3ResumeAfterDispatch } from './postValidate/postValidatePhase3.mjs'
import { applyPendingReviewNoticeAtBoundary } from './postValidate/draftBoundaryHelpers.mjs'
import { loadAuditSidecar } from './postValidate/auditSidecarShapeCheck.mjs'
import { logBypassEntries } from './postValidate/postValidatePhase5a.mjs'
import { validateDeepResearchArtifacts } from './postValidate/deepResearchArtifacts.mjs'
import {
  renderRequestFulfillmentMarkdown,
  loadRequestFulfillment,
  collectUnsatisfiedBlockingRequirements,
  updateRequestFulfillmentForPhase,
  mergeRequestFulfillment,
  assertRequestFulfillmentReady,
  isResolvedRequestStatus,
  buildFinalizationLineage,
} from './workflowState/requestFulfillmentTracking.mjs'
import {
  countLedgerRows,
  loadCoverageSpine,
  loadCoverageSpineOrThrow,
  toLedgerCandidate,
  buildLedgerMappingTable,
  resolveSpineMappingTable,
  loadCoverageLedgerDocument,
  buildSpineValidationChecks,
} from './spine/coverageLedgerMapping.mjs'
import { persistFeatureDecision, resolveParityMapDir } from './capability/parityMapStore.mjs'
import { buildEvidenceManifest } from './refine/evidenceManifest.mjs'
import { applyEvalFixtureIssueFilter } from './spawn/evalFixtureIssueFilter.mjs'
import { backfillAndRetrieveSiblings } from './spawn/siblingBackfill.mjs'
import { emitGestureLintArtifact } from './spawn/gestureLintArtifact.mjs'
import { isMainModule } from '../../../../lib/isMainModule.mjs'

// Moved to spawn/runSpawnPhase.mjs (batch-8, spawn/CLI domain seam):
// OrchestratorMaxAttemptsError. Was part of this module's public export
// surface — re-exported below (facade).
export { OrchestratorMaxAttemptsError } from './spawn/runSpawnPhase.mjs'

// Moved to final/xmindmarkCompanion.mjs (batch-8). Was part of this module's public
// export surface (refine.mjs dynamically imports it FROM runPhase.mjs) — re-exported below (facade).
export { writeXmindmarkCompanion } from './final/xmindmarkCompanion.mjs'

// Moved to draftPaths/draftPathResolver.mjs (batch-8, spawn/CLI domain seam):
// seedOutputDraftCopy. Was part of this module's public export surface —
// re-exported below (facade). Imported above only where still called from
// this file (runSpawnPhase).
export { seedOutputDraftCopy }

// Moved to spawn/runSpawnPhase.mjs (batch-8, spawn/CLI domain seam):
// PHASE_TO_GATE. Never exported.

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
      const { buildAdvisoryMessage } = await import('../../../strategy-knowledge/scripts/lib/advisory.mjs')
      console.log(buildAdvisoryMessage('qa-plan-orchestrator', featureId ?? ''))
    } catch { /* advisory module unavailable */ }
    return
  }

  console.log(`[wiki] Unrecognized injection result for ${featureId ?? ''}: ${JSON.stringify(result)}`)
}

export async function runPhaseCli(argv = process.argv.slice(2)) {
  const [phaseId, featureId, maybeRunDir, maybeFlag] = argv
  const dryRun = maybeFlag === '--dry-run' || maybeRunDir === '--dry-run'
  const runDir = (!maybeRunDir || maybeRunDir === '--dry-run')
    ? (featureId ? resolveDefaultRunDir(featureId) : '')
    : maybeRunDir

  if (!phaseId || !featureId) {
    console.error('Usage: runPhase.mjs <phase-id> <feature-id> [run-dir] [--dry-run]')
    process.exit(1)
  }

  if (process.env.EVAL_FIXTURES_DIR) {
    process.stderr.write(`[EVAL MODE] Running ${phaseId} against fixtures from ${process.env.EVAL_FIXTURES_DIR}\n`)
  }

  try {
    if (phaseId === 'phase0') {
      await runPhase0(featureId, runDir)
    } else if (phaseId === 'phase0_5') {
      const { runPhase0_5 } = await import('./runPhase0_5.mjs')
      await runPhase0_5(featureId, runDir)
    } else if (phaseId === 'phase1') {
      await runSpawnPhase(featureId, runDir, 'phase1')
    } else if (phaseId === 'phase2') {
      await runPhase2(featureId, runDir)
    } else if (phaseId === 'phase2_5') {
      const { runPhase2_5 } = await import('./runPhase2_5.mjs')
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
      const { runPhase4_5 } = await import('./runPhase4_5.mjs')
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
      // Inject knowledge into wiki (non-fatal; skipped in eval mode)
      if (process.env.EVAL_FIXTURES_DIR) {
        console.log('[wiki] Skipping knowledge injection in eval mode')
      } else try {
        const { injectKnowledge } = await import('../../../strategy-knowledge/scripts/lib/knowledgeInjector.mjs')
        const opts = state?.run?.wiki_pending_llm_output_file
          ? { llmOutputFile: state.run.wiki_pending_llm_output_file }
          : {}
        const result = await injectKnowledge('qa-plan-orchestrator', featureId, runDir, opts)
        await handleWikiInjectionResult(result, { state, featureId, runDir })
      } catch (importErr) {
        // Module import failure → fall back to advisory
        try {
          const { buildAdvisoryMessage } = await import('../../../strategy-knowledge/scripts/lib/advisory.mjs')
          console.log(buildAdvisoryMessage('qa-plan-orchestrator', featureId))
        } catch { /* advisory module unavailable — skip silently */ }
      }
    } else {
      throw new Error(`Unsupported phase: ${phaseId}`)
    }
  } catch (error) {
    if (error instanceof OrchestratorSpawnSignal) {
      process.stdout.write(`SPAWN_MANIFEST: ${error.manifestPath}\n`)
      process.exit(0)
    }
    console.error(error.message)
    process.exit(Number.isFinite(error.code) ? error.code : 1)
  }
}

// safeUrlDisplay moved to phase0/confluenceUrlSeed.mjs (batch-8) alongside applySeedConfluenceUrl.

// Moved to spawn/evalFixtureIssueFilter.mjs (batch-8, spawn/CLI domain seam):
// DEFECT_SECTION_RE, ISSUE_KEY_RE, buildExcludedIssueTypeSet, isExcludedIssueBullet,
// isExcludedIssueTableRow, applyEvalFixtureIssueFilter, rewritePhase1JiraRelatedIssuesArtifact.
// applyEvalFixtureIssueFilter was part of this module's public export surface —
// re-exported below (facade). rewritePhase1JiraRelatedIssuesArtifact was never
// exported; its only caller (spawnPhase1Agents) moved to spawn/spawnPhase1.mjs,
// which imports it directly from its physical home.
export { applyEvalFixtureIssueFilter }

// Moved to phase0/confluenceUrlSeed.mjs (batch-8). Was part of this module's public
// export surface — re-exported below (facade).
export { applySeedConfluenceUrl } from './phase0/confluenceUrlSeed.mjs'

// Moved to phase0/{runPhase0.mjs,wikiKnowledgeRetrieval.mjs} (batch-8): reindexKnowledgeCatalog,
// refreshAndPromoteKnowledge, runPhase0. reindexKnowledgeCatalog and refreshAndPromoteKnowledge
// were part of this module's public export surface — re-exported below (facade). runPhase0 was
// never exported; runPhaseCli imports it directly from its physical home.
export { reindexKnowledgeCatalog, refreshAndPromoteKnowledge } from './phase0/runPhase0.mjs'
import { runPhase0 } from './phase0/runPhase0.mjs'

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

// Moved to final/{featureTypeResolutionPersist->capability/,refineEvidenceManifest,
// phase7Finalization,phase7PlanPromotion}.mjs (batch-8): isFeatureTypeResolutionPersistable,
// persistFeatureTypeResolution, buildRefineEvidenceManifest, capabilityLifecycleHashes,
// runPhase7, selectPromotionSource. isFeatureTypeResolutionPersistable, persistFeatureTypeResolution,
// buildRefineEvidenceManifest, and selectPromotionSource were part of this module's public
// export surface — re-exported below (facade).
export { isFeatureTypeResolutionPersistable, persistFeatureTypeResolution } from './capability/featureTypeResolutionPersist.mjs'
export { buildRefineEvidenceManifest } from './final/refineEvidenceManifest.mjs'
export { selectPromotionSource } from './final/phase7PlanPromotion.mjs'
import { runPhase7 } from './final/phase7Finalization.mjs'

// Moved to spawn/runSpawnPhase.mjs (batch-8, spawn/CLI domain seam):
// runSpawnPhase (split into prepareSpawnPhaseEntry + dispatchSpawnPhase to
// clear the 50-line function limit), repairPoisonedCacheOnError,
// resolveMaxAttemptsCeiling, isCachedOutputResume. This is the highest-risk
// move in this batch: repairPoisonedCacheOnError's catch block contains one
// of the two `instanceof OrchestratorSpawnSignal` checks in this codebase
// (the other is runPhaseCli's own outer catch, below, unmoved). Protected by
// batch-8 step 22's characterization tests, landed BEFORE this move, per the
// project's mandatory ordering; the try/catch itself relocated byte-for-byte,
// never re-nested. runSpawnPhase, resolveMaxAttemptsCeiling, and
// isCachedOutputResume were part of this module's public export surface —
// re-exported below (facade). repairPoisonedCacheOnError was never exported.
export { runSpawnPhase, resolveMaxAttemptsCeiling, isCachedOutputResume } from './spawn/runSpawnPhase.mjs'
import { runSpawnPhase } from './spawn/runSpawnPhase.mjs'

// Moved to spawn/siblingBackfill.mjs (batch-8, spawn/CLI domain seam):
// readArtifactTextOrEmpty, backfillSiblingTaskPatch, backfillAndRetrieveSiblings.
// backfillAndRetrieveSiblings was part of this module's public export surface —
// re-exported below (facade). Imported above only where still called from
// this file (spawnPhase1Agents).
export { backfillAndRetrieveSiblings }

// Moved to spawn/spawnPhase1.mjs (batch-8, spawn/CLI domain seam):
// spawnPhase1Agents (split into buildPhase1SpawnHistory + finalizePhase1State
// to clear the 50-line function limit). Never exported; imported above only
// where still called from this file (runSpawnPhase).

// Moved to spawn/spawnPhase4a.mjs (batch-8, spawn/CLI domain seam):
// spawnPhase4aShards (split into planAndDispatchPhase4aShards +
// assemblePhase4aShardResults to clear the 50-line function limit),
// writePhase4aAssemblyLog, buildPhase4aAssemblyHeader. None was exported;
// imported above only where still called from this file (runSpawnPhase).

// Moved to spawn/spawnRoundFeedback.mjs (batch-8, spawn/CLI domain seam):
// loadSpawnRoundFeedback, prependSpawnRoundFeedback. Neither was exported;
// this file's own two call sites (inside spawnPhase4aShards/spawnPhase4cAgents)
// moved with those functions, so spawn/spawnPhase4a.mjs and
// spawn/spawnPhase4c.mjs now import them directly from their physical home.

// Moved to spawn/spawnPhase4c.mjs (batch-8, spawn/CLI domain seam):
// spawnPhase4cAgents (split into formPhase4cCompressGroups +
// dispatchAndApplyPhase4cGroups to clear the 50-line function limit),
// writeCompress4cDraft, writeCompress4cAudit, buildCompressGroupPrompt,
// findAndRenderBlock. None was exported; imported above only where still
// called from this file (runSpawnPhase).

// Moved to postValidate/runPostValidation.mjs (batch-8, postValidate domain
// seam): runPostValidation. Never exported.

// Moved to postValidate/postValidatePhase1.mjs (batch-8, postValidate domain
// seam step 8): postValidatePhase1, validateSupportingContextArtifacts.
// Neither was exported; imported above only where still called (runPostValidation).

// Moved to spine/coverageLedgerMapping.mjs (batch-8, postValidate domain seam):
// countLedgerRows, loadCoverageSpine, loadCoverageSpineOrThrow, toLedgerCandidate,
// buildLedgerMappingTable, resolveSpineMappingTable, loadCoverageLedgerDocument,
// buildSpineValidationChecks. All but toLedgerCandidate/loadCoverageLedgerDocument
// were part of this module's public export surface — re-exported below (facade).
export { countLedgerRows, loadCoverageSpine, loadCoverageSpineOrThrow, buildLedgerMappingTable, resolveSpineMappingTable, buildSpineValidationChecks }

// Moved to postValidate/postValidatePhase3.mjs (batch-8, postValidate domain
// seam): postValidatePhase3, preparePhase3Artifacts, isPhase3ResumeAfterDispatch.
// isPhase3ResumeAfterDispatch was part of this module's public export surface —
// re-exported below (facade). The other two were never exported.
export { isPhase3ResumeAfterDispatch }

// Moved to postValidate/postValidatePhase4a.mjs (batch-8, postValidate domain
// seam): postValidatePhase4a. Never exported.

// Moved to postValidate/postValidatePhase4c.mjs (batch-8, postValidate domain
// seam): postValidatePhase4c. Never exported.

// Moved to postValidate/draftBoundaryHelpers.mjs (batch-8, postValidate domain
// seam): toParseLintValidation, autoStripDeadFixtures, applyPendingReviewNoticeAtBoundary.
// applyPendingReviewNoticeAtBoundary was part of this module's public export
// surface — re-exported below (facade).
export { applyPendingReviewNoticeAtBoundary }

// Moved to postValidate/postValidatePhase4b.mjs (batch-8, postValidate domain
// seam): postValidatePhase4b. Never exported.

// Moved to postValidate/postValidatePhase5a.mjs (batch-8, postValidate domain
// seam): logBypassEntries. Was part of this module's public export surface —
// re-exported below (facade).
export { logBypassEntries }

// Moved to spawn/gestureLintArtifact.mjs (batch-8, spawn/CLI domain seam):
// emitGestureLintArtifact. Was part of this module's public export surface —
// re-exported below (facade). Imported above only where still called from
// this file (runSpawnPhase's phase5a dispatch).
export { emitGestureLintArtifact }

// Moved to postValidate/postValidatePhase5a.mjs (batch-8, postValidate domain seam):
// postValidatePhase5a. Never exported.

// Moved to postValidate/postValidatePhase5b.mjs (batch-8, postValidate domain seam):
// postValidatePhase5b. Never exported.

// Moved to postValidate/postValidatePhase6.mjs (batch-8, postValidate domain seam):
// postValidatePhase6. Never exported.


// Moved to postValidate/validationRunner.mjs (batch-8, postValidate service step 1):
// writePostValidationRecord, formatStructuredHalt, safeReadTask, safeReadFeatureId,
// archiveFailedRoundOutputs, writeRoundFeedbackArtifact, writeValidatorFeedbackArtifact,
// writeHaltArtifact, runValidations, assertValidation. formatStructuredHalt and
// runValidations were part of this module's public export surface — re-exported
// here (facade) so every existing consumer keeps working unchanged. The rest were
// never exported; imported above only where still called from this file.
export { formatStructuredHalt, runValidations }

// Moved to postValidate/auditSidecarShapeCheck.mjs (batch-8, postValidate
// domain seam): loadAuditSidecar, buildAuditSidecarShapeCheck. loadAuditSidecar
// was part of this module's public export surface — re-exported below (facade).
export { loadAuditSidecar }

// readRequiredText moved to postValidate/requiredTextReader.mjs (batch-8); imported above.
// selectPromotionSource moved to final/phase7PlanPromotion.mjs (batch-8); re-exported above.
// resolveDraftPath moved to draftPaths/draftPathResolver.mjs (batch-8, postValidate
// domain seam) -- the same physical home resolvePreviousDraftPath/findLatestPhaseDraftPath/
// normalizeDraftPath already live in (batch-6, seam 6.0). Re-exported below (facade) so
// every existing import -- production, test, and the dynamic import in
// xfAudit/featureKeywordBag.mjs -- keeps working unchanged; imported (not just re-exported)
// so selectPromotionSource (final/phase7PlanPromotion.mjs) and this file's remaining
// call sites keep working.
export { resolvePreviousDraftPath, findLatestPhaseDraftPath, resolveDraftPath } from './draftPaths/draftPathResolver.mjs'

// Moved to postValidate/postValidatePhase5a.mjs (batch-8, postValidate domain
// seam): PHASE5A_AUDIT_EXCLUDED_PREFIXES, listContextAuditRequirements.
// Neither was exported.

// Moved to postValidate/reviewDispositionParsing.mjs (batch-8, postValidate
// domain seam): extractReturnToPhase, extractDisposition, extractSection.
// None were exported; imported above only where still called from this file.

// Moved to phase0/phase0RequestArtifacts.mjs (batch-8). None were exported; not re-imported
// here (this file's only remaining phase0-related call site, runPhase0, also moved).

// Moved to workflowState/requestFulfillmentTracking.mjs (batch-8). Imported above.

// Moved to postValidate/deepResearchArtifacts.mjs (batch-8, postValidate service
// step 2): validateDeepResearchArtifacts, recoverResearchStep, researchArtifactFilename.
// Was part of this module's public export surface — re-exported below (facade).
export { validateDeepResearchArtifacts }

// Moved to postValidate/featureClassificationContext.mjs (batch-8, postValidate
// domain seam): buildDesignValidationContext, resolveFeatureClassification,
// buildCanonicalCompletenessContext. None were exported; imported above only
// where still called from this file.

// Moved to workflowState/requestFulfillmentTracking.mjs (batch-8): loadRequestFulfillment,
// collectUnsatisfiedBlockingRequirements, updateRequestFulfillmentForPhase, mergeExecutionLog,
// mergeRequestFulfillment, assertRequestFulfillmentReady, isResolvedRequestStatus,
// buildFinalizationLineage. None were exported from this module; imported above only
// where still called from this file.


// writePhase4aBreakdown moved to promptDrafting/phase4aBreakdown.mjs (batch-8,
// postValidate domain seam) — natural fit alongside buildPhase4aBreakdown,
// which it wraps. Was part of this module's public export surface —
// re-exported below (facade).
export { writePhase4aBreakdown } from './promptDrafting/phase4aBreakdown.mjs'

if (isMainModule(import.meta.url)) {
  runPhaseCli()
}
