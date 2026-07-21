// Item 5.3/5.4 (plan 2026-07-16-parity-capability-gaps-remediation.md; ADR
// 0025 §4/§5). The shared fresh/refine capability-evidence PREPARATION step:
// given a resolved decisionContext whose capability lane is `required`,
// decide which of four stages a run is at.
//
//   local          — an already-usable local article resolves (the PRE-
//                    EXISTING resolveCapabilityMatrixPaths gate found it).
//                    Delta 3: remote-built and pre-existing local drafts are
//                    the SAME thing, so a restored historical `status: draft`
//                    article gets the identical pendingReview marker a freshly
//                    remote-built one gets — there is no origin field
//                    anywhere to distinguish them.
//   fetch-prepared — no local article; a fetch generation ran (or was already
//                    on disk) but the draft-resolver agent has not written its
//                    draft yet. The CALLER dispatches the agent from here.
//   draft-adopted  — the resolver's draft now exists, validated ok, and was
//                    published + associated. Callers get the FRESH map entry.
//   unreachable    — the draft exists but failed validation (or the existing
//                    manifest was corrupt) — a typed degrade, never a crash.
//
// This module does NOT dispatch the draft-resolver agent itself:
// `runSingleAgent` throws `OrchestratorSpawnSignal` as control flow, and that
// throw has to propagate all the way up through the CLI's main guard exactly
// like the existing spine-resolver dispatch (see runPhase2_5.mjs). Mixing
// that throw-to-suspend behavior into this function's fetch/validate/persist
// logic would make it impossible for a caller to reason about synchronously —
// the caller (runPhase2_5.mjs / refine.mjs) owns dispatch and its own
// fresh-hard-fails-vs-refine-stays-stale POLICY on `unreachable`; this module
// only reports what stage things are at.
//
// Batch 2B decomposition: this file is now the I/O-composition root. Three
// responsibilities that used to live inline here now have their own leaves,
// all re-exported below so every existing import path keeps working (facade
// removal is Batch 9):
//   capabilityFetchEnvPolicy.mjs      — resolveCapabilityFetchExecFile /
//                                       resolveCapabilityFetchConfluenceConfig,
//                                       i.e. the FQPO_ENABLE_CAPABILITY_FETCH
//                                       predicate: the capability-fetch lane
//                                       is ON by default (Item 4,
//                                       2026-07-17-capability-evidence-
//                                       acquisition/plan.md) and every
//                                       plausible "off" token opt-outs it
//                                       fail-safe; an unrecognized value
//                                       throws rather than silently going
//                                       live. `fetchOrDiagnose` below is the
//                                       decision site that actually consumes
//                                       the resolved execFile/confluenceConfig.
//   capabilityEvidenceStages.mjs      — the four stage builders (local /
//                                       manifest-read / unreachable /
//                                       draft-adopted) + their path helpers.
//   capabilityDraftPromptRenderer.mjs — renderCapabilityDraftPrompt /
//                                       describeCapabilityFetchFailure.
// The discovery-halt-or-fetch decision stays HERE rather than moving to
// capabilityEvidenceStages.mjs: it calls discoverCapabilityCandidate, which
// lives in capabilityDiscovery.mjs — a module already inside a pre-existing,
// baselined import cycle (test-support/qpo-ratchet/baseline.json; see the
// capabilityDiscovery.mjs decomposition commit for the full trace). This
// file is ALREADY a member of that same cycle, so importing
// capabilityDiscovery.mjs here grows nothing; a NEW leaf importing it would
// have joined the cycle as a fresh member and read as a regression.
import { runCapabilityFetch } from './capabilityFetchRunner.mjs'
import { discoverCapabilityCandidate } from './capabilityDiscovery.mjs'
import { CapabilityDiscoveryHalt, renderCapabilityDiscoveryHalt } from './capabilityDiscoveryHalt.mjs'
import { OrchestratorSpawnSignal } from '../spawnAgents.mjs'
import { resolveCapabilityFetchExecFile, resolveCapabilityFetchConfluenceConfig } from './capabilityFetchEnvPolicy.mjs'
import { renderCapabilityDraftPrompt, describeCapabilityFetchFailure } from './capabilityDraftPromptRenderer.mjs'
import {
  fetchRootFor, manifestPathFor, draftPathFor, pathExists,
  localStage, readManifestIfPresent, unreachable, adoptDraft,
} from './capabilityEvidenceStages.mjs'

