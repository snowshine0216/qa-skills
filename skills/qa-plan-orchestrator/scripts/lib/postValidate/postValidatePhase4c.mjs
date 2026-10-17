import { loadPhaseSpineProjectionInputs } from '../spineEvidence/spineProjectionIo.mjs'
import { validatePlanSpineCoverage } from '../spineEvidence/planSpineCoverage.mjs'
import { stripProjectionAnnotations } from '../spineEvidence/spineProjectionProof.mjs'
import { executionScenariosFromPlan } from '../execution/executionPlanProjection.mjs'
// Phase-4c post-validation, extracted out of runPhase.mjs (batch-8, postValidate
// domain seam). Depends on the shared postValidate infra already physically
// homed: resolveDraftPath, coverage-ledger/spine mapping (batch-8 step 7),
// draftBoundaryHelpers (batch-8 step 13), runValidations (batch-8 step 1),
// readRequiredText (batch-8 step 2).
//
// Split into runPhase4cValidations (drafts + validation) and postValidatePhase4c
// (budget diagnostic + state finalization) to clear the 50-line function limit —
// pure structural split, same behavior, same pattern as batch-8 step 1's
// runValidations -> surfaceCheckWarnings + haltOnValidationFailure.
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { resolveDraftPath } from '../draftPaths/draftPathResolver.mjs'
import { updateLatestDraftMetadata } from '../workflowState/draftDiscovery.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'
import { getNextPhaseRound } from '../workflowState/phaseOrder.mjs'
import { validateDraftCoveragePreservation } from '../coveragePreservation/coveragePreservationContract.mjs'
import { validateAuditSidecar } from '../coveragePreservation/coveragePreservationAudit.mjs'
import { validateSpineCoverage } from '../spine/spineCoverageValidator.mjs'
import { countSpineDimensionValues } from '../spine/coverageSpine.mjs'
import { parseQaPlan } from '../../../../qa-browser-test/scripts/lib/test-plan/parseQaPlan.mjs'
import { buildPriorityBudgetDiagnostic, COMPRESS_GROUP_THRESHOLD } from '../promptDrafting/compressEngine.mjs'
import { computePriorityBudget } from '../promptDrafting/priorityBudget.mjs'
import { findDuplicateCandidates } from '../scenarioOps/duplicateGate.mjs'
import { parseLintBaseline } from '../refine/parseLintBaseline.mjs'
import { parseDraftScenarioEntries } from '../promptDrafting/draftScenarioEntries.mjs'
import { validateJourneySynthesisTablePreservation } from '../reviewContracts/journeySynthesisContract.mjs'
import { runValidations } from './validationRunner.mjs'
import { readRequiredText } from './requiredTextReader.mjs'
import { applyPendingReviewNoticeAtBoundary, toParseLintValidation } from './draftBoundaryHelpers.mjs'
import { countLedgerRows, loadCoverageSpine, loadCoverageLedgerDocument, resolveSpineMappingTable } from '../spine/coverageLedgerMapping.mjs'
import { writeArtifactLookup } from '../artifact/artifactLookup.mjs'

