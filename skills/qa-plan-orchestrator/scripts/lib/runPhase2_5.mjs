// Thin I/O orchestrator for QPO Phase 2.5 (coverage-spine resolver, ADR
// 0013/0015/0025). Resolves the two-field feature DECISION (declaration or disk;
// no inference — halts and asks once if undecided) -> dispatches qa-spine-resolver
// via the existing runSingleAgent + OrchestratorSpawnSignal protocol -> hands the
// candidate spine to the shared finalizeSpineContract.mjs pipeline (Item 4.4),
// which merges operator_overrides forward on every regen, sanitizes, expands,
// validates provenance/accounting, and stamps the contract version.
//
// Composes leaf helpers under capability/ and spine/ (batch-6 decomposition):
//   capability/prepareCapabilityEvidence.mjs   — remote capability-draft lane prep + dispatch
//   capability/readCapabilityArticleOrFail.mjs — typed capability-article read
//   spine/resolveOrDispatchSpine.mjs           — spine load-or-dispatch-or-reuse
//   spine/finalizeAndValidateSpine.mjs         — finalize + phase2.5's throw-vs-degrade policy
import { join } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { writeJsonAtomic } from '../../../../lib/json-io.mjs'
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

// Re-exported so the existing import path (`../lib/runPhase2_5.mjs`, pinned by
// validateSpineShape.test.mjs) keeps working — the implementation itself moved
// to spineShapeValidator.mjs (Item 4.4) so finalizeSpineContract.mjs can call
// it without a finalizeSpineContract.mjs <-> runPhase2_5.mjs import cycle.
export { validateSpineShape } from './spine/spineShapeValidator.mjs'

const GATE = 'phase_2_5_coverage_spine'

// featureRouting/decisionContext.mjs owns the full halt/self-heal policy;
// this wrapper turns the halt into a typed error and prints any stale-capability
// notice. The caller persists every ordinary error before the CLI maps its code
// to a process exit status.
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

export async function runPhase2_5(featureId, runDir, env = process.env) {
  const state = await loadState(featureId, runDir)
  const { task } = state
  const rerunRequested = String(task.return_to_phase || '').trim().toLowerCase() === 'phase2_5'
  const wasFinalized = isPhasePast(task.current_phase, GATE)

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
    await executePhase2_5({ featureId, runDir, env, state, decisionContext, wasFinalized, rerunRequested })
  } catch (error) {
    await persistPhaseHalt({ featureId, runDir, phaseId: 'phase2_5', state, error })
    throw error
  }
}

async function executePhase2_5({ featureId, runDir, env, state, decisionContext, wasFinalized, rerunRequested }) {
  const { task } = state
  // Item 5.3/5.4: prepares (and, on first entry, dispatches) remote
  // capability evidence BEFORE the spine resolver runs — the lane is
  // default-on (FQPO_ENABLE_CAPABILITY_FETCH: unset means it runs; only an
  // explicit off-token opts out) — see capability/prepareCapabilityEvidence.mjs
  // for the ordering rationale and its own OrchestratorSpawnSignal
  // propagation (not caught here).
  const evidenceState = await prepareCapabilityEvidence({ decisionContext, runDir, featureId, env })
  const { decision, mapEntry, capabilitySlug, capabilityMatrixPaths, pendingReview } = evidenceState

  const spinePath = join(runDir, 'coverage_spine.json')
  const repoRoot = join(getSkillRoot(), '..', '..')
  const manifestState = await readCurrentSiblingManifestState({ featureId, runDir, repoRoot })
  const siblingFeedbackPending = task.phase2_5_sibling_feedback_pending === true
  const collapseDecisions = await readCollapseShard(resolveCollapseMapDir(env), featureId)

  // spine/resolveOrDispatchSpine.mjs: load-or-dispatch-or-reuse; its own
  // OrchestratorSpawnSignal propagation is not caught here.
  const spine = await resolveOrDispatchSpine({
    spinePath, featureId, runDir, decision, collapseDecisions, capabilityMatrixPaths, capabilitySlug, manifestState, env,
    siblingFeedbackRedispatch: siblingFeedbackPending,
  })

  // Stage 6 (P2.5.3): confirm any proposed collapse against
  // references/collapse-map/<KEY>.json before this candidate spine finalizes.
  await enforceCollapseConfirmation({ spine, featureId, runDir, env })

  // Item 3.5: stanzas arrive POST-`subtractUnconfirmedValues`, so an
  // unconfirmed article value can neither drive per-axis expansion nor be
  // credited as consumed.
  await finalizePhase({ spine, featureId, runDir, env, task, state, decision, mapEntry, capabilityMatrixPaths, capabilitySlug, decisionContext, pendingReview, wasFinalized, rerunRequested, spinePath, manifest: manifestState.manifest })
}

