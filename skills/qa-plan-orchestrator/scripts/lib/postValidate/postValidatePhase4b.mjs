import { loadVerifiedExecutableQualityProof } from '../spineEvidence/spineProjectionIo.mjs'
// Phase-4b post-validation, extracted out of runPhase.mjs (batch-8, postValidate
// domain seam). Depends on the shared postValidate infra already physically
// homed: resolveDraftPath/resolvePreviousDraftPath, draftBoundaryHelpers
// (batch-8 step 13), featureClassificationContext (batch-8 step 11),
// runValidations (batch-8 step 1), readRequiredText (batch-8 step 2).
import { resolvePreviousDraftPath, resolveDraftPath } from '../draftPaths/draftPathResolver.mjs'
import { updateLatestDraftMetadata } from '../workflowState/draftDiscovery.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'
import { validateDraftCoveragePreservation } from '../coveragePreservation/coveragePreservationContract.mjs'
import { validatePhase4bCategoryLayering, validateCanonicalLayerCompleteness } from '../layeringContracts/phase4bLayeringContract.mjs'
import { validateJourneySynthesisTablePresent, validateJourneySynthesisTablePreservation, validateE2EMinimum } from '../reviewContracts/journeySynthesisContract.mjs'
import { validateExecutableSteps, validateXMindMarkHierarchy, validateNoDraftUsageSection, validateInternalStateInvariants } from '../reviewContracts/executableStepsContract.mjs'
import { validateRoundProgression } from '../reviewContracts/phase5aAcceptanceGateContract.mjs'
import { validatePreRequisitesPlan } from '../reviewContracts/sourceAccountingContract.mjs'
import { loadDesignVocabulary } from '../promptDrafting/designVocabulary.mjs'
import { isExhaustiveMode } from '../promptDrafting/exhaustiveDraftEnv.mjs'
import { runValidations } from './validationRunner.mjs'
import { readRequiredText } from './requiredTextReader.mjs'
import { applyPendingReviewNoticeAtBoundary, autoStripDeadFixtures } from './draftBoundaryHelpers.mjs'
import { buildDesignValidationContext, resolveFeatureClassification, buildCanonicalCompletenessContext } from './featureClassificationContext.mjs'
import { writeArtifactLookup } from '../artifact/artifactLookup.mjs'

export async function postValidatePhase4b(runDir, state) {
  const featureId = state.task.feature_id
  const beforePath = await resolvePreviousDraftPath(state.task, runDir, 'phase4b')
  const draftPath = await resolveDraftPath(state.task, runDir, 'phase4b')
  const [beforeContent, rawContent] = await Promise.all([
    readRequiredText(beforePath),
    readRequiredText(draftPath),
  ])
  const content = await applyPendingReviewNoticeAtBoundary(
    draftPath,
    await autoStripDeadFixtures(draftPath, rawContent, 'phase4b'),
    state.task,
    featureId,
  )
  const designVocab = await loadDesignVocabulary(runDir, featureId)
  const strictSpineProof = await loadVerifiedExecutableQualityProof({ runDir, featureId, task: state.task, planText: content })
  // Item 003 (RD-Q1): exhaustive mode defers the JST-present check from 4a to 4b — the
  // compressed draft's titles are now final, so 4b is where a NEW JST must actually exist.
  // Legacy path is unchanged (no presence check at 4b; 4a's check already ran).
  // Item 003 fix round 1 (finding 1): reads the STICKY task.drafting_mode stamp, never live env.
  const exhaustive = isExhaustiveMode(state.task)
  const jstPresentCheck = exhaustive
    ? [{ label: 'phase4b journey synthesis table', result: validateJourneySynthesisTablePresent(content, { featureClassification: resolveFeatureClassification(state.task) }) }]
    : []
  await runValidations('phase4b', runDir, [
    { label: 'phase4b round progression', result: validateRoundProgression({ task: state.task, phaseId: 'phase4b', producedDraftPath: draftPath, expectedDraftPath: '' }) },
    { label: 'phase4b coverage preservation', result: validateDraftCoveragePreservation(beforeContent, content, { allowTopLayerChange: true }) },
    { label: 'phase4b journey synthesis preservation', result: validateJourneySynthesisTablePreservation(beforeContent, content) },
    ...jstPresentCheck,
    { label: 'phase4b category layering', result: validatePhase4bCategoryLayering(content, buildDesignValidationContext(state.task)) },
    { label: 'phase4b canonical layer completeness', result: validateCanonicalLayerCompleteness(content, buildCanonicalCompletenessContext(state.task)) },
    { label: 'phase4b hierarchy', result: validateXMindMarkHierarchy(content) },
    { label: 'phase4b executable steps', result: validateExecutableSteps(content, { designVocab, strictSpineProof }) },
    { label: 'phase4b internal state invariants', result: validateInternalStateInvariants(content, { designVocab }) },
    { label: 'phase4b e2e minimum', result: validateE2EMinimum(content, { featureClassification: resolveFeatureClassification(state.task) }) },
    { label: 'phase4b draft usage section', result: validateNoDraftUsageSection(content) },
    { label: 'phase4b pre-requisites', result: validatePreRequisitesPlan(content) },
  ])
  state.task.current_phase = 'phase_4b_top_category_draft'
  updateLatestDraftMetadata(state.task, draftPath, 'phase4b')
  state.run.draft_generated_at = new Date().toISOString()
  await writeArtifactLookup(featureId, runDir)
  await saveState(state)
  console.log('PHASE_4B_COMPLETE')
}
