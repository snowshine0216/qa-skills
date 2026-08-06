// Phase 5a validation check list builder — extracted so postValidatePhase5a.mjs
// stays under the module/function ratchet.
import { normalizeIssueKeys } from '../workflowState/runtimeInputNormalization.mjs'
import {
  loadRequestFulfillment,
  collectUnsatisfiedBlockingRequirements,
} from '../workflowState/requestFulfillmentTracking.mjs'
import { collectUnresolvedPackRows } from '../coveragePreservation/coverageLedger.mjs'
import { validateCoveragePreservationAudit } from '../coveragePreservation/coveragePreservationContract.mjs'
import { validateCoverageCompletenessLensAudit } from '../coveragePreservation/coverageCompletenessLensAuditContract.mjs'
import { validateAcceptanceCriteriaCoverageAudit } from '../reviewContracts/acceptanceCriteriaAuditContract.mjs'
import { validateContextCoverageAudit, validateArtifactInventoryCoverage } from '../context/contextCoverageAuditContract.mjs'
import { validateSectionReviewChecklist } from '../reviewContracts/sectionReviewChecklistContract.mjs'
import { validateReviewDelta } from '../reviewContracts/reviewDeltaContract.mjs'
import { validateJourneySynthesisTablePreservation } from '../reviewContracts/journeySynthesisContract.mjs'
import { validateExecutableSteps, validateInternalStateInvariants, validateNoDraftUsageSection } from '../reviewContracts/executableStepsContract.mjs'
import { validatePhase5aAcceptanceGate, validateRoundProgression, parseRoundFromDraftPath } from '../reviewContracts/phase5aAcceptanceGateContract.mjs'
import { buildFixtureCompatibilityCheck } from '../reviewContracts/fixtureCompatibilityContract.mjs'
import { buildVacuityLintCheck } from '../reviewContracts/fixtureVacuityContract.mjs'
import { loadDesignVocabulary } from '../promptDrafting/designVocabulary.mjs'
import { loadAuditSidecar, buildAuditSidecarShapeCheck } from './auditSidecarShapeCheck.mjs'
import { buildRiskTraceabilityChecks } from './riskTraceabilityGate.mjs'
import { buildFixtureFeasibilityChecks } from './fixtureFeasibilityGate.mjs'
import { loadCoverageLedgerDocument } from '../spine/coverageLedgerMapping.mjs'
import { parseQaPlan } from '../../../../qa-browser-test/scripts/lib/test-plan/parseQaPlan.mjs'
import { reviewRoundPaths } from '../reviewLoop/reviewRoundPaths.mjs'
import { isPhase5aReviewSeedEnabled } from '../promptDrafting/phase5aReviewSeedEnv.mjs'
import { phase5aFailedOutputFiles } from './phase5aSeedPostValidate.mjs'

