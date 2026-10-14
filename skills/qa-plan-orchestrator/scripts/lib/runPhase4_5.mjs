// Thin I/O orchestrator for QPO Phase 4.5 (XF Audit).
// Composes pure/leaf helpers under xfAudit/ (batch-6 decomposition):
//   xfAuditPhaseGate      — already-complete / env-disabled short-circuits
//   loadXfFeatureContext  — draft resolution + feature_context_bundle + keyword-bag artifact
//   resolveXfReservoir    — retrieval/projection/partition + empty/failed short-circuit
//   dispatchXfAuditor     — --resume-or-dispatch qa-xf-auditor + shape validation
//   finalizeXfAuditDraft  — apply the audit, write the draft/summary/invariants
// Side effects stay isolated to this file and the leaves above: fs reads/writes, env
// reads, LLM dispatch via the existing runSingleAgent + OrchestratorSpawnSignal protocol.
// readOptionalFile/loadExistingAuditOrThrow physically moved to
// xfAudit/xfAuditArtifactIO.mjs; re-exported below for back-compat (see that
// file's own comment).
import { loadState, saveState } from './workflowState/runStateIO.mjs'
import { shortCircuitXfAudit } from './xfAudit/xfAuditPhaseGate.mjs'
import { loadFeatureContextBundle } from './xfAudit/loadXfFeatureContext.mjs'
import { resolveProjectedReservoir } from './xfAudit/resolveXfReservoir.mjs'
import { resolveAuditJson } from './xfAudit/dispatchXfAuditor.mjs'
import { finalizeXfAuditDraft } from './xfAudit/finalizeXfAuditDraft.mjs'
import { writeArtifactLookup } from './artifact/artifactLookup.mjs'
import { passThroughSimplifiedDraft } from './xfAudit/simplifiedXfPassThrough.mjs'

export { readOptionalFile, loadExistingAuditOrThrow } from './xfAudit/xfAuditArtifactIO.mjs'

const PHASE_GATE = 'phase_4_5_xf_audit'

export async function runPhase4_5(featureId, runDir) {
  const startedAt = Date.now()
  const state = await loadState(featureId, runDir)
  const { task } = state

  if (await shortCircuitXfAudit({ task, state, PHASE_GATE })) return

  // #963: on simplified, XF selection already ran before the outline, so 4.5
  // never creates a section or inserts a scenario after drafting — the draft
  // passes through unchanged as this round's draft.
  if (task.generator === 'simplified') {
    await passThroughSimplifiedDraft({ featureId, runDir, state })
    return
  }

  // Catalog reindex is now performed once in Phase 0 (reindex + draft promotion,
  // before wiki retrieval). Phase 4.5 no longer runs its own cmd-reindex preflight;
  // loadRelevantKnowledge → retrieve() still does an in-process staleness rebuild as
  // a backstop, and a genuinely unavailable catalog surfaces as reservoir_status:
  // failed (source retrieval_returned_unavailable) via resolveXfReservoir.mjs.
  const { draftMarkdown, featureContextBundle, priorXfAuditRaw } = await loadFeatureContextBundle({ featureId, runDir, task })

  const reservoir = await resolveProjectedReservoir({
    featureContextBundle, featureId, runDir, draftMarkdown, state, startedAt, PHASE_GATE,
  })
  if (reservoir.handled) {
    await writeArtifactLookup(featureId, runDir)
    return
  }
  const { projectedReservoir } = reservoir

  // Under orchestrator dispatch, resolveAuditJson's dispatch throws
  // OrchestratorSpawnSignal which runPhaseCli relays as SPAWN_MANIFEST — NOT
  // caught here, so it propagates unchanged. Control returns here only after
  // --resume.
  const auditJson = await resolveAuditJson({
    runDir, featureId, task, draftMarkdown, featureContextBundle, projectedReservoir, priorXfAuditRaw,
  })

  const { draftOutPath, round } = await finalizeXfAuditDraft({
    runDir, auditJson, projectedReservoir, draftMarkdown, priorXfAuditRaw, startedAt, task,
  })

  // Advance state.
  task.current_phase = PHASE_GATE
  task.latest_draft_path = draftOutPath
  task.latest_draft_phase = 'phase4_5'
  task[`phase4_5_round`] = round
  task.phase4_5_material_outputs_written = true
  await writeArtifactLookup(featureId, runDir)
  await saveState(state)
  console.log('PHASE_4_5_COMPLETE')
}
