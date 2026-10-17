import { loadPhaseSpineProjectionInputs } from '../spineEvidence/spineProjectionIo.mjs'
import { validatePlanSpineCoverage } from '../spineEvidence/planSpineCoverage.mjs'
import { stripProjectionAnnotations } from '../spineEvidence/spineProjectionProof.mjs'
import { executionScenariosFromPlan } from '../execution/executionPlanProjection.mjs'
// Phase-6 post-validation, extracted out of runPhase.mjs (batch-8, postValidate
// domain seam). Depends on the shared postValidate infra already physically
// homed: resolveDraftPath/resolvePreviousDraftPath, coverage-ledger/spine
// mapping (batch-8 step 7), draftBoundaryHelpers (batch-8 step 13),
// auditSidecarShapeCheck + reviewDispositionParsing (batch-8 step 15),
// featureClassificationContext (batch-8 step 11), runValidations
// (batch-8 step 1), readRequiredText (batch-8 step 2).
//
// Split into resolvePhase6Content (draft resolution + spine/scenario prep),
// buildPhase6ValidationChecks (pure: the runValidations check-list builder),
// and postValidatePhase6 (orchestrates the two + finalize) to clear the
// 50-line function limit — pure structural split, same pattern as batch-8
// steps 14/16/17.
import { join } from 'node:path'
import { resolvePreviousDraftPath, resolveDraftPath } from '../draftPaths/draftPathResolver.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'
import { normalizeIssueKeys } from '../workflowState/runtimeInputNormalization.mjs'
import { validateDraftCoveragePreservation } from '../coveragePreservation/coveragePreservationContract.mjs'
import { validateFinalLayering } from '../layeringContracts/finalLayeringContract.mjs'
import { checkPlanTree, publishTreeOptions } from '../layeringContracts/planTreeCheck.mjs'
import { buildCanonicalCompletenessContext } from './featureClassificationContext.mjs'
import { validateJourneySynthesisTablePreservation, validateE2EMinimum } from '../reviewContracts/journeySynthesisContract.mjs'
import { validateExecutableSteps, validateXMindMarkHierarchy, validateNoDraftUsageSection, validateInternalStateInvariants } from '../reviewContracts/executableStepsContract.mjs'
import { validateRoundProgression, parseRoundFromDraftPath } from '../reviewContracts/phase5aAcceptanceGateContract.mjs'
import { validateQualityDelta } from '../reviewContracts/qualityDeltaContract.mjs'
import { validatePreRequisitesPlan } from '../reviewContracts/sourceAccountingContract.mjs'
import { buildFixtureCompatibilityCheck } from '../reviewContracts/fixtureCompatibilityContract.mjs'
import { buildVacuityLintCheck } from '../reviewContracts/fixtureVacuityContract.mjs'
import { loadDesignVocabulary } from '../promptDrafting/designVocabulary.mjs'
import { validateBudgetBandForPhase6 } from '../promptDrafting/priorityBudget.mjs'
import { runValidations } from './validationRunner.mjs'
import { readRequiredText } from './requiredTextReader.mjs'
import { applyPendingReviewNoticeAtBoundary, autoStripDeadFixtures } from './draftBoundaryHelpers.mjs'
import { loadAuditSidecar, buildAuditSidecarShapeCheck } from './auditSidecarShapeCheck.mjs'
import { resolveFeatureClassification } from './featureClassificationContext.mjs'
import { buildRiskTraceabilityChecks } from './riskTraceabilityGate.mjs'
import { loadCoverageSpine, loadCoverageLedgerDocument, resolveSpineMappingTable, buildSpineValidationChecks } from '../spine/coverageLedgerMapping.mjs'
import { parseQaPlan } from '../../../../qa-browser-test/scripts/lib/test-plan/parseQaPlan.mjs'
import { writeArtifactLookup } from '../artifact/artifactLookup.mjs'
import { stampPreservationAuditState } from './materialOutputState.mjs'
import { validateScenarioExecutionTargets } from '../execution/executionTargetPreflight.mjs'
import { buildPhase6CompletionState } from './reviewCompletionState.mjs'

// ADR 0037 / #957: the shared plan-tree check, adapted to runValidations' shape.
function planTreeResult(draftContent, task) {
  const { problems } = checkPlanTree(draftContent, publishTreeOptions(task, buildCanonicalCompletenessContext(task).skipLayers))
  return { ok: problems.length === 0, failures: problems.map((p) => p.message), warnings: [] }
}