// Item 003 (criteria 11, 12, 13, 14): 4c post-conditions. Re-prove coverage over the 4a→4c
// boundary with the EXISTING validators (additive-only). Returns the artifacts
// postValidatePhase4c needs for the budget diagnostic + state finalization below.
async function runPhase4cValidations(featureId, runDir, state, round) {
  const input = await loadPhaseSpineProjectionInputs({ runDir, featureId, task: state.task })
  const projection = input?.checkedProjection
  // Item 003 fix round 1 (finding 2): the phase4a "before" is resolved via resolveDraftPath —
  // the SAME resolver spawnPhase4cAgents used to build the candidate this round — never by
  // reconstructing `qa_plan_phase4a_r<phase4c's own round>.md`. Phase4a's round counter and
  // phase4c's round counter are independent (a multi-round 4a paired with a single-round 4c is
  // the ordinary case, not an edge case); using phase4c's round to guess phase4a's path
  // silently picks a stale/nonexistent candidate draft as soon as the two diverge.
  const candidatePath = await resolveDraftPath(state.task, runDir, 'phase4a')
  const compressedPath = join(runDir, 'drafts', `qa_plan_phase4c_r${round}.md`)
  const candidateDraft = await readRequiredText(candidatePath)
  const compressedDraft = await applyPendingReviewNoticeAtBoundary(compressedPath, await readRequiredText(compressedPath), state.task, featureId)
  const auditSidecar = (await readJson(join(runDir, 'context', `coverage_preservation_audit_phase4c_r${round}.json`), {})) || {}

  const spine = input?.spine ?? await loadCoverageSpine(runDir, featureId)
  const coverageLedger = await loadCoverageLedgerDocument(featureId, runDir)
  const compressedScenarios = projection?.mode === 'projected' ? executionScenariosFromPlan(stripProjectionAnnotations(compressedDraft)) : spine?.platform_matrix ? parseQaPlan(compressedDraft).scenarios : []
  // Item 005: BOTH modes augment the ledger mapping from the compressed draft's own
  // scenarios (see resolveSpineMappingTable). Legacy was excluded until the BCIN-8194
  // live run proved legacy+spine structurally unpassable without it.
  const spineMappingTable = resolveSpineMappingTable(state.task, coverageLedger, compressedScenarios, spine, { mode: projection?.mode, projection, explicitMapping: input?.mapping })
  const strictProof = input ? validatePlanSpineCoverage({ ...input, planText: compressedDraft, mapping: spineMappingTable }) : null
  const dupOnCompressed = findDuplicateCandidates(parseDraftScenarioEntries(compressedDraft), COMPRESS_GROUP_THRESHOLD)

  const spineChecks = spine?.platform_matrix
    ? [{ label: 'phase4c spine coverage per-value', result: validateSpineCoverage(spine, compressedScenarios, spineMappingTable, { projection, technicalPlan: strictProof?.technicalPlan }) }]
    : []

  await runValidations('phase4c', runDir, [
    { label: 'phase4c coverage preservation', result: validateDraftCoveragePreservation(candidateDraft, compressedDraft, { auditSidecar, allowTopLayerChange: false }) },
    { label: 'phase4c audit sidecar shape', result: validateAuditSidecar(auditSidecar) },
    { label: 'phase4c journey synthesis preservation', result: validateJourneySynthesisTablePreservation(candidateDraft, compressedDraft, { auditSidecar }) },
    { label: 'phase4c parse-lint baseline', result: toParseLintValidation(parseLintBaseline(compressedDraft)) },
    ...spineChecks,
    ...(input ? [{ label: 'strict source obligation proof', result: strictResult(strictProof) }] : []),
  ])

  if (dupOnCompressed.length > 0) {
    console.log(`PHASE_4C_DUPLICATE_CANDIDATES: ${dupOnCompressed.length} pair(s) still above threshold ${COMPRESS_GROUP_THRESHOLD} — reported (hints only)`)
  }

  return { candidateDraft, compressedDraft, compressedPath, spine }
}

export async function postValidatePhase4c(featureId, runDir, state) {
  const round = getNextPhaseRound(state.task, 'phase4c')
  const { candidateDraft, compressedDraft, compressedPath, spine } = await runPhase4cValidations(featureId, runDir, state, round)

  // Budget-as-diagnostic (criterion 13): recompute AFTER 4c; feed NO prompt.
  const ledgerContent = await readRequiredText(join(runDir, 'context', `coverage_ledger_${featureId}.md`))
  const ledgerRows = countLedgerRows(ledgerContent)
  const spineDimensionValues = countSpineDimensionValues(spine)
  const { budget, formula } = computePriorityBudget({ ledgerRows, spineDimensionValues })
  const diagnostic = buildPriorityBudgetDiagnostic({ candidateDraft, compressedDraft, budget, formula, now: new Date() })
  state.task.priority_budget_diagnostic = diagnostic
  state.run.priority_budget_diagnostic = diagnostic   // run telemetry

  state.task.current_phase = 'phase_4c_compress'
  updateLatestDraftMetadata(state.task, compressedPath, 'phase4c')
  state.task.latest_draft_path = compressedPath
  state.task.latest_draft_phase = 'phase4c'
  state.task.phase4c_round = round
  state.run.draft_generated_at = new Date().toISOString()
  await writeArtifactLookup(featureId, runDir)
  await saveState(state)
  console.log('PHASE_4C_COMPLETE')
}

const strictResult = proof => ({ ok: proof.status === 'pass', failures: proof.failures })
