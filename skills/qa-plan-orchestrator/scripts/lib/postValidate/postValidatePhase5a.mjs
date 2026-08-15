// Phase-5a post-validation, extracted out of runPhase.mjs (batch-8, postValidate
// domain seam). Depends on the shared postValidate infra already physically
// homed in the adjacent postValidate and workflow modules.
import { extractBypassEntries, getAdvisorySection } from '../qaPlanGrammar/advisoryStatusGrammar.mjs'
import { appendBypassAuditLog } from '../workflowState/workflowStateDefaults.mjs'
import { resolvePreviousDraftPath, resolveDraftPath } from '../draftPaths/draftPathResolver.mjs'
import { updateLatestDraftMetadata } from '../workflowState/draftDiscovery.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'
import { stampPreservationAuditState } from './materialOutputState.mjs'
import {
  parseDraftRound,
  resolveReadableReviewRoundPaths,
} from '../reviewLoop/reviewRoundPaths.mjs'
import { isExhaustiveMode } from '../promptDrafting/exhaustiveDraftEnv.mjs'
import { isDraftOverPriorityBudget } from '../promptDrafting/priorityBudget.mjs'
import { parseRoundFromDraftPath } from '../reviewContracts/phase5aAcceptanceGateContract.mjs'
import { validateCoverageCompletenessLensAudit } from '../coveragePreservation/coverageCompletenessLensAuditContract.mjs'
import { writeArtifactLookup } from '../artifact/artifactLookup.mjs'
import { runValidations } from './validationRunner.mjs'
import { formatStructuredHalt } from './structuredHalt.mjs'
import { readRequiredText } from './requiredTextReader.mjs'
import { applyPendingReviewNoticeAtBoundary } from './draftBoundaryHelpers.mjs'
import { extractDisposition } from './reviewDispositionParsing.mjs'
import { applyReviewTransition, decideReviewTransition } from '../reviewLoop/reviewTransition.mjs'
import { archiveReviewRoundMaterials } from '../reviewLoop/archiveReviewRound.mjs'
import { isPhase5aReviewSeedEnabled } from '../promptDrafting/phase5aReviewSeedEnv.mjs'
import { assertPhase5aSeedEvidenceIntact } from './phase5aSeedPostValidate.mjs'
import { buildPhase5aValidationBundle } from './phase5aValidationBundle.mjs'
import { loadAuditSidecar, buildAuditSidecarShapeCheck } from './auditSidecarShapeCheck.mjs'
import { writeFoundationalReadinessCertificate } from '../reviewContracts/foundationalReadinessStore.mjs'
import {
  assertReplayDraftDigest,
  LegacyReviewRevalidationError,
  resolveReplayProtectedDraftPath,
} from '../reviewLoop/revalidateCurrentBoundary.mjs'
import { listContextAuditRequirements } from '../reviewContracts/foundationalEvidenceInputs.mjs'
import { completeRefactorRepair, pendingRefactorRepairOutputFiles } from '../reviewLoop/refactorRepairPaths.mjs'
import { isLegacyBoundaryReplay, shouldCertifyPhase5a } from '../reviewLoop/legacyBoundaryReplayPolicy.mjs'
import { decidePhase5aCompletion } from './phase5aCompletionPolicy.mjs'

export function logBypassEntries(run, phaseId, reviewDeltaContent) {
  if (!run || typeof run !== 'object') return
  const bypassEntries = extractBypassEntries(getAdvisorySection(reviewDeltaContent))
  for (const entry of bypassEntries) {
    appendBypassAuditLog(run, phaseId, entry.findingId, entry.reviewerId, entry.reason)
  }
}

function resolveOverLensBudget(task, afterContent) {
  return isExhaustiveMode(task) ? false : isDraftOverPriorityBudget(afterContent, task?.priority_budget)
}

async function runPhase5aValidations(featureId, runDir, state, ctx, options = {}) {
  const auditReqs = await listContextAuditRequirements(runDir, featureId)
  const overLensBudget = resolveOverLensBudget(state.task, ctx.afterContent)
  const afterPath = ctx.afterPath
  const round = parseRoundFromDraftPath(afterPath)
  const repairOutputs = await pendingRefactorRepairOutputFiles({ phaseId: 'phase5a', runDir, round })
  const phase5aAuditSidecar = await loadAuditSidecar(runDir, 'phase5a', round, repairOutputs)
  const advisoryContext = { run: state.run, phaseId: 'phase5a' }
  const lensAuditCheck = { label: 'phase5a coverage completeness lens audit', result: validateCoverageCompletenessLensAudit(ctx.reviewNotesContent, { overBudget: overLensBudget }), advisoryContext }
  const bundle = await buildPhase5aValidationBundle(
    featureId, runDir, state, { ...ctx, auditReqs, phase5aAuditSidecar, lensAuditCheck },
  )
  await runValidations('phase5a', runDir, [
    ...bundle.checks,
    ...buildAuditSidecarShapeCheck('phase5a audit sidecar shape', phase5aAuditSidecar, advisoryContext),
  ], {
    failedOutputFiles: bundle.failedOutputFiles,
    haltReviewerFailures: options.haltReviewerFailures,
    protectedOutputFiles: options.protectedOutputFiles || [],
  })
  return bundle
}

