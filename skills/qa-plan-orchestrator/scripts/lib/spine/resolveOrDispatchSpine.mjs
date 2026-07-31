// Spine load-or-dispatch-or-reuse (batch-6). Extracted out of runPhase2_5.mjs.
//
// SIGNAL PROTOCOL: runSingleAgent throws OrchestratorSpawnSignal under
// orchestrator dispatch (spawnAgents.mjs), which runPhaseCli relays as
// SPAWN_MANIFEST. There is deliberately NO try/catch around the runSingleAgent
// call below — the throw must propagate through this function, through
// runPhase2_5, and out to runPhaseCli unmodified. Control returns here only
// after --resume, once coverage_spine.json exists.
import { readFile } from 'node:fs/promises'
import { buildSpineResolverPrompt } from './spineResolverInputs.mjs'
import { resolveSiblingSpine } from './siblingSpineGate.mjs'
import { runSingleAgent } from '../spawnAgents.mjs'

/**
 * No spine on disk: dispatch qa-spine-resolver. A spine already on disk:
 * spec §8's reuse/resolve/grandfather/fail decision table via
 * resolveSiblingSpine — 'resolve' dispatches to an attempt file (never
 * coverage_spine.json directly, and only returns once a provenance-valid
 * attempt is available); 'fail' throws before any dispatch, preserving the
 * existing spine untouched.
 */
export async function resolveOrDispatchSpine({ spinePath, featureId, runDir, decision, collapseDecisions = {}, capabilityMatrixPaths, capabilitySlug, manifestState, env, siblingFeedbackRedispatch = false }) {
  let spine = await loadExistingSpineOrThrow(spinePath, featureId)
  if (!spine) {
    const prompt = buildSpineResolverPrompt({ featureId, runDir, decision, collapseDecisions, capabilityMatrixPaths, capabilitySlug, siblingManifest: manifestState.manifest })
    await runSingleAgent(`spine-${featureId}`, prompt, spinePath, { phaseId: 'phase2_5', runDir, agentName: 'qa-spine-resolver' })
    // Under orchestrator dispatch this throws OrchestratorSpawnSignal (relayed
    // by runPhaseCli as SPAWN_MANIFEST); control returns here only after --resume.
    spine = await loadExistingSpineOrThrow(spinePath, featureId)
  } else {
    // `refine` is intentionally omitted (not rerunRequested): that flag fires
    // on EVERY phase2_5 re-entry reason (routing regen, per-axis-expansion
    // resume, operator-overrides regen, etc.), not specifically "new sibling
    // evidence was requested" — the only signal this integration treats as an
    // explicit evidence-refresh request is FQPO_FORCE_SIBLING_FETCH (spec §8).
    spine = await resolveSiblingSpine({
      featureId, runDir, decision, collapseDecisions, capabilityMatrixPaths, capabilitySlug, spine, manifestState, env, siblingFeedbackRedispatch,
    })
  }
  return spine
}

// Loads coverage_spine.json. ENOENT -> null (fresh dispatch needed). Malformed
// JSON -> throws a clear, path-named error rather than silently re-dispatching
// over operator-visible state (mirrors runPhase4_5.mjs's loadExistingAuditOrThrow).
async function loadExistingSpineOrThrow(spinePath, featureId) {
  let raw
  try {
    raw = await readFile(spinePath, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return null
    throw err
  }
  try {
    return JSON.parse(raw)
  } catch (err) {
    throw new Error(`PHASE_2_5_MALFORMED_SPINE: ${spinePath} (feature ${featureId}) is not valid JSON: ${err.message}. Delete or repair the file, then re-run with --resume.`)
  }
}
