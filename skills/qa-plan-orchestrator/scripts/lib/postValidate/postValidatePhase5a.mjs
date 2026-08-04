// Phase-5a post-validation, extracted out of runPhase.mjs (batch-8, postValidate
// domain seam). Depends on the shared postValidate infra already physically
// homed in the adjacent postValidate and workflow modules.
// Split into postValidatePhase5a (draft resolution + no-diff gate + finalize)
// and runPhase5aValidations (auxiliary state + the runValidations call) to
// clear the 50-line function limit — pure structural split, same pattern as
// batch-8 step 14's postValidatePhase4c split.
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { extractBypassEntries, getAdvisorySection } from '../qaPlanGrammar/advisoryStatusGrammar.mjs'
import { appendBypassAuditLog } from '../workflowState/workflowStateDefaults.mjs'
import { resolvePreviousDraftPath, resolveDraftPath } from '../draftPaths/draftPathResolver.mjs'
import { updateLatestDraftMetadata } from '../workflowState/draftDiscovery.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'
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
import { stampPreservationAuditState } from './materialOutputState.mjs'
import { loadDesignVocabulary } from '../promptDrafting/designVocabulary.mjs'
import {
  parseDraftRound,
  resolveReadableReviewRoundPaths,
  reviewRoundPaths,
} from '../reviewLoop/reviewRoundPaths.mjs'
import { isExhaustiveMode } from '../promptDrafting/exhaustiveDraftEnv.mjs'
import { isDraftOverPriorityBudget } from '../promptDrafting/priorityBudget.mjs'
import { writeArtifactLookup } from '../artifact/artifactLookup.mjs'
import { runValidations, formatStructuredHalt } from './validationRunner.mjs'
import { readRequiredText } from './requiredTextReader.mjs'
import { applyPendingReviewNoticeAtBoundary } from './draftBoundaryHelpers.mjs'
import { loadAuditSidecar, buildAuditSidecarShapeCheck } from './auditSidecarShapeCheck.mjs'
import { extractReturnToPhase } from './reviewDispositionParsing.mjs'
import { buildRiskTraceabilityChecks } from './riskTraceabilityGate.mjs'
import { buildFixtureFeasibilityChecks } from './fixtureFeasibilityGate.mjs'
import { loadCoverageLedgerDocument } from '../spine/coverageLedgerMapping.mjs'
import { parseQaPlan } from '../../../../qa-browser-test/scripts/lib/test-plan/parseQaPlan.mjs'
import { archiveReviewRoundMaterials } from '../reviewLoop/archiveReviewRound.mjs'

const PHASE5A_AUDIT_EXCLUDED_PREFIXES = [
  'runtime_setup_',
  'review_notes_',
  'review_delta_',
  'checkpoint_audit_',
  'checkpoint_delta_',
  'quality_delta_',
  'finalization_record_',
]