async function resolvePhase6Content(featureId, runDir, state) {
  const input = await loadPhaseSpineProjectionInputs({ runDir, featureId, task: state.task })
  const projection = input?.checkedProjection
  const draftPath = await resolveDraftPath(state.task, runDir, 'phase6')
  const qualityDeltaPath = join(runDir, 'context', `quality_delta_${featureId}.md`)
  const beforePath = await resolvePreviousDraftPath(state.task, runDir, 'phase6')
  const beforeContent = await readRequiredText(beforePath)
  const rawDraftContent = await readRequiredText(draftPath)
  const draftContent = await applyPendingReviewNoticeAtBoundary(
    draftPath,
    await autoStripDeadFixtures(draftPath, rawDraftContent, 'phase6'),
    state.task,
    featureId,
  )
  const qualityDeltaContent = await readRequiredText(qualityDeltaPath)
  const coverageLedger = await loadCoverageLedgerDocument(featureId, runDir)
  const designVocab = await loadDesignVocabulary(runDir, featureId)
  const phase6AuditSidecar = await loadAuditSidecar(runDir, 'phase6', parseRoundFromDraftPath(draftPath))
  // Task 3.5 (spec §3-§4): spine-coverage + off-menu vocabulary validators.
  // coverage_spine.json is written by phase 2.5 (Milestone ④, not yet built),
  // so `spine` is routinely `{}` pre-Milestone-④ — the validators below are
  // only appended to runValidations when `spine.platform_matrix` exists.
  const spine = input?.spine ?? await loadCoverageSpine(runDir, featureId)
  const parsedScenarios = projection?.mode === 'projected' ? executionScenariosFromPlan(stripProjectionAnnotations(draftContent)) : parseQaPlan(draftContent).scenarios
  // Item 005: BOTH modes augment the ledger mapping from the final draft's own
  // scenarios (see resolveSpineMappingTable). Legacy was excluded until the BCIN-8194
  // live run proved legacy+spine structurally unpassable without it.
  const spineMappingTable = resolveSpineMappingTable(state.task, coverageLedger, parsedScenarios, spine, { mode: projection?.mode, projection, explicitMapping: input?.mapping })
  // Task 4 risk traceability hard gate — legacy-inert ([] when the ledger JSON has
  // no risk_vectors[]). Required manual gates without evidence and non-direct
  // P0/P1 risks block overall completion here.
  const riskTraceabilityChecks = await buildRiskTraceabilityChecks({ featureId, runDir, phaseId: 'phase6', scenarios: parsedScenarios })
  const strictProof = input ? validatePlanSpineCoverage({ ...input, planText: draftContent, mapping: spineMappingTable }) : null
  return { projection, strictProof, draftPath, qualityDeltaContent, beforeContent, draftContent, coverageLedger, designVocab, phase6AuditSidecar, spine, parsedScenarios, spineMappingTable, riskTraceabilityChecks }
}

