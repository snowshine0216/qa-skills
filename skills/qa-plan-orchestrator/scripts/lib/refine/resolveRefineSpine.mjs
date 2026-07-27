// Edge (I/O): spec §5 step 2 — rerun the spine resolver on new evidence only. Reuses
// runPhase2_5.mjs's dispatch/resume machinery (runSingleAgent, agentName
// qa-spine-resolver) and hands the raw resolver output to the SAME shared
// finalizer (finalizeSpineContract.mjs, Item 4.4) the fresh leg uses. Idempotent
// across repeated resume invocations: resolutionPath is left on disk for the
// caller (runRefine's commit phase) to archive only once the whole round
// succeeds, so a retry after a downstream failure re-merges the same
// already-resolved output instead of re-dispatching the agent.
//
// Returns { refreshed: true, status: 'refreshed' } once a validated,
// override-merged spine has been written back to coverage_spine.json.
// `refreshed: false` covers THREE outcomes the caller (buildRefineDiffPrompt /
// buildRefineSpineStaleMessage) must tell apart: 'absent' — no
// coverage_spine.json exists at all (phase 2.5 never ran; --refine cannot
// bootstrap one); 'stale' + `spineMalformed` — the file exists but is not
// valid JSON (distinct from 'absent': the operator must fix/delete it, not
// re-run a phase 2.5 that PHASE_ALREADY_COMPLETE would just no-op); plain
// 'stale' — a prior parseable spine exists but this round's resolver output
// was missing/invalid, so the existing spine is kept untouched.
//
// Never throws for a spine failure EXCEPT the one case Task 6 (2026-07-17
// capability-evidence-acquisition plan) carves out in applySpineResultPolicy
// below — a `required` decision with NOTHING consumed hard-blocks --refine
// too, matching runPhase2_5.mjs ("required means consumed", ADR 0025 §3). That
// throw is safe only because its remedy is in-band and reachable — see the
// throw site. Every OTHER spine failure degrades (never throws); DOES
// propagate OrchestratorSpawnSignal (the dispatch itself) unchanged.
// `contextBuilder` is injectable (round 2, F4) so its failure path is
// testable without corrupting the committed taxonomy reference.
//
// Moved out of refine.mjs (batch-7, step 5: spine refresh) and split into
// named sub-steps (pure structural extraction — sequence and every
// console.warn/throw text byte-identical) so the top-level function stays
// under the 50-line limit: dispatchOrLoadSpineResolution (the dispatch-or-load
// leg), buildSpineResultOrDegrade (the try/catch around contextBuilder),
// applySpineResultPolicy (the diagnostics-driven accept/reject/write).
//
// SIGNAL PROTOCOL, preserved exactly across the split: runSingleAgent (inside
// dispatchOrLoadSpineResolution) has NO try/catch around it —
// OrchestratorSpawnSignal propagates unmodified (pinned end-to-end by
// ../../refine.spineResolve.test.mjs's dispatch test, re-verified green, plus
// the new focused in-process ./resolveRefineSpine.test.mjs "SIGNAL
// PROPAGATION" case proving it is a DIFFERENT try scope than the
// contextBuilder catch below). contextBuilder's throw is caught ONLY inside
// buildSpineResultOrDegrade — the same narrow scope as before the split,
// characterized BEFORE the move by
// ./resolveRefineSpine.contextFailure.test.mjs (moved verbatim). The
// requiredConsumption throw (error.code = 6) inside applySpineResultPolicy
// propagates up uncaught, exactly as before.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJson } from '../../../../../lib/json-io.mjs'
import { runSingleAgent } from '../spawnAgents.mjs'
import { buildRefineSpineResolvePrompt } from './spineRefreshPrompt.mjs'
import { buildRefineValidationContext } from './buildRefineValidationContext.mjs'

// Round-scoped resolver output — deliberately NOT coverage_spine.json itself. That
// path already holds stale content every round, which would fool runSingleAgent's
// readiness check (readExistingOutputIfReady) into treating the spine as "already
// resolved" and skipping dispatch entirely.
export const SPINE_RESOLUTION_FILENAME = 'refine_spine_resolution.json'

