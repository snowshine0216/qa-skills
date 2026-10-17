import { loadVerifiedExecutableQualityProof } from '../spineEvidence/spineProjectionIo.mjs'
// Phase-4a post-validation, extracted out of runPhase.mjs (batch-8, postValidate
// domain seam). Depends on the shared postValidate infra already physically
// homed: resolveDraftPath (batch-8 step 11), the featureClassificationContext
// trio (batch-8 step 11), writePhase4aBreakdown (batch-8 step 11), runValidations
// (batch-8 step 1), readRequiredText (batch-8 step 2).
import { resolveDraftPath } from '../draftPaths/draftPathResolver.mjs'
import { updateLatestDraftMetadata } from '../workflowState/draftDiscovery.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'
import { validateExecutableSteps, validateNoDraftUsageSection, validateInternalStateInvariants } from '../reviewContracts/executableStepsContract.mjs'
import { validateJourneySynthesisTablePresent } from '../reviewContracts/journeySynthesisContract.mjs'
import { validatePhase4aSubcategoryDraft } from '../layeringContracts/phase4aLayeringContract.mjs'
import { validateRoundProgression } from '../reviewContracts/phase5aAcceptanceGateContract.mjs'
import { loadDesignVocabulary } from '../promptDrafting/designVocabulary.mjs'
import { isExhaustiveMode } from '../promptDrafting/exhaustiveDraftEnv.mjs'
import { writePhase4aBreakdown } from '../promptDrafting/phase4aBreakdown.mjs'
import { writeArtifactLookup } from '../artifact/artifactLookup.mjs'
import { runValidations } from './validationRunner.mjs'
import { readRequiredText } from './requiredTextReader.mjs'
import { buildDesignValidationContext, resolveFeatureClassification } from './featureClassificationContext.mjs'

export async function postValidatePhase4a(featureId, runDir, state, phaseDurationMs = 0) {
  const draftPath = await resolveDraftPath(state.task, runDir, 'phase4a')
  const content = await readRequiredText(draftPath)
  const designVocab = await loadDesignVocabulary(runDir, featureId)
  const strictSpineProof = await loadVerifiedExecutableQualityProof({ runDir, featureId, task: state.task, planText: content })
  // Item 003 (criterion 6, RD-Q1): exhaustive-mode pre-compress titles are transient, so
  // the JST-present check is deferred to phase4b (authored from the now-final compressed
  // draft), not dropped. Legacy path is unchanged.
  // Item 003 fix round 1 (finding 1): reads the STICKY task.drafting_mode stamp, never live env.
  const exhaustive = isExhaustiveMode(state.task)
  const jstCheck = exhaustive
    ? []
    : [{ label: 'phase4a journey synthesis table', result: validateJourneySynthesisTablePresent(content, { featureClassification: resolveFeatureClassification(state.task) }) }]
  await runValidations('phase4a', runDir, [
    { label: 'phase4a round progression', result: validateRoundProgression({ task: state.task, phaseId: 'phase4a', producedDraftPath: draftPath, expectedDraftPath: '' }) },
    { label: 'phase4a subcategory draft', result: validatePhase4aSubcategoryDraft(content, buildDesignValidationContext(state.task)) },
    { label: 'phase4a draft', result: validateExecutableSteps(content, { designVocab, strictSpineProof }) },
    { label: 'phase4a internal state invariants', result: validateInternalStateInvariants(content, { designVocab }) },
    ...jstCheck,
    { label: 'phase4a draft usage section', result: validateNoDraftUsageSection(content) },
  ])
  state.task.current_phase = 'phase_4a_subcategory_draft'
  updateLatestDraftMetadata(state.task, draftPath, 'phase4a')
  state.run.draft_generated_at = new Date().toISOString()
  await writeArtifactLookup(featureId, runDir)
  await saveState(state)
  await writePhase4aBreakdown(featureId, runDir, phaseDurationMs)
  console.log('PHASE_4A_COMPLETE')
}
