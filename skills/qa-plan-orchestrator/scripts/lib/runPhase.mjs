#!/usr/bin/env node
import { appendFile, rename, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { seedOutputDraftCopy } from './draftPaths/draftPathResolver.mjs'
import { writePhase4aBreakdown } from './promptDrafting/phase4aBreakdown.mjs'
import { classifyReportState } from './workflowState/draftDiscovery.mjs'
import { isActiveStatus } from './workflowState/phaseOrder.mjs'
import { buildRequestFulfillmentModel } from './workflowState/requestModel.mjs'
import { getSkillRoot, resolveDefaultRunDir } from './workflowState/runStateIO.mjs'
import { DEFAULT_DEEP_RESEARCH_TOPICS, applyFigmaUrlSeed } from './workflowState/workflowStateDefaults.mjs'
import { buildRuntimeSetup } from './runtimeSetup/runtimeEnv.mjs'
import { buildWikiQueryTexts, formatWikiKnowledgeArtifact } from './knowledge/wikiHelpers.mjs'
import { convertMarkdownToXmindmark } from './xmind/xmindmarkConverter.mjs'
import { exportXMindFile } from './xmind/xmindExporter.mjs'
import { validateRequestFulfillmentStatus } from './context/contextRequestFulfillmentContract.mjs'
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
import { dispatchPhase } from './cli/phaseDispatch.mjs'
import { isMainModule } from '../../../../lib/isMainModule.mjs'

// --- Facade re-exports (batch 1-8) ---
// runPhase.mjs is the pre-decomposition monolith's re-export facade: every
// name below was part of its public export surface and now physically
// lives in a leaf module, imported from there. The facade stays until
// batch 9 removes it; nothing may newly import THROUGH it. Two re-exports
// below carry a load-bearing dynamic-import dependency, flagged inline —
// everything else is a routine "moved here, still re-exported" fact.
export { OrchestratorMaxAttemptsError } from './spawn/runSpawnPhase.mjs'
// refine.mjs dynamically imports writeXmindmarkCompanion FROM this file — keep this re-export.
export { writeXmindmarkCompanion } from './final/xmindmarkCompanion.mjs'
export { seedOutputDraftCopy }
export { handleWikiInjectionResult } from './cli/phaseDispatch.mjs'

// runPhaseCli's dispatch table (the phase-id -> handler if/else chain, the
// phase7 wiki-injection follow-up, handleWikiInjectionResult, and runPhase2)
// moved to cli/phaseDispatch.mjs (batch-8, spawn/CLI domain seam) — see that
// file's header comment for why runPhaseCli itself, and its outer catch
// (the OTHER `instanceof OrchestratorSpawnSignal` check), stay resident
// here instead of moving too. Throws from dispatchPhase (including a fresh
// OrchestratorSpawnSignal) propagate straight through this try, unmodified.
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
    await dispatchPhase(phaseId, featureId, runDir, dryRun)
  } catch (error) {
    if (error instanceof OrchestratorSpawnSignal) {
      process.stdout.write(`SPAWN_MANIFEST: ${error.manifestPath}\n`)
      process.exit(0)
    }
    console.error(error.message)
    process.exit(Number.isFinite(error.code) ? error.code : 1)
  }
}

export { applyEvalFixtureIssueFilter } // spawn/evalFixtureIssueFilter.mjs
export { applySeedConfluenceUrl } from './phase0/confluenceUrlSeed.mjs'
export { reindexKnowledgeCatalog, refreshAndPromoteKnowledge } from './phase0/runPhase0.mjs'
export { isFeatureTypeResolutionPersistable, persistFeatureTypeResolution } from './capability/featureTypeResolutionPersist.mjs'
export { buildRefineEvidenceManifest } from './final/refineEvidenceManifest.mjs'
export { selectPromotionSource } from './final/phase7PlanPromotion.mjs'
// runSpawnPhase, resolveMaxAttemptsCeiling, isCachedOutputResume: spawn/runSpawnPhase.mjs
// (repairPoisonedCacheOnError's instanceof OrchestratorSpawnSignal catch lives there —
// see that file's header for the signal-propagation invariant this move protects).
export { runSpawnPhase, resolveMaxAttemptsCeiling, isCachedOutputResume } from './spawn/runSpawnPhase.mjs'
export { backfillAndRetrieveSiblings } // spawn/siblingBackfill.mjs
export { countLedgerRows, loadCoverageSpine, loadCoverageSpineOrThrow, buildLedgerMappingTable, resolveSpineMappingTable, buildSpineValidationChecks } // spine/coverageLedgerMapping.mjs
export { isPhase3ResumeAfterDispatch } // postValidate/postValidatePhase3.mjs
export { applyPendingReviewNoticeAtBoundary } // postValidate/draftBoundaryHelpers.mjs
export { logBypassEntries } // postValidate/postValidatePhase5a.mjs
export { emitGestureLintArtifact } // spawn/gestureLintArtifact.mjs
export { formatStructuredHalt, runValidations } // postValidate/validationRunner.mjs
export { loadAuditSidecar } // postValidate/auditSidecarShapeCheck.mjs
// resolveDraftPath's re-export is also load-bearing for the dynamic import in
// xfAudit/featureKeywordBag.mjs, not just static consumers.
export { resolvePreviousDraftPath, findLatestPhaseDraftPath, resolveDraftPath } from './draftPaths/draftPathResolver.mjs'
export { validateDeepResearchArtifacts } // postValidate/deepResearchArtifacts.mjs
export { writePhase4aBreakdown } from './promptDrafting/phase4aBreakdown.mjs'

if (isMainModule(import.meta.url)) {
  runPhaseCli()
}
