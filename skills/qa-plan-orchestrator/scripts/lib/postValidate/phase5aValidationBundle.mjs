import { loadVerifiedExecutableQualityProof } from '../spineEvidence/spineProjectionIo.mjs'
import { normalizeIssueKeys } from '../workflowState/runtimeInputNormalization.mjs'
import {
  loadRequestFulfillment,
  collectUnsatisfiedBlockingRequirements,
} from '../workflowState/requestFulfillmentTracking.mjs'
import { collectUnresolvedPackRows } from '../coveragePreservation/coverageLedger.mjs'
import { validateCoveragePreservationAudit } from '../coveragePreservation/coveragePreservationContract.mjs'
import { validateAcceptanceCriteriaCoverageAudit } from '../reviewContracts/acceptanceCriteriaAuditContract.mjs'
import { validateContextCoverageAudit, validateArtifactInventoryCoverage } from '../context/contextCoverageAuditContract.mjs'
import { validateSectionReviewChecklist } from '../reviewContracts/sectionReviewChecklistContract.mjs'
import { validateStandardQaChecklist } from '../reviewContracts/standardQaChecklistContract.mjs'
import { validateReviewDelta } from '../reviewContracts/reviewDeltaContract.mjs'
import { validateJourneySynthesisTablePreservation } from '../reviewContracts/journeySynthesisContract.mjs'
import { validateExecutableSteps, validateInternalStateInvariants, validateNoDraftUsageSection } from '../reviewContracts/executableStepsContract.mjs'
import { validatePhase5aAcceptanceGate, validateRoundProgression, parseRoundFromDraftPath } from '../reviewContracts/phase5aAcceptanceGateContract.mjs'
import { buildFixtureCompatibilityCheck } from '../reviewContracts/fixtureCompatibilityContract.mjs'
import { buildVacuityLintCheck } from '../reviewContracts/fixtureVacuityContract.mjs'
import { loadDesignVocabulary } from '../promptDrafting/designVocabulary.mjs'
import { buildRiskTraceabilityChecks } from './riskTraceabilityGate.mjs'
import { buildFixtureFeasibilityChecks } from './fixtureFeasibilityGate.mjs'
import { loadCoverageLedgerDocument } from '../spine/coverageLedgerMapping.mjs'
import { parseQaPlan } from '../../../../qa-browser-test/scripts/lib/test-plan/parseQaPlan.mjs'
import { reviewRoundPaths } from '../reviewLoop/reviewRoundPaths.mjs'
import { isPhase5aReviewSeedEnabled } from '../promptDrafting/phase5aReviewSeedEnv.mjs'
import { phase5aFailedOutputFiles } from './phase5aSeedPostValidate.mjs'
import { validateCanonicalLayerCompleteness } from '../layeringContracts/phase4bLayeringContract.mjs'
import { buildCanonicalCompletenessContext, resolveFeatureClassification } from './featureClassificationContext.mjs'
import {
  evaluateFoundationalReadiness,
  validateContradictionAdjudication,
  validateFoundationalCoverage,
  validateRequiredAnalogGates,
} from '../reviewContracts/foundationalReadinessContract.mjs'
import { ownerForCoveragePreservation, ownerForFoundationAcceptance, ownerForRequiredAnalogGates } from '../reviewContracts/foundationalFailureOwnership.mjs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pendingRefactorRepairOutputFiles } from '../reviewLoop/refactorRepairPaths.mjs'
import { isLegacyBoundaryReplay } from '../reviewLoop/legacyBoundaryReplayPolicy.mjs'
import { buildFoundationalEvidenceInputs } from '../reviewContracts/foundationalEvidenceInputs.mjs'
function combineResults(results) {
  const failures = results.flatMap((result) => result?.failures || [])
  return { ok: failures.length === 0, failures, warnings: [] }
}
function buildPhase5aChecks({
  state, reviewNotesContent, reviewDeltaContent, beforeContent, afterContent,
  auditReqs, roundProgression, requestFulfillment, coverageLedger,
  acAudit, designVocab, phase5aAuditSidecar, lensAuditCheck, riskTraceabilityChecks, fixtureFeasibility,
  foundationalReadiness, strictSpineProof,
}) {
  const foundationalFailures = foundationalReadiness.checks
    .filter((check) => check.status === 'fail')
    .flatMap((check) => check.failures.map((failure) => `${check.id}: ${failure}`))
  const acceptanceGate = validatePhase5aAcceptanceGate(reviewNotesContent, reviewDeltaContent, roundProgression.failures, {
    unsatisfiedBlockingRequirements: collectUnsatisfiedBlockingRequirements(requestFulfillment),
    unresolvedPackRows: collectUnresolvedPackRows(coverageLedger?.candidates || []),
    unmappedAcIds: acAudit.unmappedAcIds,
    foundationalReadinessFailures: foundationalFailures,
  })
  const acceptanceOwner = ownerForFoundationAcceptance(foundationalReadiness.checks, acceptanceGate.failures)
  const preservationResult = validateCoveragePreservationAudit(reviewNotesContent, beforeContent, afterContent, {
    auditSidecar: phase5aAuditSidecar,
  })
  return [
    { label: 'phase5a context coverage audit', result: validateContextCoverageAudit(reviewNotesContent, auditReqs, {
      requireSupportingAuditSection: normalizeIssueKeys(state.task.supporting_issue_keys).length > 0,
      requireDeepResearchAuditSection: Array.isArray(state.task.deep_research_topics) && state.task.deep_research_topics.length > 0,
    }) },
    { label: 'phase5a coverage preservation audit', owner: ownerForCoveragePreservation(preservationResult), result: preservationResult },
    { label: 'phase5a section review checklist', result: validateSectionReviewChecklist(reviewNotesContent) },
    { label: 'phase5a artifact inventory coverage', result: validateArtifactInventoryCoverage(reviewNotesContent) },
    { label: 'phase5a journey synthesis preservation', result: validateJourneySynthesisTablePreservation(beforeContent, afterContent, { auditSidecar: phase5aAuditSidecar }) },
    { label: 'phase5a review delta', result: validateReviewDelta(reviewDeltaContent) },
    { label: 'phase5a executable steps', result: validateExecutableSteps(afterContent, { designVocab, strictSpineProof }) },
    { label: 'phase5a internal state invariants', result: validateInternalStateInvariants(afterContent, { designVocab }) },
    { label: 'phase5a round progression', result: roundProgression },
    { label: 'phase5a acceptance gate', result: acceptanceGate, owner: acceptanceOwner },
    { label: 'phase5a AC coverage audit', result: acAudit },
    lensAuditCheck,
    { label: 'phase5a draft usage section', result: validateNoDraftUsageSection(afterContent) },
    ...riskTraceabilityChecks,
    ...fixtureFeasibility,
    ...buildFixtureCompatibilityCheck('phase5a fixture capability compatibility', afterContent, { run: state.run, phaseId: 'phase5a' }),
    ...buildVacuityLintCheck('phase5a fixture vacuity lint', afterContent, { run: state.run, phaseId: 'phase5a' }),
    ...foundationalReadiness.checks.map((check) => ({
      label: `phase5a foundation ${check.id}`,
      owner: check.owner,
      result: { ok: check.status === 'pass', failures: check.failures, warnings: [] },
    })),
  ]
}
function buildFoundationalResults({ state, reviewNotesContent, beforeContent, afterContent, auditReqs, coverageLedger, phase5aAuditSidecar, designVocab, strictSpineProof }) {
  const contextCoverage = validateContextCoverageAudit(reviewNotesContent, auditReqs, {
    requireSupportingAuditSection: normalizeIssueKeys(state.task.supporting_issue_keys).length > 0,
    requireDeepResearchAuditSection: Array.isArray(state.task.deep_research_topics) && state.task.deep_research_topics.length > 0,
  })
  const ledgerPresence = coverageLedger
    ? { ok: true, failures: [] }
    : { ok: false, failures: ['Coverage ledger JSON is missing from the Phase 5a boundary.'] }
  return {
    source_ledger_accounting: {
      owner: coverageLedger ? 'phase5a-reviewer' : 'operator',
      result: combineResults([contextCoverage, validateArtifactInventoryCoverage(reviewNotesContent), ledgerPresence]),
    },
    contradiction_adjudication: {
      owner: 'operator',
      result: validateContradictionAdjudication(coverageLedger || {}),
    },
    required_analog_gates: (() => {
      const result = validateRequiredAnalogGates(coverageLedger || {}, afterContent)
      return { owner: ownerForRequiredAnalogGates(result), result }
    })(),
    standard_checklist_shape: validateStandardQaChecklist(afterContent, {
      featureClassification: resolveFeatureClassification(state.task),
      hasUi: resolveFeatureClassification(state.task) === 'user_facing',
    }),
    foundational_coverage: (() => {
      const reviewerResult = validateFoundationalCoverage(reviewNotesContent, { historicalStatuses: isLegacyBoundaryReplay(state.task) })
      return {
        owner: reviewerResult.ok ? 'phase5a-refactor' : 'phase5a-reviewer',
        result: combineResults([
          validateCanonicalLayerCompleteness(afterContent, buildCanonicalCompletenessContext(state.task)),
          reviewerResult,
        ]),
      }
    })(),
    coverage_preservation: (() => {
      const result = validateCoveragePreservationAudit(
        reviewNotesContent, beforeContent, afterContent, { auditSidecar: phase5aAuditSidecar },
      )
      return { owner: ownerForCoveragePreservation(result), result }
    })(),
    executable_language: combineResults([
      validateExecutableSteps(afterContent, { designVocab, strictSpineProof }),
      validateInternalStateInvariants(afterContent, { designVocab }),
    ]),
  }
}