async function finalizePhase(args) {
  const { spine, featureId, runDir, env, task, state, decision, mapEntry, capabilityMatrixPaths, capabilitySlug, decisionContext, pendingReview, wasFinalized, rerunRequested, spinePath, manifest } = args
  const article = await readCapabilityArticleOrFail({ capabilityMatrixPaths, decision, featureId })
  const finalized = await finalizeAndValidateSpineResult({ spine, stanzas: article.stanzas, featureId, runDir, decision, mapEntry, capabilityMatrixPaths, capabilitySlug, env, decisionContext, pendingReview, freshAuthoring: !wasFinalized, degradeV2: wasFinalized && rerunRequested, spinePath, siblingFeedbackAttempted: task.phase2_5_sibling_feedback_round === 1 })
  if (finalized.diagnostics.siblingConsumption && task.phase2_5_sibling_feedback_round !== 1) {
    await writeSiblingCitationFeedback(runDir, manifest)
    task.phase2_5_sibling_feedback_round = 1
    task.phase2_5_sibling_feedback_pending = true
    await saveState(state)
    return runPhase2_5(featureId, runDir, env)
  }
  const finalizedSpine = finalized.diagnostics.siblingConsumption
    ? recordSiblingCitationWarning(finalized.spine)
    : repairSiblingAccounting(finalized.spine, finalized.diagnostics.siblingConsumedArtifactIds)
  if (finalized.diagnostics.siblingConsumption) console.warn('[phase2.5] SIBLING_EVIDENCE_NOT_CITED: resolver did not cite after 1 feedback round; proceeding with the advisory recorded.')
  task.phase2_5_sibling_feedback_pending = false
  await writeJsonAtomic(spinePath, finalizedSpine)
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

// The advisory is STAMPED INTO THE ARTIFACT, so it had better be true. It is
// written only when validateSiblingConsumption still fires after the one bounded
// feedback round — and that check now reads the spine's actual citations, not
// just the derived accounting row. Before it did, the 2026-07-27 pilot stamped
// this reason onto a spine carrying five valid sibling tokens, permanently
// telling every later reader that no sibling evidence was used.
function recordSiblingCitationWarning(spine) {
  const source_accounting = (spine.source_accounting || []).map((entry) =>
    entry.source === 'sibling_plans'
      ? { ...entry, reason: 'resolver did not cite after 1 feedback round' }
      : entry,
  )
  return { ...spine, source_accounting }
}

// The repair. When the spine DOES cite selected sibling artifacts but the derived
// accounting row still reads `empty` — a stale row carried forward from an
// earlier attempt — the row is corrected to match the citations rather than left
// to contradict them. A downstream consumer reads source_accounting, not the
// dimension sources, so a wrong row here is a wrong answer everywhere.
function repairSiblingAccounting(spine, consumedArtifactIds) {
  if ((consumedArtifactIds ?? []).length === 0) return spine
  const rows = spine.source_accounting || []
  const stale = rows.find((entry) => entry?.source === 'sibling_plans' && entry.outcome === 'empty')
  if (!stale) return spine
  console.warn(
    `[phase2.5] source_accounting.sibling_plans read "empty" while the spine cites ${consumedArtifactIds.length} `
    + 'selected sibling artifact(s); correcting the row to "used" — the citations are the evidence.'
  )
  return {
    ...spine,
    source_accounting: rows.map((entry) => (entry === stale
      ? { ...entry, outcome: 'used', reason: `cited ${consumedArtifactIds.length} selected sibling artifact(s)` }
      : entry)),
  }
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