// I/O: best-effort JSON load — ENOENT or malformed content both collapse to null,
// never throw. A spine failure must never block --refine (spec §5) — the caller
// treats null as "nothing usable here" and falls back to the stale spine.
async function loadJsonOrNull(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

// I/O (P1 adversarial-review fix): like loadJsonOrNull, but preserves the
// ENOENT-vs-malformed distinction instead of collapsing both to null — WRONG
// for coverage_spine.json itself: a malformed-but-PRESENT spine collapsing to
// the SAME 'absent' message as a spine that never existed sends the operator
// to a phase 2.5 that PHASE_ALREADY_COMPLETE would just no-op, hiding the
// corruption. Never throws — malformed JSON is reported via the returned
// shape, not thrown.
async function loadSpineWithDiagnosis(path) {
  let raw
  try {
    raw = await readFile(path, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return { status: 'absent', value: null, error: null }
    throw err
  }
  try {
    return { status: 'ok', value: JSON.parse(raw), error: null }
  } catch (err) {
    return { status: 'malformed', value: null, error: err.message }
  }
}

// I/O (no try/catch around runSingleAgent — see SIGNAL PROTOCOL above): load the
// round-scoped resolver output if it is already on disk (resume), else dispatch
// qa-spine-resolver and re-read once resumed.
async function dispatchOrLoadSpineResolution(featureId, runDir, decisionContext, resolutionPath) {
  const resolved = await loadJsonOrNull(resolutionPath)
  if (resolved) return resolved
  const prompt = buildRefineSpineResolvePrompt({
    featureId,
    runDir,
    decision: decisionContext.decision,
    capabilityMatrixPaths: decisionContext.capabilityMatrixPaths,
    capabilitySlug: decisionContext.capabilitySlug,
    resolutionPath,
  })
  await runSingleAgent(`refine-spine-${featureId}`, prompt, resolutionPath, { phaseId: 'refine', runDir, agentName: 'qa-spine-resolver' })
  // Under SPAWN_BRIDGE=orchestrator this throws OrchestratorSpawnSignal (relayed by
  // runRefine's main guard as SPAWN_MANIFEST); control returns here only after
  // --resume, once resolutionPath exists.
  return loadJsonOrNull(resolutionPath)
}

// Fix round 2, Finding 4 (contract breach): the context builder can THROW —
// parseTaxonomyAxisValues fail-louds with TAXONOMY_AXIS_UNRESOLVED on an
// incompatible taxonomy-heading rename (RD-Q3), which is by-design on the
// fresh-authoring path but violated this function's never-throw promise
// here. Degrade: log the reason loudly, keep the stale spine, never block
// --refine. (The builder performs no dispatch, so no OrchestratorSpawnSignal
// can be swallowed by this catch — it is a DIFFERENT try scope than
// dispatchOrLoadSpineResolution's runSingleAgent call above.)
async function buildSpineResultOrDegrade(contextBuilder, args) {
  try {
    return { ok: true, result: await contextBuilder(args) }
  } catch (err) {
    console.warn(`[refine] REFINE_SPINE_CONTEXT_FAILED: ${err.message} — coverage spine kept stale this round (degraded, not silent)`)
    return { ok: false }
  }
}

// Gap 4 / Task 6 policy: a spoofed/invalid capability citation, or a
// `required` decision with nothing consumed, must NOT overwrite the last
// valid spine — fresh hard-fails; refine retains prior bytes (revision 3 /
// ADR 0025 §3). Every other outcome either writes the refreshed spine or
// stays stale with the rejection reasons printed.
async function applySpineResultPolicy(spinePath, featureId, result) {
  if (result.diagnostics.capabilityErrors.length > 0) {
    for (const e of result.diagnostics.capabilityErrors) console.warn(`[refine] spine re-resolution rejected: dimension "${e.dimensionId}" cites ${e.token} but ${e.reason}`)
    return { refreshed: false, status: 'stale' }
  }
  // Task 6: unlike the capabilityErrors branch above (a spoofed/invalid
  // citation — that stale-retain policy stays alone), a `required` decision
  // with nothing consumed is the ONE case that hard-blocks --refine, matching
  // runPhase2_5.mjs's fresh + finalized-re-entry legs. Acceptable only because
  // the remedy is in-band and reachable: re-declare
  // capability_applicability=not-applicable via FQPO_FEATURE_TYPE (or supply
  // the missing evidence) on the next --refine invocation — proven by
  // refine.spineResolve.test.mjs's remedy case. error.code=6 matches
  // runPhase2_5.mjs's exit code for the identical gate.
  if (result.diagnostics.requiredConsumption) {
    const error = new Error(
      `REFINE_SPINE_INVALID: ${result.diagnostics.requiredConsumption.code} — ${result.diagnostics.requiredConsumption.message}\n` +
      `feature ${featureId}; clear the halt by re-declaring capability_applicability=not-applicable via FQPO_FEATURE_TYPE ` +
      '(--refine ... --feature-type "...capability_applicability=not-applicable") if the capability lane genuinely does not apply, ' +
      'or supply the missing evidence and re-run --refine.',
    )
    error.code = 6
    throw error
  }

  for (const warning of result.diagnostics.warnings) console.warn(`[refine] ${warning}`)
  if (!result.ok) {
    // Fix round 2, Finding 3: the errors were silently discarded here,
    // leaving a reason-less REFINE_SPINE_STALE — surface each rejection
    // reason on the same warn channel before falling back to the stale spine.
    for (const err of result.diagnostics.errors) console.warn(`[refine] spine re-resolution rejected: ${err}`)
    return { refreshed: false, status: 'stale' }
  }

  await writeJson(spinePath, result.spine)
  return { refreshed: true, status: 'refreshed' }
}

export async function resolveRefineSpine(featureId, runDir, decisionContext, contextBuilder = buildRefineValidationContext) {
  const spinePath = join(runDir, 'coverage_spine.json')
  const spineDiagnosis = await loadSpineWithDiagnosis(spinePath)
  if (spineDiagnosis.status === 'absent') return { refreshed: false, status: 'absent' }
  if (spineDiagnosis.status === 'malformed') {
    // Treated as 'stale' (refine proceeds degraded, same as a valid-but-unrefreshed
    // spine) — but the caller must print the distinct REFINE_SPINE_MALFORMED message,
    // never the generic stale wording, so the parse error + path stay visible.
    return { refreshed: false, status: 'stale', spineMalformed: { path: spinePath, error: spineDiagnosis.error } }
  }
  const staleSpine = spineDiagnosis.value

  const resolutionPath = join(runDir, SPINE_RESOLUTION_FILENAME)
  const resolved = await dispatchOrLoadSpineResolution(featureId, runDir, decisionContext, resolutionPath)
  if (!resolved) return { refreshed: false, status: 'stale' }

  const built = await buildSpineResultOrDegrade(contextBuilder, { featureId, runDir, decisionContext, resolved, staleSpine })
  if (!built.ok) return { refreshed: false, status: 'stale' }

  return applySpineResultPolicy(spinePath, featureId, built.result)
}