async function buildBundleArtifacts({ featureId, runDir, state, round, roundPaths, beforePath, reviewNotesPath, afterPath, afterContent }) {
  const ledgerPath = join(runDir, 'context', `coverage_ledger_${featureId}.json`)
  const repairOutputs = await pendingRefactorRepairOutputFiles({ phaseId: 'phase5a', runDir, round })
  const evidenceInputs = await buildFoundationalEvidenceInputs({ runDir, featureId, round, beforePath, reviewNotesPath })
  return {
    certificateInput: {
      featureId, draftPath: afterPath, draftContent: afterContent, ledgerPath,
      ledgerContent: await readFile(ledgerPath, 'utf8').catch(() => ''), evidenceInputs,
    },
    failedOutputFiles: [
      ...phase5aFailedOutputFiles({ runDir, round, roundPaths, seedEnabled: isPhase5aReviewSeedEnabled(state.task) })
        .filter((path) => path !== roundPaths.draft),
      ...repairOutputs.filter((path) => path !== afterPath), afterPath,
    ],
  }
}

export async function buildPhase5aValidationBundle(featureId, runDir, state, ctx) {
  const {
    reviewNotesContent, reviewDeltaContent, reviewNotesPath, beforeContent, beforePath,
    afterContent, afterPath, auditReqs,
    phase5aAuditSidecar, lensAuditCheck,
  } = ctx
  const roundProgression = validateRoundProgression({
    task: state.task, phaseId: 'phase5a', producedDraftPath: afterPath, expectedDraftPath: '',
    allowCurrentRoundReplay: isLegacyBoundaryReplay(state.task),
  })
  const requestFulfillment = await loadRequestFulfillment(featureId, runDir)
  const coverageLedger = await loadCoverageLedgerDocument(featureId, runDir)
  const acAudit = validateAcceptanceCriteriaCoverageAudit(reviewNotesContent)
  const designVocab = await loadDesignVocabulary(runDir, featureId)
  const strictSpineProof = await loadVerifiedExecutableQualityProof({ runDir, featureId, task: state.task, planText: afterContent })
  const round = parseRoundFromDraftPath(afterPath)
  const roundPaths = reviewRoundPaths({ phaseId: 'phase5a', featureId, runDir, round })
  const riskTraceabilityChecks = await buildRiskTraceabilityChecks({
    featureId, runDir, phaseId: 'phase5a',
    scenarios: parseQaPlan(afterContent).scenarios, reviewNotesContent,
  })
  const fixtureFeasibility = await buildFixtureFeasibilityChecks({ featureId, runDir, phaseId: 'phase5a' })
  const foundationalReadiness = evaluateFoundationalReadiness({
    results: buildFoundationalResults({
      state, reviewNotesContent, beforeContent, afterContent, auditReqs, coverageLedger,
      phase5aAuditSidecar, designVocab, strictSpineProof,
    }),
  })
  const checks = buildPhase5aChecks({
    state, reviewNotesContent, reviewDeltaContent, beforeContent, afterContent,
    auditReqs, roundProgression, requestFulfillment, coverageLedger,
    acAudit, designVocab, phase5aAuditSidecar, lensAuditCheck, riskTraceabilityChecks, fixtureFeasibility,
    foundationalReadiness, strictSpineProof,
  })
  const artifacts = await buildBundleArtifacts({
    featureId, runDir, state, round, roundPaths, beforePath, reviewNotesPath, afterPath, afterContent,
  })
  return {
    checks,
    foundationalReadiness, strictSpineProof,
    foundationalCertificateInput: artifacts.certificateInput,
    failedOutputFiles: artifacts.failedOutputFiles,
  }
}