async function listContextAuditRequirements(runDir, featureId) {
  const contextDir = join(runDir, 'context')
  const entries = await readdir(contextDir).catch(() => [])
  const required = []
  for (const name of entries) {
    if (!name.endsWith('.md')) continue
    if (PHASE5A_AUDIT_EXCLUDED_PREFIXES.some((p) => name.startsWith(p))) continue
    const filePath = join(contextDir, name)
    const content = await readFile(filePath, 'utf8').catch(() => '')
    const sections = content.match(/^##\s+.+$/gm) || []
    const relPath = `context/${name}`
    if (sections.length === 0) {
      required.push(`${relPath}::(document)`)
    } else {
      for (const h of sections) {
        required.push(`${relPath}::${h.trim()}`)
      }
    }
  }
  return required
}

export function logBypassEntries(run, phaseId, reviewDeltaContent) {
  if (!run || typeof run !== 'object') return
  const bypassEntries = extractBypassEntries(getAdvisorySection(reviewDeltaContent))
  for (const entry of bypassEntries) {
    appendBypassAuditLog(run, phaseId, entry.findingId, entry.reviewerId, entry.reason)
  }
}

// spec §3 (Task 2.5b): once the priority budget is reached, the coverage
// completeness lens audit's pairing requirement (status=fail lens rows
// MUST be paired with a BF-LENS-<id> Blocking Finding) demotes to advisory
// — a lens gap past budget is advice, not a forced add-scenario finding.
// No priority_budget on task.json (older runs / no ledger) -> false, so
// the gate stays blocking — byte-identical back-compat.
// Item 003 (RD-Q5): in the exhaustive path the 9-lens audit is ALWAYS blocking — never
// compute/pass overBudget. The legacy path keeps the isDraftOverPriorityBudget-keyed
// demotion for byte-equivalence (criterion 2d). The now-dead legacy demotion is a bound
// follow-up removed when item 005 flips the default (ADR 0021).
// Item 003 fix round 1 (finding 1): reads the STICKY task.drafting_mode stamp, never live env.
// (Extracted verbatim from runPhase5aValidations in Task 5 to keep it under the
// 50-line function limit — pure structural split, no behavior change.)
function resolveOverLensBudget(task, afterContent) {
  return isExhaustiveMode(task) ? false : isDraftOverPriorityBudget(afterContent, task?.priority_budget)
}

async function runPhase5aValidations(featureId, runDir, state, { reviewNotesContent, reviewDeltaContent, beforeContent, afterContent, afterPath }) {
  const auditReqs = await listContextAuditRequirements(runDir, featureId)
  const roundProgression = validateRoundProgression({ task: state.task, phaseId: 'phase5a', producedDraftPath: afterPath, expectedDraftPath: '' })
  const requestFulfillment = await loadRequestFulfillment(featureId, runDir)
  const coverageLedger = await loadCoverageLedgerDocument(featureId, runDir)
  const acAudit = validateAcceptanceCriteriaCoverageAudit(reviewNotesContent)
  const designVocab = await loadDesignVocabulary(runDir, featureId)
  const overLensBudget = resolveOverLensBudget(state.task, afterContent)
  const phase5aAuditSidecar = await loadAuditSidecar(runDir, 'phase5a', parseRoundFromDraftPath(afterPath))
  const round = parseRoundFromDraftPath(afterPath)
  const roundPaths = reviewRoundPaths({ phaseId: 'phase5a', featureId, runDir, round })
  // Task 4 risk traceability hard gate — legacy-inert; see riskTraceabilityGate.mjs.
  const riskTraceabilityChecks = await buildRiskTraceabilityChecks({ featureId, runDir, phaseId: 'phase5a', scenarios: parseQaPlan(afterContent).scenarios, reviewNotesContent })
  await runValidations('phase5a', runDir, [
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
    // Task 5 fixture gate + Task 4B frozen-inventory handoff — legacy-inert on untyped spines.
    ...await buildFixtureFeasibilityChecks({ featureId, runDir, phaseId: 'phase5a' }),
    // Task 4 (fix B1): zero-or-one fixture-capability compatibility check.
    ...buildFixtureCompatibilityCheck('phase5a fixture capability compatibility', afterContent, { run: state.run, phaseId: 'phase5a' }),
    // Task 5 (fix B2): zero-or-one bounded vacuity lint.
    ...buildVacuityLintCheck('phase5a fixture vacuity lint', afterContent, { run: state.run, phaseId: 'phase5a' }),
  ], {
    failedOutputFiles: Object.values(roundPaths),
  })
}

export async function postValidatePhase5a(featureId, runDir, state) {
  const afterPath = await resolveDraftPath(state.task, runDir, 'phase5a')
  const beforePath = await resolvePreviousDraftPath(state.task, runDir, 'phase5a', { excludePath: afterPath })
  const { reviewNotes: reviewNotesPath, reviewDelta: reviewDeltaPath } =
    await resolveReadableReviewRoundPaths({
      phaseId: 'phase5a',
      featureId,
      runDir,
      round: parseDraftRound(afterPath),
    })
  const reviewNotesContent = await readRequiredText(reviewNotesPath)
  const reviewDeltaContent = await readRequiredText(reviewDeltaPath)
  const beforeContent = await readRequiredText(beforePath)
  // Item 5.5: injected BEFORE the no-diff check below — a review round whose
  // ONLY effect was dropping the pending-review row (nothing else revised)
  // must still read as "no real change", not be masked by re-injecting the
  // row first and only then comparing.
  const afterContent = await applyPendingReviewNoticeAtBoundary(afterPath, await readRequiredText(afterPath), state.task, featureId)
  // On 'accept' verdict (e.g. "- accept" in Final Disposition) the orchestrator may pass through the draft unchanged
  if (beforeContent === afterContent && !/^\s*[-*]\s*accept\s*$/mi.test(reviewDeltaContent)) {
    await archiveReviewRoundMaterials({ phaseId: 'phase5a', featureId, runDir, round: parseDraftRound(afterPath) })
    throw new Error(formatStructuredHalt({
      phaseId: 'phase5a',
      reason: 'phase5a-no-diff',
      expectedInput: beforePath,
      expectedOutput: `${afterPath} (must differ from EXPECTED_INPUT when the disposition is not 'accept')`,
      nextAction: `Either edit ${afterPath} to address findings in ${reviewNotesPath}, or set the Final Disposition in ${reviewDeltaPath} to '- accept', then run with --resume.`,
    }))
  }

  await runPhase5aValidations(featureId, runDir, state, { reviewNotesContent, reviewDeltaContent, beforeContent, afterContent, afterPath })
  logBypassEntries(state.run, 'phase5a', reviewDeltaContent)

  state.task.current_phase = 'phase_5a_review_refactor'
  state.task.return_to_phase = extractReturnToPhase(reviewDeltaContent, ['## Verdict After Refactor', '## Final Disposition'])
  updateLatestDraftMetadata(state.task, afterPath, 'phase5a')
  state.run.review_completed_at = new Date().toISOString()
  await stampPreservationAuditState({
    phaseId: 'phase5a', featureId, runDir, task: state.task, round: parseDraftRound(afterPath),
  })
  await writeArtifactLookup(featureId, runDir)
  await saveState(state)
  console.log('PHASE_5A_COMPLETE')
}
