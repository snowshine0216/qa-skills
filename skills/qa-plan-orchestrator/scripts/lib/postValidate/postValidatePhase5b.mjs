// Phase-5b post-validation and reconciliation acceptance boundary.
import { resolvePreviousDraftPath, resolveDraftPath, findLatestPhaseDraftPath } from '../draftPaths/draftPathResolver.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'
import {
  loadRequestFulfillment,
  collectUnsatisfiedBlockingRequirements,
} from '../workflowState/requestFulfillmentTracking.mjs'
import { collectRequiredAnalogRowIds, collectUnresolvedBlockingAnalogRowIds } from '../coveragePreservation/coverageLedger.mjs'
import { validateDraftCoveragePreservation } from '../coveragePreservation/coveragePreservationContract.mjs'
import { validateCheckpointAudit } from '../reviewContracts/checkpointAuditContract.mjs'
import { validateCheckpointDelta, validateCheckpointResolutionConsistency } from '../reviewContracts/checkpointDeltaContract.mjs'
import { validateJourneySynthesisTablePreservation } from '../reviewContracts/journeySynthesisContract.mjs'
import { validateClarificationCovering } from '../reviewContracts/clarificationCoveringContract.mjs'
import { validateExecutableSteps, validateNoDraftUsageSection } from '../reviewContracts/executableStepsContract.mjs'
import { validateRoundProgression, parseRoundFromDraftPath } from '../reviewContracts/phase5aAcceptanceGateContract.mjs'
import { loadDesignVocabulary } from '../promptDrafting/designVocabulary.mjs'
import {
  parseDraftRound,
  resolveReadableReviewRoundPaths,
  reviewRoundPaths,
} from '../reviewLoop/reviewRoundPaths.mjs'
import { writeArtifactLookup } from '../artifact/artifactLookup.mjs'
import { stampPreservationAuditState } from './materialOutputState.mjs'
import { runValidations } from './validationRunner.mjs'
import { formatStructuredHalt } from './structuredHalt.mjs'
import { readRequiredText } from './requiredTextReader.mjs'
import { applyPendingReviewNoticeAtBoundary } from './draftBoundaryHelpers.mjs'
import { loadAuditSidecar, buildAuditSidecarShapeCheck } from './auditSidecarShapeCheck.mjs'
import { extractDisposition } from './reviewDispositionParsing.mjs'
import { decidePhase5bCompletion, Phase5bReviewReturn } from './phase5bCompletionPolicy.mjs'
import { decideReviewTransition } from '../reviewLoop/reviewTransition.mjs'
import { loadCoverageLedgerDocument } from '../spine/coverageLedgerMapping.mjs'
import { runPhase5bReconciliation } from '../runPhase5bReconciliation.mjs'
import { archiveReviewRoundMaterials } from '../reviewLoop/archiveReviewRound.mjs'
import { buildPhase5bCompletionState } from './reviewCompletionState.mjs'
import { assertPhase5FoundationReadyUnlessSimplified } from '../generator/phase5FoundationGate.mjs'
import { completeRefactorRepair, pendingRefactorRepairOutputFiles } from '../reviewLoop/refactorRepairPaths.mjs'
import { clearStall, recordFailedAttempt } from '../stall/stallRule.mjs'
import { stallQuestion } from '../stall/stallQuestions.mjs'
import { failingCheckpointIds } from '../stall/checkpointFailures.mjs'
import { isBlockingCheckpoint, residualAdvanceTransition } from '../stall/phase5bResiduals.mjs'
import { assertOutlineLock } from '../outline/outlineLock.mjs'
import { assertCurrentPlanSpineCoverage } from '../spineEvidence/planSpineCoverageIo.mjs'
import { resolveAcceptedPhase5bDraftPath } from './phase5bDraftSelection.mjs'
import {
  assertReconciledPhase5bDraft,
  detachedPhase5bReconciliationState,
} from './reconciledPhase5bDraftValidation.mjs'
export { resolveAcceptedPhase5bDraftPath }
async function runPhase5bValidations(featureId, runDir, state, { checkpointAuditContent, checkpointDeltaContent, beforeContent, afterContent, draftPath }) {
  const coverageLedger = await loadCoverageLedgerDocument(featureId, runDir)
  const designVocab = await loadDesignVocabulary(runDir, featureId)
  const round = parseRoundFromDraftPath(draftPath)
  const roundPaths = reviewRoundPaths({ phaseId: 'phase5b', featureId, runDir, round })
  const repairOutputs = await pendingRefactorRepairOutputFiles({ phaseId: 'phase5b', runDir, round })
  const phase5bAuditSidecar = await loadAuditSidecar(runDir, 'phase5b', round, repairOutputs)
  await runValidations('phase5b', runDir, [
    { label: 'phase5b round progression', result: validateRoundProgression({ task: state.task, phaseId: 'phase5b', producedDraftPath: draftPath, expectedDraftPath: '' }) },
    { label: 'phase5b executable steps', result: validateExecutableSteps(afterContent, { designVocab }) },
    { label: 'phase5b clarification covering', result: validateClarificationCovering({ featureId, runDir, planText: afterContent }) },
    { label: 'phase5b reviewed coverage preservation', result: validateDraftCoveragePreservation(beforeContent, afterContent, { auditSidecar: phase5bAuditSidecar }) },
    { label: 'phase5b journey synthesis preservation', result: validateJourneySynthesisTablePreservation(beforeContent, afterContent, { auditSidecar: phase5bAuditSidecar }) },
    { label: 'phase5b checkpoint audit', result: validateCheckpointAudit(checkpointAuditContent, {
      requiredAnalogRowIds: collectRequiredAnalogRowIds(coverageLedger?.candidates || []),
      unresolvedBlockingAnalogRowIds: collectUnresolvedBlockingAnalogRowIds(coverageLedger?.candidates || []),
    }) },
    { label: 'phase5b checkpoint delta', owner: 'phase5b-reviewer', result: validateCheckpointDelta(checkpointDeltaContent, { requireOwnership: true }) },
    { label: 'phase5b checkpoint audit/delta consistency', owner: 'phase5b-reviewer', result: validateCheckpointResolutionConsistency(checkpointAuditContent, checkpointDeltaContent) },
    { label: 'phase5b draft usage section', result: validateNoDraftUsageSection(afterContent) },
    ...buildAuditSidecarShapeCheck('phase5b audit sidecar shape', phase5bAuditSidecar),
  ], {
    failedOutputFiles: [...Object.values(roundPaths), ...repairOutputs],
  })
  if (state.task.spine_coverage_contract_version === 1) {
    await assertCurrentPlanSpineCoverage({ runDir, planPath: draftPath, planText: afterContent })
  }
  const requestFulfillment = await loadRequestFulfillment(featureId, runDir)
  const unsatisfiedBlockingRequirements = collectUnsatisfiedBlockingRequirements(requestFulfillment)
  if (unsatisfiedBlockingRequirements.length > 0) {
    throw new Error(`phase5b cannot recommend shipment while blocking request requirements remain unsatisfied: ${unsatisfiedBlockingRequirements.join(', ')}`)
  }
  return Object.values(roundPaths).concat(repairOutputs)
}
// Task 3.4b: "phase 5b reconciliation surfaces the round's merges to the
// operator" (spec §4). The merges are the phase5a round's own
// coverage-preservation audit sidecar — the review/refactor loop that just
// ran, immediately upstream of this checkpoint.
//
// Task 3.4b fix-round-1 (Critical review finding): this round is resolved
// INDEPENDENTLY of `beforePath`, not from it. `beforePath` comes from
// resolvePreviousDraftPath, which special-cases task.return_to_phase ===
// 'phase5b' (the state set after every "return phase5b" checkpoint
// verdict — references/review-rubric-phase5b.md:46, gated by the
// `rerunRequested` check above) to return task.latest_draft_path — the
// PREVIOUS phase5b draft (e.g. qa_plan_phase5b_r1.md, or a
// _r1_reconciled.md sibling), not a phase5a draft at all. Parsing "the
// phase5a round" out of that path on a phase5b self-loop (round 2+)
// silently extracted a phase5b round number instead (or 0 for the
// _reconciled.md case, which parseRoundFromDraftPath's `_r(\d+)\.md$`
// pattern does not match), surfacing a stale/wrong phase5a sidecar.
// findLatestPhaseDraftPath(runDir, 'phase5a') is the same loop-independent
// primitive resolvePreviousDraftPath itself falls back to on a first
// phase5b round (previousMap.phase5b === 'phase5a') — reusing it directly
// here removes the self-loop special case from the picture entirely, so
// "the phase5a round that fed this phase5b sequence" is correct whether
// this is the first phase5b round or a self-loop round N.
// Precomputed into named variables (not inlined) so this read stays
// distinct, by inspection, from this phase's own
// loadAuditSidecar(runDir, 'phase5b', ...) call above, and so it does not
// collide with runPhase.auditSidecar.test.mjs's source-pin test asserting
// exactly 3 inline loadAuditSidecar(runDir, '<phase>', parseRoundFromDraftPath(...))
// call sites.
async function reconcilePhase5b(featureId, runDir, state, draftPath, checkpointDeltaPath) {
  const phase5aDraftPath = await findLatestPhaseDraftPath(runDir, 'phase5a')
  const phase5aMergesRound = parseRoundFromDraftPath(phase5aDraftPath)
  const phase5aMergesSidecar = await loadAuditSidecar(runDir, 'phase5a', phase5aMergesRound)

  // Item 005 (AC-WIRE-4): non-fatal reconciliation pass. Failure logs but proceeds.
  try {
    const result = await runPhase5bReconciliation(featureId, runDir, {
      draftPath,
      state: detachedPhase5bReconciliationState(state),
      phase5aMergesSidecar,
      checkpointDeltaPath,
    })
    return result.reconciledDraftPath || draftPath
  } catch (err) {
    console.warn(`[phase5b-reconcile] non-fatal error: ${err && err.message ? err.message : err}; proceeding with un-reconciled draft.`)
    return draftPath
  }
}
async function enforcePhase5bDraftChange({
  beforeContent,
  afterContent,
  checkpointDeltaContent,
  checkpointAuditPath,
  checkpointDeltaPath,
  beforePath,
  draftPath,
  featureId,
  runDir,
}) {
  if (beforeContent !== afterContent || /^\s*[-*]\s*accept\s*$/mi.test(checkpointDeltaContent)) return
  await archiveReviewRoundMaterials({ phaseId: 'phase5b', featureId, runDir, round: parseDraftRound(draftPath) })
  throw new Error(formatStructuredHalt({
    phaseId: 'phase5b',
    reason: 'phase5b-no-diff',
    expectedInput: beforePath,
    expectedOutput: `${draftPath} (must differ from EXPECTED_INPUT when the disposition is not 'accept')`,
    nextAction: `Either edit ${draftPath} to address findings in ${checkpointAuditPath}, or set the Final Disposition in ${checkpointDeltaPath} to '- accept', then run with --resume.`,
  }))
}

