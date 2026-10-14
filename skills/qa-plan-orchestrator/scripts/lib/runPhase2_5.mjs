import { join } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { readJson } from '../../../../lib/json-io.mjs'
import { isPhasePast } from './workflowState/phaseOrder.mjs'
import { loadState, saveState, getSkillRoot } from './workflowState/runStateIO.mjs'
import { resolveDecisionContext, capabilityStaleNotices } from './featureRouting/decisionContext.mjs'
import { readCurrentSiblingManifestState } from './spine/siblingSpineGate.mjs'
import { prepareCapabilityEvidence } from './capability/prepareCapabilityEvidence.mjs'
import { readCapabilityArticleOrFail } from './capability/readCapabilityArticleOrFail.mjs'
import { resolveOrDispatchSpine } from './spine/resolveOrDispatchSpine.mjs'
import { enforceCollapseConfirmation } from './spine/collapseGate.mjs'
import { readCollapseShard, resolveCollapseMapDir } from './spine/collapseMapStore.mjs'
import { finalizeAndValidateSpineResult } from './spine/finalizeAndValidateSpine.mjs'
import { buildSiblingCitationFeedback } from './spine/siblingCitationFeedback.mjs'
import { stampDecisionProvenance } from './trace/stampDecisionProvenance.mjs'
import { clearPhaseHalt, persistPhaseHalt } from './workflowState/phaseHaltPersistence.mjs'
import { prepareSourceObligationReview } from './spineEvidence/prepareSourceObligationReview.mjs'
import { recordSiblingCitationWarning, repairSiblingAccounting } from './spineEvidence/finalizedSpineRepair.mjs'
import { resolveSpineCoverageContractVersion } from './spineEvidence/spineContractAdmission.mjs'
import { activateSpineCoverageBindingsAttempt, captureAcceptedSpineAuthority, captureCurrentSpineAuthority, loadSpineCoverageAttempt, restoreAcceptedSpineAuthority } from './spineEvidence/spineCoverageAttempt.mjs'
import { applyStallRule, clearStall } from './stall/stallRule.mjs'
import { stallQuestion } from './stall/stallQuestions.mjs'
import { reviewSpineCoverageAttempt } from './spineEvidence/reviewSpineCoverageAttempt.mjs'

export { validateSpineShape } from './spine/spineShapeValidator.mjs'

const GATE = 'phase_2_5_coverage_spine'

function requestedSpineSourceFamilies(state) {
  if (Array.isArray(state.run.spine_coverage_source_families)) {
    return state.run.spine_coverage_source_families
  }
  const persisted = state.persistedTask?.requested_source_families
  return Array.isArray(persisted) ? persisted : (state.task.requested_source_families ?? [])
}

async function resolveDecisionOrHalt({ featureId, task, env, wasFinalized, rerunRequested }) {
  const decisionContext = await resolveDecisionContext({ featureId, task, env, allowTaskSelfHeal: wasFinalized && rerunRequested })
  if (!decisionContext.ok) {
    const error = new Error(decisionContext.haltText)
    error.code = 5
    throw error
  }
  for (const notice of capabilityStaleNotices({ featureId, decision: decisionContext.decision, mapEntry: decisionContext.mapEntry }))
    console.warn(`[phase2.5] ${notice}`)
  return decisionContext
}

