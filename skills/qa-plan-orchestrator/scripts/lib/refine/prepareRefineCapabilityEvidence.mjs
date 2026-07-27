// I/O edge (Item 5.3/5.4): refine's version of the capability-evidence
// preparation step (runPhase2_5.mjs owns the fresh-leg twin,
// capability/prepareCapabilityEvidence.mjs — same shared
// `ensureCapabilityEvidence`, different POLICY on failure). Refine's existing
// philosophy governs everything here: `resolveRefineSpine` wraps its own
// context builder in the exact same try/log/degrade shape — missing or
// invalid remote capability evidence means "this round doesn't get fresh
// capability evidence," never a fatal --refine error. Only control-flow
// throws — `OrchestratorSpawnSignal` (a dispatch signal) and
// `CapabilityDiscoveryHalt` (a discovery-proposal ASK, final-whole-branch-
// review fix) — are re-thrown unchanged; every genuine FAILURE below them
// still degrades exactly as before.
//
// THE BUG this fixes (found on the final whole-branch review, reproduced
// before the fix, not just reasoned about): a `CapabilityDiscoveryHalt` used
// to be an ordinary `Error`, indistinguishable here from a real
// CAPABILITY_FETCH_FAILED-style failure, so it fell into the generic
// `console.warn(...CAPABILITY_EVIDENCE_PREPARE_FAILED...)` degrade below and
// the round proceeded as if nothing had happened — even though a candidate
// had just been proposed at score 1.00 and the halt's OWN text says an
// operator must ACCEPT or REJECT it, never silently continue. The run then
// fell through to resolveRefineSpine's requiredConsumption gate (exit 6),
// whose remedy text tells the operator to re-declare
// capability_applicability=not-applicable — precisely what the swallowed
// halt's text says never to do to escape a wrong/unconfirmed candidate. That
// is silent evidence loss caused by this tool's own printed instruction.
// `instanceof CapabilityDiscoveryHalt` is what lets this catch tell the two
// apart without touching the genuine-failure degrade policy Tasks 2/4/6 each
// deliberately left alone.
//
// Item 5.5: the returned decisionContext ALWAYS carries `.pendingReview`
// (never left undefined) so `resolveRefineSpine` -> `finalizeSpineContract`
// stamps/clears the spine top-level marker through the SAME shared step the
// fresh leg uses. `currentPendingReview` is this round's PRE-existing
// task.json marker — on a "stay stale" degrade (no fresh evidence this
// round) it is carried through unchanged rather than fabricated or wrongly
// cleared; only a DEFINITIVE resolution (not-required, or a completed local/
// draft-adopted lookup) is allowed to overwrite it.
//
// SIGNAL PROTOCOL: characterized BEFORE this catch was moved out of
// refine.mjs by scripts/test/refine/prepareRefineCapabilityEvidence.test.mjs
// (OrchestratorSpawnSignal / CapabilityDiscoveryHalt both propagate uncaught)
// plus the pre-existing, unchanged, mock-free
// scripts/test/refine.capabilityDiscoveryHalt.test.mjs subprocess smoke.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runSingleAgent, OrchestratorSpawnSignal } from '../spawnAgents.mjs'
import { deriveCapabilitySlug } from '../capability/capabilityFetchRunner.mjs'
import { ensureCapabilityEvidence, resolvedCapabilityMatrixState } from '../capability/ensureCapabilityEvidence.mjs'
import { renderCapabilityDraftPrompt, describeCapabilityFetchFailure } from '../capability/capabilityDraftPromptRenderer.mjs'
import { resolveCapabilityFetchExecFile, resolveCapabilityFetchConfluenceConfig } from '../capability/capabilityFetchEnvPolicy.mjs'
import { CapabilityDiscoveryHalt } from '../capability/capabilityDiscoveryHalt.mjs'
import { makeConfluenceSummarizer } from '../capability/capabilityConfluenceSummarizer.mjs'