// Stall rule (#958) + residual rule (#961): a review round that returns to 5b
// with the same failing checkpoint set as the previous round stops iterating.
// A non-blocking set is published as residual findings (advance); a set with a
// blocking (coverage/layering) checkpoint is a Stall halt. A changed set keeps
// iterating under the existing cap. Returns the transition to apply.
async function applyPhase5bStallRule({ runDir, transition, checkpointAuditContent }) {
  if (transition.action !== 'self_loop') {
    await clearStall({ runDir, phaseId: 'phase5b' })
    return transition
  }
  const ids = failingCheckpointIds(checkpointAuditContent)
  const reasonCode = 'PHASE5B_CHECKPOINTS_RECURRING'
  const stall = await recordFailedAttempt({
    runDir, phaseId: 'phase5b', reasonCode, ids,
    question: stallQuestion({ phaseId: 'phase5b', reasonCode }),
  })
  if (!stall) return transition
  if (ids.some(isBlockingCheckpoint)) throw stall
  await clearStall({ runDir, phaseId: 'phase5b' })
  return residualAdvanceTransition(stall.stall.ids)
}

export async function postValidatePhase5b(featureId, runDir, state) {
  const phase5aDraftPath = await findLatestPhaseDraftPath(runDir, 'phase5a')
  await assertPhase5FoundationReadyUnlessSimplified({ featureId, runDir, draftPath: phase5aDraftPath, task: state.task })
  const draftPath = await resolveDraftPath(state.task, runDir, 'phase5b')
  const { reviewNotes: checkpointAuditPath, reviewDelta: checkpointDeltaPath } =
    await resolveReadableReviewRoundPaths({
      phaseId: 'phase5b',
      featureId,
      runDir,
      round: parseDraftRound(draftPath),
    })
  const beforePath = await resolvePreviousDraftPath(state.task, runDir, 'phase5b', { excludePath: draftPath })
  const [checkpointAuditContent, checkpointDeltaContent, beforeContent, rawAfterContent] = await Promise.all([
    readRequiredText(checkpointAuditPath),
    readRequiredText(checkpointDeltaPath),
    readRequiredText(beforePath),
    readRequiredText(draftPath),
  ])
  const afterContent = await applyPendingReviewNoticeAtBoundary(draftPath, rawAfterContent, state.task, featureId)
  // #964 outline lock: 5b may change scenarios, never the approved tree. The
  // round is refused before any state is saved, so the previous draft is kept.
  await assertOutlineLock({ runDir, task: state.task, content: afterContent, phaseId: 'phase5b', detail: `Refused ${draftPath}; the previous draft is kept.` })
  // On 'accept' verdict (e.g. "- accept" in Final Disposition) the orchestrator may pass through the draft unchanged
  await enforcePhase5bDraftChange({
    beforeContent, afterContent, checkpointDeltaContent, checkpointAuditPath,
    checkpointDeltaPath, beforePath, draftPath, featureId, runDir,
  })

  const validatedOutputFiles = await runPhase5bValidations(featureId, runDir, state, { checkpointAuditContent, checkpointDeltaContent, beforeContent, afterContent, draftPath })
  const reconciledDraftPath = await reconcilePhase5b(featureId, runDir, state, draftPath, checkpointDeltaPath)
  await assertReconciledPhase5bDraft({
    featureId, runDir, state, draftPath, reconciledDraftPath,
  })

  const reviewedTransition = decideReviewTransition({
    currentPhase: 'phase5b',
    disposition: extractDisposition(checkpointDeltaContent, ['## Final Disposition']),
  })
  if (reviewedTransition.action === 'halt') throw new Error(`HALT_REVIEW_TRANSITION: ${reviewedTransition.reasonCode}`)
  const transition = await applyPhase5bStallRule({ runDir, transition: reviewedTransition, checkpointAuditContent })
  const nextState = buildPhase5bCompletionState(state, {
    transition, completedAt: new Date().toISOString(),
    draftPath: resolveAcceptedPhase5bDraftPath({ draftPath, reconciledDraftPath }),
  })
  nextState.task.phase5b_residual_checkpoints = transition.residual_checkpoints ?? []
  await stampPreservationAuditState({
    phaseId: 'phase5b', featureId, runDir, task: nextState.task, round: parseDraftRound(draftPath),
  })
  await writeArtifactLookup(featureId, runDir)
  await saveState(nextState)
  await completeRefactorRepair({ phaseId: 'phase5b', runDir, outputFiles: validatedOutputFiles })
  const completion = decidePhase5bCompletion({ transition })
  if (completion.announceComplete) console.log('PHASE_5B_COMPLETE')
  if (completion.dispatchNextRound) throw new Phase5bReviewReturn()
}