function buildPhase5aChecks({
  state, reviewNotesContent, reviewDeltaContent, beforeContent, afterContent,
  auditReqs, overLensBudget, roundProgression, requestFulfillment, coverageLedger,
  acAudit, designVocab, phase5aAuditSidecar, riskTraceabilityChecks, fixtureFeasibility,
}) {
  return [
    { label: 'phase5a context coverage audit', result: validateContextCoverageAudit(reviewNotesContent, auditReqs, {
      requireSupportingAuditSection: normalizeIssueKeys(state.task.supporting_issue_keys).length > 0,
      requireDeepResearchAuditSection: Array.isArray(state.task.deep_research_topics) && state.task.deep_research_topics.length > 0,
    }) },
    { label: 'phase5a coverage preservation audit', result: validateCoveragePreservationAudit(reviewNotesContent, beforeContent, afterContent, { auditSidecar: phase5aAuditSidecar }) },
    { label: 'phase5a section review checklist', result: validateSectionReviewChecklist(reviewNotesContent) },
    { label: 'phase5a artifact inventory coverage', result: validateArtifactInventoryCoverage(reviewNotesContent) },
    { label: 'phase5a journey synthesis preservation', result: validateJourneySynthesisTablePreservation(beforeContent, afterContent, { auditSidecar: phase5aAuditSidecar }) },
    { label: 'phase5a review delta', result: validateReviewDelta(reviewDeltaContent) },
    { label: 'phase5a executable steps', result: validateExecutableSteps(afterContent, { designVocab }) },
    { label: 'phase5a internal state invariants', result: validateInternalStateInvariants(afterContent, { designVocab }) },
    { label: 'phase5a round progression', result: roundProgression },
    { label: 'phase5a acceptance gate', result: validatePhase5aAcceptanceGate(reviewNotesContent, reviewDeltaContent, roundProgression.failures, {
      unsatisfiedBlockingRequirements: collectUnsatisfiedBlockingRequirements(requestFulfillment),
      unresolvedPackRows: collectUnresolvedPackRows(coverageLedger?.candidates || []),
      unmappedAcIds: acAudit.unmappedAcIds,
    }) },
    { label: 'phase5a AC coverage audit', result: acAudit },
    { label: 'phase5a coverage completeness lens audit', result: validateCoverageCompletenessLensAudit(reviewNotesContent, { overBudget: overLensBudget }), advisoryContext: { run: state.run, phaseId: 'phase5a' } },
    { label: 'phase5a draft usage section', result: validateNoDraftUsageSection(afterContent) },
    ...buildAuditSidecarShapeCheck('phase5a audit sidecar shape', phase5aAuditSidecar),
    ...riskTraceabilityChecks,
    ...fixtureFeasibility,
    ...buildFixtureCompatibilityCheck('phase5a fixture capability compatibility', afterContent, { run: state.run, phaseId: 'phase5a' }),
    ...buildVacuityLintCheck('phase5a fixture vacuity lint', afterContent, { run: state.run, phaseId: 'phase5a' }),
  ]
}

export async function buildPhase5aValidationBundle(featureId, runDir, state, ctx) {
  const {
    reviewNotesContent, reviewDeltaContent, beforeContent, afterContent, afterPath, auditReqs, overLensBudget,
  } = ctx
  const roundProgression = validateRoundProgression({
    task: state.task, phaseId: 'phase5a', producedDraftPath: afterPath, expectedDraftPath: '',
  })
  const requestFulfillment = await loadRequestFulfillment(featureId, runDir)
  const coverageLedger = await loadCoverageLedgerDocument(featureId, runDir)
  const acAudit = validateAcceptanceCriteriaCoverageAudit(reviewNotesContent)
  const designVocab = await loadDesignVocabulary(runDir, featureId)
  const phase5aAuditSidecar = await loadAuditSidecar(runDir, 'phase5a', parseRoundFromDraftPath(afterPath))
  const round = parseRoundFromDraftPath(afterPath)
  const roundPaths = reviewRoundPaths({ phaseId: 'phase5a', featureId, runDir, round })
  const riskTraceabilityChecks = await buildRiskTraceabilityChecks({
    featureId, runDir, phaseId: 'phase5a',
    scenarios: parseQaPlan(afterContent).scenarios, reviewNotesContent,
  })
  const fixtureFeasibility = await buildFixtureFeasibilityChecks({ featureId, runDir, phaseId: 'phase5a' })
  const checks = buildPhase5aChecks({
    state, reviewNotesContent, reviewDeltaContent, beforeContent, afterContent,
    auditReqs, overLensBudget, roundProgression, requestFulfillment, coverageLedger,
    acAudit, designVocab, phase5aAuditSidecar, riskTraceabilityChecks, fixtureFeasibility,
  })
  return {
    checks,
    failedOutputFiles: phase5aFailedOutputFiles({
      runDir, round, roundPaths, seedEnabled: isPhase5aReviewSeedEnabled(state.task),
    }),
  }
}