export async function runPhase2_5(featureId, runDir, env = process.env, dependencies = {}) {
  const state = await loadState(featureId, runDir)
  const { task } = state
  const rerunRequested = String(task.return_to_phase || '').trim().toLowerCase() === 'phase2_5'
  const wasFinalized = isPhasePast(task.current_phase, GATE)
  const contractVersion = resolveSpineCoverageContractVersion({
    wasFinalized, version: task.spine_coverage_contract_version,
  })

  if (contractVersion === 1 && task.spine_coverage_contract_version !== 1) {
    task.spine_coverage_contract_version = 1
    state.run.spine_coverage_contract_version = 1
    state.run.spine_coverage_source_families = requestedSpineSourceFamilies(state)
    await saveState(state)
  }

  if (wasFinalized && !rerunRequested) {
    console.log('PHASE_ALREADY_COMPLETE: phase2_5')
    return
  }

  try {
    // The decision gate (ADR 0025): an undecided feature halts BEFORE dispatch,
    // persists the blocked state, and is asked ONCE EVER.
    const decisionContext = await resolveDecisionOrHalt({ featureId, task, env, wasFinalized, rerunRequested })
    // Stamp the decision where run_report.json can see it. S7 compares reports,
    // and the report's provenance block reads run.json alone.
    stampDecisionProvenance(state.run, decisionContext.decision)
    await saveState(state)
    await executePhase2_5({ featureId, runDir, env, state, decisionContext, wasFinalized, rerunRequested, dependencies })
    await clearStall({ runDir, phaseId: 'phase2_5' })
  } catch (caught) {
    // Stall rule (#958): the same failure fingerprint twice in a row halts with one question.
    const error = await applyStallRule({
      runDir, phaseId: 'phase2_5', error: caught,
      question: (reasonCode) => stallQuestion({ featureId, phaseId: 'phase2_5', reasonCode }),
    })
    await persistPhaseHalt({ featureId, runDir, phaseId: 'phase2_5', state, error })
    throw error
  }
}

async function executePhase2_5({ featureId, runDir, env, state, decisionContext, wasFinalized, rerunRequested, dependencies }) {
  const { task } = state
  const requestedFamilies = requestedSpineSourceFamilies(state)
  if (Array.isArray(state.persistedTask?.requested_source_families)) {
    task.requested_source_families = [...requestedFamilies]
  }
  if (task.spine_coverage_contract_version === 1) {
    if (requestedFamilies.length === 0) throw new Error('SPINE_SOURCE_FAMILIES_REQUIRED: strict contract v1 has no selected Phase 1 source families')
    await prepareSourceObligationReview({
      featureId, runDir, requestedFamilies,
    })
  }
  // The capability-fetch lane is default-on; operators can explicitly opt out.
  const evidenceState = await prepareCapabilityEvidence({ decisionContext, runDir, featureId, env })
  const spinePath = join(runDir, 'coverage_spine.json')
  const currentAuthority = await captureCurrentSpineAuthority(runDir)
  const acceptedAuthority = await captureAcceptedSpineAuthority(runDir)
  try {
    await activateSpineCoverageBindingsAttempt(runDir)
    await executeActivatedPhase2_5({ featureId, runDir, env, state, decisionContext, wasFinalized,
      rerunRequested, dependencies, evidenceState, spinePath, currentAuthority, acceptedAuthority })
  } catch (error) {
    await restoreAcceptedSpineAuthority(runDir, currentAuthority)
    throw error
  }
}

async function executeActivatedPhase2_5({ featureId, runDir, env, state, decisionContext, wasFinalized,
  rerunRequested, dependencies, evidenceState, spinePath, currentAuthority, acceptedAuthority }) {
  const { task } = state
  const { decision, mapEntry, capabilitySlug, capabilityMatrixPaths, pendingReview } = evidenceState
  const repoRoot = join(getSkillRoot(), '..', '..')
  const manifestState = await readCurrentSiblingManifestState({ featureId, runDir, repoRoot })
  const siblingFeedbackPending = task.phase2_5_sibling_feedback_pending === true
  const collapseDecisions = await readCollapseShard(resolveCollapseMapDir(env), featureId)

  // spine/resolveOrDispatchSpine.mjs: load-or-dispatch-or-reuse; its own
  // OrchestratorSpawnSignal propagation is not caught here.
  const existingAttempt = await loadSpineCoverageAttempt(runDir)
  const spine = existingAttempt ?? await resolveOrDispatchSpine({
    spinePath, featureId, runDir, decision, collapseDecisions, capabilityMatrixPaths, capabilitySlug,
    manifestState, env, siblingFeedbackRedispatch: siblingFeedbackPending,
  })

  await enforceCollapseConfirmation({ spine, featureId, runDir, env })

  // Item 3.5: stanzas arrive POST-`subtractUnconfirmedValues`, so an
  // unconfirmed article value can neither drive per-axis expansion nor be
  // credited as consumed.
  await finalizePhase({ spine, featureId, runDir, env, task, state, decision, mapEntry, capabilityMatrixPaths, capabilitySlug, decisionContext, pendingReview, wasFinalized, rerunRequested, spinePath, manifest: manifestState.manifest, currentAuthority, acceptedAuthority, dependencies })
}