export { resolveCapabilityFetchExecFile, resolveCapabilityFetchConfluenceConfig }
export { renderCapabilityDraftPrompt, describeCapabilityFetchFailure }

// I/O edge: Task 5 (capability-evidence-acquisition plan) — DISCOVERY,
// immediately before any research is spent. The caller scopes this to
// `!existing.present` (round 2, Important 1): once a fetch generation is on
// disk, re-firing here would re-halt a resumed run whose already-validated
// draft could then never be adopted. A proposal HALTS — throws a typed
// CapabilityDiscoveryHalt, never a plain Error and never an exit code
// assigned here (Task 6 owns exit-code mapping) — and NO AUTO-BIND, nothing
// is written by this call. The operator answers via the declaration channel
// (capability_matrix=<slug> to accept, capability_matrix_rejected=<slug> to
// decline and research instead — decisionContext.mjs's
// applyDeclaredDiscoveryAnswer). `mode` selects the leg-correct NEXT_ACTION
// re-entry command on the halt (fresh `--resume`, refine `--refine <id>`).
async function haltOnDiscoveredCandidate({ decisionContext, env, featureId, mode }) {
  const proposedCandidate = await discoverCapabilityCandidate({
    decision: decisionContext.decision, mapEntry: decisionContext.mapEntry, env,
  })
  if (proposedCandidate) {
    throw new CapabilityDiscoveryHalt(renderCapabilityDiscoveryHalt({ featureId, decision: decisionContext.decision, candidate: proposedCandidate, mode }))
  }
}

// I/O edge: degrade-not-crash for the fetch lane (no execFile injected, or
// the subprocess lane genuinely failed) — a missing/failed fetch generation
// is exactly as "no evidence available yet" as a failed draft validation,
// never an uncaught crash of the whole phase. The lane is ON by default
// (capabilityFetchEnvPolicy.mjs's resolveCapabilityFetchExecFile), and
// `runCapabilityFetch` itself throws synchronously (before any subprocess
// runs) whenever a caller's env resolves execFile to undefined — an
// explicit opt-out, never an implicit one — so no live subprocess is ever
// spawned by accident. Returns the typed diagnostics for
// `unreachable`, or null on success; re-throws OrchestratorSpawnSignal
// (control flow, not a failure — the live Confluence summarizer hands off to
// the orchestrator via this signal, which must propagate to spawn
// qa-capability-summarizer and re-enter via --resume, never degrade to
// unreachable and silently skip waiting for the summary; refine.mjs's
// prepareRefineCapabilityEvidence holds the same invariant).
async function fetchOrDiagnose({ decisionContext, runDir, featureId, env, execFile, fetchImpl, lookup, now, confluenceConfig, summarize }) {
  try {
    await runCapabilityFetch({
      reference: decisionContext.decision.legacy_reference,
      runDir, featureId, env, execFile, fetchImpl, lookup, now, confluenceConfig, summarize,
    })
    return null
  } catch (error) {
    if (error instanceof OrchestratorSpawnSignal) throw error
    console.warn(`[capability-evidence] CAPABILITY_FETCH_FAILED: ${error.message}`)
    return [{ code: 'CAPABILITY_FETCH_FAILED', message: error.message }]
  }
}