// I/O edge (Item 5.3): bounded prompt + dispatch for the tool-less
// capability-draft resolver on the refine leg — SAME propagation pattern as
// every other refine dispatch (runSingleAgent throws OrchestratorSpawnSignal
// under SPAWN_BRIDGE=orchestrator, caught by refine.mjs's own CLI main guard;
// it is NOT caught here). Mirrors capability/prepareCapabilityEvidence.mjs's
// dispatchCapabilityDraftResolver exactly.
async function dispatchRefineCapabilityDraftResolver({ decisionContext, runDir, featureId, env, fetchManifestPath }) {
  const manifest = JSON.parse(await readFile(fetchManifestPath, 'utf8'))
  const fetchRoot = join(runDir, 'context', `capability_fetch_${featureId}`)
  const slug = deriveCapabilitySlug(decisionContext.decision.legacy_reference)
  const rendered = await renderCapabilityDraftPrompt({ manifest, fetchRoot, slug, decision: decisionContext.decision })
  if (!rendered.ok) {
    // #363: name the receipt diagnostics + a reachable action, not a hand-repair
    // of machine-owned artifacts.
    throw new Error(
      `REFINE_${rendered.code}: ${describeCapabilityFetchFailure(rendered, { featureId, fetchRoot, reentry: '--refine' })}`,
    )
  }
  const draftPath = join(runDir, 'context', `capability_matrix_draft_${featureId}.md`)
  await runSingleAgent(`refine-capability-draft-${featureId}`, rendered.prompt, draftPath, { phaseId: 'refine', runDir, agentName: 'qa-capability-draft-resolver' })
}

export async function prepareRefineCapabilityEvidence({ decisionContext, runDir, featureId, env, currentPendingReview }) {
  if (decisionContext.decision.capability_applicability !== 'required') {
    return { ...decisionContext, pendingReview: null }
  }
  try {
    // Entry-point edge: resolve both live-fetch dependencies here (subprocess
    // handle + Confluence credentials) and pass them down as data. Same
    // default-on lane gate as phase 2.5 (unset runs; only an explicit off-token
    // opts out); the library never resolves either itself.
    const execFile = resolveCapabilityFetchExecFile(env)
    const confluenceConfig = resolveCapabilityFetchConfluenceConfig(env)
    // Step 3 live dispatch (ADR 0025 §4), refine leg: same real summarizer as the
    // fresh phase-2.5 lane, tagged phaseId:'refine' so its spawn manifests and
    // --refine re-entry stay leg-correct. The catch below already re-throws the
    // OrchestratorSpawnSignal it raises on a Confluence multi-hit.
    const summarize = makeConfluenceSummarizer({ runSingleAgent, runDir, featureId, phaseId: 'refine' })
    let ensured = await ensureCapabilityEvidence({ decisionContext, runDir, featureId, env, mode: 'refine', execFile, confluenceConfig, summarize })
    if (ensured.stage === 'fetch-prepared') {
      await dispatchRefineCapabilityDraftResolver({ decisionContext, runDir, featureId, env, fetchManifestPath: ensured.fetchManifestPath })
      // Only reached under a non-throwing bridge — re-run to pick up the
      // just-written draft, mirroring resolveRefineSpine's own
      // dispatch/resume shape for the spine resolver itself.
      ensured = await ensureCapabilityEvidence({ decisionContext, runDir, featureId, env, mode: 'refine', execFile, confluenceConfig, summarize })
    }
    if (ensured.pendingReview) console.log(`CAPABILITY_DRAFT_PENDING_REVIEW: ${ensured.pendingReview.slug}`)
    if (ensured.stage === 'unreachable') {
      for (const d of ensured.article.diagnostics) {
        console.warn(`[refine] CAPABILITY_DRAFT_INVALID: ${d.code}${d.message ? `: ${d.message}` : ''} — capability evidence unavailable this round (degraded, not silent)`)
      }
      return { ...decisionContext, pendingReview: currentPendingReview } // stay stale — this round gets no fresh capability evidence
    }
    return { ...resolvedCapabilityMatrixState(ensured).decisionContext, pendingReview: ensured.pendingReview }
  } catch (error) {
    if (error instanceof OrchestratorSpawnSignal || error instanceof CapabilityDiscoveryHalt) throw error
    console.warn(`[refine] CAPABILITY_EVIDENCE_PREPARE_FAILED: ${error.message} — capability evidence unavailable this round (degraded, not silent)`)
    return { ...decisionContext, pendingReview: currentPendingReview }
  }
}

// Pure (Item 5.5): mirror a pendingReview value onto task.json's own field —
// `{slug, path}` sets it, `null` removes it (never left as a stale `null`
// key) — without mutating the input task object. Co-located here (not with
// the commit/archive step that calls it) because it is the direct
// counterpart of this function's own `pendingReview` output — same field,
// same lifecycle, one file.
export function withPendingReviewMirrored(task, pendingReview) {
  if (pendingReview) return { ...task, capability_draft_pending_review: pendingReview }
  const { capability_draft_pending_review, ...rest } = task
  return rest
}
