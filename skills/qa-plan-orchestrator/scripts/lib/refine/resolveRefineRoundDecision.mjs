// Edge (I/O): resolve this round's feature decision, prepare capability
// evidence, and decide whether the round is a no-op (spec §5, revision 25 —
// the decision + capability lifecycle resolve BEFORE the no-op return). Two
// failure shapes hid behind the old ordering this fixed: (1) an undecided
// legacy plan could no-op forever without ever being asked, and (2) a draft
// promotion/demotion or an article edit changes nothing in the context/ hash
// set, so REFINE_NOOP would silently swallow a real trust-state change.
// Direct refine accepts the same declaration channel as the phase pipeline
// (--refine <KEY> --feature-type "…" / FQPO_FEATURE_TYPE), and may self-heal
// from a complete task answer for plans finalized before phase 2.5 persisted.
//
// Never calls process.exit itself — returns a halt descriptor (see
// ./loadRefineRoundState.mjs's doc comment for why). Extracted out of
// runRefine (batch-7, step 8).
//
// SIGNAL PROTOCOL: prepareRefineCapabilityEvidence (lib/refine/
// prepareRefineCapabilityEvidence.mjs) can throw OrchestratorSpawnSignal or
// CapabilityDiscoveryHalt — there is NO try/catch here, so both propagate
// through this function and through runRefine unmodified (pinned by
// scripts/test/refine/prepareRefineCapabilityEvidence.test.mjs at the unit
// level, and ../../refine.capabilityDiscoveryHalt.test.mjs end-to-end).
import { resolveDecisionContext, buildCapabilityLifecycleFingerprint, capabilityStaleNotices } from '../featureRouting/decisionContext.mjs'
import { prepareRefineCapabilityEvidence } from './prepareRefineCapabilityEvidence.mjs'
import { isRefineNoop } from './refineNoopGate.mjs'

export async function resolveRefineRoundDecision({ featureId, runDir, state, prevManifest, buildRefineEvidenceManifest }) {
  const resolved = await resolveDecisionContext({
    featureId, task: state.task, env: process.env, allowTaskSelfHeal: true,
  })
  if (!resolved.ok) {
    return { halt: true, haltText: resolved.haltText, exitCode: 5 }
  }
  for (const notice of capabilityStaleNotices({ featureId, decision: resolved.decision, mapEntry: resolved.mapEntry })) {
    console.warn(`[refine] ${notice}`)
  }
  // Item 5.3/5.4: prepare (and, on first entry, dispatch) remote capability evidence
  // BEFORE the lifecycle fingerprint is computed, so a fresh draft-adoption/association
  // is visible to the no-op compare exactly like a promotion/demotion/article edit
  // already is. The capability-fetch lane is default-on here too (same policy as the
  // fresh phase-2.5 leg) — see lib/refine/prepareRefineCapabilityEvidence.mjs for the
  // ordering rationale and its own OrchestratorSpawnSignal/CapabilityDiscoveryHalt
  // propagation (not caught here). `currentPendingReview` is this round's PRE-existing
  // task.json marker — the "stay stale" degrade path returns it unchanged rather than
  // fabricating or wrongly clearing it.
  const decisionContext = await prepareRefineCapabilityEvidence({
    decisionContext: resolved, runDir, featureId, env: process.env,
    currentPendingReview: state.task.capability_draft_pending_review ?? null,
  })
  const pendingReview = decisionContext.pendingReview ?? null
  // The lifecycle fingerprint rides in the SAME hash set the no-op compares, so a
  // promotion/demotion/article edit is an evidence change like any other.
  const lifecycleHashes = { 'capability:lifecycle': await buildCapabilityLifecycleFingerprint({ decisionContext }) }
  const postGateManifest = await buildRefineEvidenceManifest(runDir, lifecycleHashes)

  if (isRefineNoop(prevManifest, postGateManifest)) {
    console.log(`REFINE_NOOP: evidence hash set unchanged since the last refine/finalization for ${featureId}; baseline untouched`)
    return { halt: false, noop: true }
  }
  return { halt: false, noop: false, decisionContext, pendingReview, lifecycleHashes }
}