// I/O edge (Item 5.3/5.4): the shared fresh/refine capability-evidence
// preparation step. Only meaningful when
// `decisionContext.decision.capability_applicability === 'required'` —
// callers gate on that themselves. `mode` ('fresh'|'refine') is LOAD-BEARING:
// it selects the leg-correct NEXT_ACTION on the CapabilityDiscoveryHalt
// haltOnDiscoveredCandidate throws (naming the wrong one is the exact bug
// this halt exists to avoid). It does NOT change this function's own stage
// decision — fresh-vs-refine POLICY (hard-fail vs stale-retain on
// `unreachable`) is entirely the caller's job.
// `confluenceConfig` is threaded through as pure DATA and defaults to "none".
// This module deliberately does NOT call resolveCapabilityFetchConfluenceConfig
// itself: a caller that wants a live Confluence search opts in explicitly
// (runPhase2_5.mjs / refine.mjs do, alongside the execFile they already
// resolve) — resolving it here would re-open the exact leak this default
// exists to close, since every offline test driving this function would
// silently read real credentials again.
export async function ensureCapabilityEvidence({
  decisionContext, runDir, featureId, env = process.env, mode, execFile, fetchImpl, lookup, now,
  confluenceConfig = null, summarize = null,
}) {
  if (Array.isArray(decisionContext.capabilityMatrixPaths) && decisionContext.capabilityMatrixPaths.length > 0) {
    return localStage(decisionContext)
  }

  const fetchManifestPath = manifestPathFor(runDir, featureId)
  const fetchRoot = fetchRootFor(runDir, featureId)
  const draftPath = draftPathFor(runDir, featureId)

  const existing = await readManifestIfPresent(fetchManifestPath)
  if (existing.present && !existing.ok) {
    console.warn(`[capability-evidence] CAPABILITY_FETCH_MANIFEST_CORRUPT: ${fetchManifestPath} (${existing.error})`)
    return unreachable(decisionContext, [{ code: 'CAPABILITY_FETCH_MANIFEST_CORRUPT', message: existing.error }], fetchManifestPath)
  }
  if (!existing.present) {
    await haltOnDiscoveredCandidate({ decisionContext, env, featureId, mode })
    const fetchFailure = await fetchOrDiagnose({ decisionContext, runDir, featureId, env, execFile, fetchImpl, lookup, now, confluenceConfig, summarize })
    if (fetchFailure) return unreachable(decisionContext, fetchFailure, fetchManifestPath)
  }

  if (await pathExists(draftPath)) {
    return adoptDraft({ decisionContext, draftPath, fetchManifestPath, fetchRoot, featureId, env })
  }
  return { stage: 'fetch-prepared', decisionContext, article: null, pendingReview: null, fetchManifestPath }
}

// Pure: derive the {capabilityMatrixPaths, capabilitySlug} downstream callers
// need from an ensureCapabilityEvidence() result, AND fold them into a fully
// self-consistent `decisionContext` (the same shape `resolveDecisionContext`
// would have produced had the article existed from the start). `draft-adopted`
// only updates `decisionContext.mapEntry` on ensureCapabilityEvidence's own
// return (per this module's literal contract above) — the freshly resolved
// article path/slug live in `pendingReview` instead, so this composes them
// back in. `local`/`unreachable` stages already carry the right (unchanged)
// `capabilityMatrixPaths` on `decisionContext`, so this is a no-op override
// for them. Exported so runPhase2_5.mjs and refine.mjs derive the SAME
// downstream state instead of two drifting copies.
export function resolvedCapabilityMatrixState(ensured) {
  const capabilityMatrixPaths = ensured.pendingReview
    ? [ensured.pendingReview.path]
    : (ensured.decisionContext.capabilityMatrixPaths || [])
  const capabilitySlug = ensured.pendingReview
    ? ensured.pendingReview.slug
    : (ensured.decisionContext.capabilitySlug ?? null)
  return {
    decisionContext: { ...ensured.decisionContext, capabilityMatrixPaths, capabilitySlug },
    capabilityMatrixPaths,
    capabilitySlug,
  }
}