function buildPhase6ValidationChecks(state, ctx) {
  const { draftPath, qualityDeltaContent, beforeContent, draftContent, coverageLedger, designVocab, phase6AuditSidecar, spine, parsedScenarios, spineMappingTable, riskTraceabilityChecks } = ctx
  const advisoryCtx6 = { run: state.run, phaseId: 'phase6' }
  return [
    { label: 'phase6 round progression', result: validateRoundProgression({ task: state.task, phaseId: 'phase6', producedDraftPath: draftPath, expectedDraftPath: '' }), advisoryContext: advisoryCtx6 },
    { label: 'phase6 reviewed coverage preservation', result: validateDraftCoveragePreservation(beforeContent, draftContent, { auditSidecar: phase6AuditSidecar }), advisoryContext: advisoryCtx6 },
    { label: 'phase6 journey synthesis preservation', result: validateJourneySynthesisTablePreservation(beforeContent, draftContent, { auditSidecar: phase6AuditSidecar }), advisoryContext: advisoryCtx6 },
    { label: 'phase6 final layering', result: validateFinalLayering(draftContent, { minScenariosPerCanonical: 1, coverageLedger }), advisoryContext: advisoryCtx6 },
    { label: 'phase6 plan tree', result: planTreeResult(draftContent, state.task), advisoryContext: advisoryCtx6 },
    // spec §3 tolerance band: <= budget passes; <= 1.25x budget is a visible
    // non-blocking warning; > 1.25x hard-fails into the standard rerun loop.
    // No priority_budget on task.json (older runs / no ledger) -> silent
    // no-op pass. budget === 0 is reachable and handled distinctly from absent.
    // handled distinctly from "absent" by validateBudgetBandForPhase6: band
    // enforcement is waived (placeholder §8.1 formula) but that waiver is a
    // visible, non-blocking warning rather than a silent Infinity fallback.
    { label: 'phase6 priority budget band', result: validateBudgetBandForPhase6(draftContent, state.task?.priority_budget), advisoryContext: advisoryCtx6 },
    { label: 'phase6 executable steps', result: validateExecutableSteps(draftContent, { designVocab, strictSpineProof: ctx.strictProof }), advisoryContext: advisoryCtx6 },
    { label: 'phase6 internal state invariants', result: validateInternalStateInvariants(draftContent, { designVocab }), advisoryContext: advisoryCtx6 },
    { label: 'phase6 hierarchy', result: validateXMindMarkHierarchy(draftContent), advisoryContext: advisoryCtx6 },
    { label: 'phase6 e2e minimum', result: validateE2EMinimum(draftContent, {
      featureClassification: resolveFeatureClassification(state.task),
      requireJourneySynthesisTable: resolveFeatureClassification(state.task) === 'user_facing',
    }), advisoryContext: advisoryCtx6 },
    { label: 'phase6 quality delta', result: validateQualityDelta(qualityDeltaContent, {
      deep_research_topics: Array.isArray(state.task.deep_research_topics) ? state.task.deep_research_topics : [],
      hasSupportingContext: normalizeIssueKeys(state.task.supporting_issue_keys).length > 0,
      requirePackBackedPreservation: Array.isArray(coverageLedger?.candidates) && coverageLedger.candidates.length > 0,
      beforeContent,
      afterContent: draftContent,
    }), advisoryContext: advisoryCtx6 },
    { label: 'phase6 draft usage section', result: validateNoDraftUsageSection(draftContent), advisoryContext: advisoryCtx6 },
    { label: 'phase6 pre-requisites', result: validatePreRequisitesPlan(draftContent), advisoryContext: advisoryCtx6 },
    { label: 'phase6 execution targets', result: validateScenarioExecutionTargets(parsedScenarios), advisoryContext: advisoryCtx6 },
    ...buildAuditSidecarShapeCheck('phase6 audit sidecar shape', phase6AuditSidecar, advisoryCtx6),
    // Task 3.5 (spec §3-§4, ADR 0012/0015): deterministic, never-by-similarity.
    // Skipped entirely (no entries) when spine.platform_matrix is absent —
    // pre-Milestone-④ runs have no coverage_spine.json, keeping the pipeline
    // green. Case A/B off-menu escalation is reviewer guidance
    // (references/review-rubric-phase6.md); this validator only reports the
    // offending pair/row.
    ...buildSpineValidationChecks(spine, parsedScenarios, spineMappingTable, advisoryCtx6, { projection: ctx.projection, strictProof: ctx.strictProof }),
    // Task 4: risk traceability (blocking, legacy-inert) — see riskTraceabilityGate.mjs.
    ...(riskTraceabilityChecks || []),
    // Tasks 4-5 (fixes B1-B2): zero-or-one compatibility check and bounded vacuity lint.
    ...buildFixtureCompatibilityCheck('phase6 fixture capability compatibility', draftContent, advisoryCtx6),
    ...buildVacuityLintCheck('phase6 fixture vacuity lint', draftContent, advisoryCtx6),
  ]
}

export async function postValidatePhase6(runDir, state) {
  const featureId = state.task.feature_id
  const ctx = await resolvePhase6Content(featureId, runDir, state)
  await runValidations('phase6', runDir, buildPhase6ValidationChecks(state, ctx))

  const nextState = buildPhase6CompletionState(state, {
    draftPath: ctx.draftPath,
    completedAt: new Date().toISOString(),
  })
  await stampPreservationAuditState({
    phaseId: 'phase6', featureId, runDir, task: nextState.task, round: parseRoundFromDraftPath(ctx.draftPath),
  })
  await writeArtifactLookup(featureId, runDir)
  await saveState(nextState)
  console.log('PHASE_6_COMPLETE')
}