async function haltPhase5aNoDiff(args) {
  const {
    featureId, runDir, round, beforePath, afterPath, reviewNotesPath, reviewDeltaPath, seedEnabled,
  } = args
  await archiveReviewRoundMaterials({
    phaseId: 'phase5a', featureId, runDir, round, includePhase5aSeeds: seedEnabled,
  })
  throw new Error(formatStructuredHalt({
    phaseId: 'phase5a',
    reason: 'phase5a-no-diff',
    expectedInput: beforePath,
    expectedOutput: `${afterPath} (must differ from EXPECTED_INPUT when the disposition is not 'accept')`,
    nextAction: `Either edit ${afterPath} to address findings in ${reviewNotesPath}, or set the Final Disposition in ${reviewDeltaPath} to '- accept', then run with --resume.`,
  }))
}

async function finalizePhase5aSuccess({ featureId, runDir, state, afterPath, reviewDeltaContent, round, validationBundle }) {
  const nextRun = { ...state.run, bypass_audit_log: [...(state.run.bypass_audit_log || [])] }
  logBypassEntries(nextRun, 'phase5a', reviewDeltaContent)
  const baseTask = { ...state.task, current_phase: 'phase_5a_review_refactor' }
  const legacyReplay = isLegacyBoundaryReplay(baseTask)
  const transition = decideReviewTransition({
    currentPhase: 'phase5a',
    disposition: extractDisposition(reviewDeltaContent, ['## Verdict After Refactor', '## Final Disposition']),
  })
  if (transition.action === 'halt') throw new Error(`HALT_REVIEW_TRANSITION: ${transition.reasonCode}`)
  const shouldCertify = shouldCertifyPhase5a(baseTask, transition)
  const nextTask = legacyReplay
    ? {
      ...applyReviewTransition(baseTask, { action: 'self_loop', currentPhase: 'phase5b', nextPhase: 'phase5b', reasonCode: 'legacy_review_boundary_revalidated' }),
      rerun_active_for_phase: '',
      legacy_review_backedge_migration: { ...baseTask.legacy_review_backedge_migration, status: 'boundary_revalidated' },
    }
    : applyReviewTransition(baseTask, transition)
  updateLatestDraftMetadata(nextTask, afterPath, 'phase5a')
  nextRun.review_completed_at = new Date().toISOString()
  await stampPreservationAuditState({
    phaseId: 'phase5a', featureId, runDir, task: nextTask, round,
  })
  await writeArtifactLookup(featureId, runDir)
  if (shouldCertify) {
    await writeFoundationalReadinessCertificate({
      runDir,
      input: { ...validationBundle.foundationalCertificateInput, certifiedAt: new Date().toISOString() },
      readiness: validationBundle.foundationalReadiness,
    })
  }
  await saveState({ ...state, task: nextTask, run: nextRun })
  await completeRefactorRepair({
    phaseId: 'phase5a', runDir, outputFiles: validationBundle.failedOutputFiles,
  })
  const completion = decidePhase5aCompletion({ shouldCertify, transition })
  if (completion.announceComplete) {
    console.log('PHASE_5A_COMPLETE')
  }
  if (completion.haltReason) {
    throw new Error(formatStructuredHalt({
      phaseId: 'phase5a',
      reason: completion.haltReason,
      expectedInput: afterPath,
      expectedOutput: `${afterPath} remains the current Phase 5a draft; do not enter phase5b`,
      nextAction: 'Review still returned phase5a. Run with --resume to dispatch the next phase5a review round.',
    }))
  }
}

export async function postValidatePhase5a(featureId, runDir, state) {
  const afterPath = await resolveDraftPath(state.task, runDir, 'phase5a')
  const beforePath = await resolvePreviousDraftPath(state.task, runDir, 'phase5a', { excludePath: afterPath })
  const round = parseDraftRound(afterPath)
  const { reviewNotes: reviewNotesPath, reviewDelta: reviewDeltaPath } =
    await resolveReadableReviewRoundPaths({ phaseId: 'phase5a', featureId, runDir, round })
  const reviewNotesContent = await readRequiredText(reviewNotesPath)
  const reviewDeltaContent = await readRequiredText(reviewDeltaPath)
  const beforeContent = await readRequiredText(beforePath)
  const replay = state.task.review_transition?.action === 'revalidate_current'
  const rawAfterContent = await readRequiredText(afterPath)
  if (replay) await assertReplayDraftDigest(runDir, state.task)
  const afterContent = replay ? rawAfterContent : await applyPendingReviewNoticeAtBoundary(
    afterPath, rawAfterContent, state.task, featureId,
  )
  const seedEnabled = isPhase5aReviewSeedEnabled(state.task)
  if (seedEnabled) {
    await assertPhase5aSeedEvidenceIntact({ featureId, runDir, round, reviewNotesContent })
  }
  if (beforeContent === afterContent && !/^\s*[-*]\s*accept\s*$/mi.test(reviewDeltaContent)) {
    if (replay) throw new LegacyReviewRevalidationError(new Error('phase5a-no-diff'))
    await haltPhase5aNoDiff({
      featureId, runDir, round, beforePath, afterPath, reviewNotesPath, reviewDeltaPath, seedEnabled,
    })
  }
  try {
    const protectedOutputFiles = replay
      ? [await resolveReplayProtectedDraftPath(runDir, state.task, afterPath)]
      : []
    const validationBundle = await runPhase5aValidations(featureId, runDir, state, {
      reviewNotesContent, reviewDeltaContent, reviewNotesPath, beforeContent, beforePath,
      afterContent, afterPath,
    }, {
      haltReviewerFailures: replay,
      protectedOutputFiles,
    })
    await finalizePhase5aSuccess({
      featureId, runDir, state, afterPath, reviewDeltaContent, round, validationBundle,
    })
  } catch (error) {
    if (replay) throw new LegacyReviewRevalidationError(error)
    throw error
  }
}