async function finalizePhase(args) {
  const { spine, featureId, runDir, env, task, state, decision, mapEntry, capabilityMatrixPaths, capabilitySlug, decisionContext, pendingReview, wasFinalized, rerunRequested, spinePath, manifest, currentAuthority, acceptedAuthority, dependencies } = args
  const article = await readCapabilityArticleOrFail({ capabilityMatrixPaths, decision, featureId })
  const spineCoverageContractVersion = task.spine_coverage_contract_version
  let finalized
  try {
    finalized = await finalizeAndValidateSpineResult({ spine, stanzas: article.stanzas, featureId, runDir, decision, mapEntry, capabilityMatrixPaths, capabilitySlug, env, decisionContext, pendingReview, freshAuthoring: !wasFinalized, degradeV2: wasFinalized && rerunRequested, spinePath, siblingFeedbackAttempted: task.phase2_5_sibling_feedback_round === 1, spineCoverageContractVersion })
  } catch (error) {
    await restoreAcceptedSpineAuthority(runDir, currentAuthority)
    throw error
  }
  const candidateBindings = task.spine_coverage_contract_version === 1
    ? await readJson(join(runDir, 'context', 'spine_obligation_bindings.json'))
    : null
  if (finalized.diagnostics.siblingConsumption && task.phase2_5_sibling_feedback_round !== 1) {
    await restoreAcceptedSpineAuthority(runDir, currentAuthority)
    await writeSiblingCitationFeedback(runDir, manifest)
    task.phase2_5_sibling_feedback_round = 1
    task.phase2_5_sibling_feedback_pending = true
    await saveState(state)
    return runPhase2_5(featureId, runDir, env, dependencies)
  }
  const finalizedSpine = finalized.diagnostics.siblingConsumption
    ? recordSiblingCitationWarning(finalized.spine)
    : repairSiblingAccounting(finalized.spine, finalized.diagnostics.siblingConsumedArtifactIds)
  if (finalized.diagnostics.siblingConsumption) console.warn('[phase2.5] SIBLING_EVIDENCE_NOT_CITED: resolver did not cite after 1 feedback round; proceeding with the advisory recorded.')
  task.phase2_5_sibling_feedback_pending = false
  await reviewSpineCoverageAttempt({ featureId, runDir, spine: finalizedSpine, bindings: candidateBindings,
    acceptedAuthority, strict: task.spine_coverage_contract_version === 1,
    beforeReview: dependencies.beforeSpineCoverageReview })
  advancePhase2_5State({ task, decision, pendingReview })
  clearPhaseHalt({ phaseId: 'phase2_5', state })
  await saveState(state)
  console.log('PHASE_2_5_COMPLETE')
}

async function writeSiblingCitationFeedback(runDir, manifest) {
  const contextDir = join(runDir, 'context')
  await mkdir(contextDir, { recursive: true })
  await writeFile(join(contextDir, 'phase2_5_round_feedback.md'), buildSiblingCitationFeedback(manifest), 'utf8')
}

// ADR 0025: a decision is decided or the run halted — clear any
// low-confidence marker a pre-0025 run left behind. Item 5.5: mirror the SAME
// pendingReview onto task.json that just rode through finalizeAndValidateSpine
// onto the spine — a promoted article clears the marker on the very next
// resolution rather than leaving it stale.
function advancePhase2_5State({ task, decision, pendingReview }) {
  task.feature_type = decision.feature_type
  task.legacy_reference = decision.legacy_reference
  task.capability_applicability = decision.capability_applicability
  delete task.type_unconfirmed
  if (pendingReview) {
    task.capability_draft_pending_review = pendingReview
  } else {
    delete task.capability_draft_pending_review
  }
  task.current_phase = GATE
}
