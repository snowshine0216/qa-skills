// Fix round 1, Finding 1: --refine's evidence-source re-dispatch step (plan-constraints.md
// "Evidence states, precedence, and surface scope" — "`--refine` retries both nonterminal
// states"). Mirrors uxEvidence/refineUxGate.mjs's defaultDispatchRecapture pattern
// (archive-then-dispatch so runSingleAgent's readiness check can't short-circuit on the
// stale file; no try/catch around the dispatch itself so OrchestratorSpawnSignal
// propagates unchanged) generalized from figma-only to any source family
// context/evidence_state_<KEY>.json tracks. Reconciliation runs BEFORE staleness is
// decided (risk/evidenceStateArtifactIO.mjs, Finding 2's function, reused here per its own
// doc note) so a source whose fresh artifact already landed on --resume is not
// re-dispatched forever. Runs before resolveRefineRoundDecision's manifest build (wired
// in refine.mjs) so a refreshed artifact's new hash is what the no-op gate compares —
// refine/refineNoopGate.mjs itself is untouched.
import { rename } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists, readJson } from '../../../../../lib/json-io.mjs'
import { runSingleAgent } from '../spawnAgents.mjs'
import { agentNameForSourceFamily } from '../spawn/agentNames.mjs'
import { buildPhase1Request } from '../promptDrafting/phase1RequestBuilders.mjs'
import { getSourceFamilyArtifactPaths } from '../promptDrafting/sourceFamilyPolicy.mjs'
import { getNormalizedTaskText } from '../promptDrafting/phaseTaskPrompt.mjs'
import { normalizeRequestedSourceFamilies } from '../workflowState/runtimeInputNormalization.mjs'
import { nowCompactTimestamp } from '../workflowState/workflowStateDefaults.mjs'
import { reconcileEvidenceStateFromArtifact } from '../risk/evidenceStateArtifactIO.mjs'
import { selectEvidenceSourcesToRedispatch } from './evidenceRedispatchPolicy.mjs'

// I/O: archive (never delete) a source family's existing artifacts OUT of context/ (to
// the run-dir root, mirroring defaultDispatchRecapture) so they are neither re-hashed by
// the evidence manifest nor mistaken for the fresh dispatch's own output.
async function archiveExistingArtifacts(runDir, featureId, sourceFamily, ts) {
  for (const relPath of getSourceFamilyArtifactPaths(sourceFamily, featureId)) {
    const abs = join(runDir, relPath)
    if (!(await fileExists(abs))) continue
    const base = relPath.split('/').pop().replace(/\.md$/, '')
    await rename(abs, join(runDir, `${base}_pre-refine_${ts}.md`))
  }
}

// Best-effort: reconciliation failure must never block --refine (matches every other
// degrade-not-throw step in this leg) — an unreconciled source just stays whatever it
// already was, still eligible for the nonterminal-retry branch below.
async function reconcileRequestedSources(runDir, featureId, requestedSources) {
  for (const sourceFamily of requestedSources) {
    try {
      await reconcileEvidenceStateFromArtifact({ runDir, featureId, sourceFamily })
    } catch (err) {
      console.warn(`[refine] evidence-state reconciliation skipped for ${sourceFamily}: ${err?.message || err}`)
    }
  }
}

export async function redispatchStaleSourceEvidence({ featureId, runDir, task, run }, deps = {}) {
  const { dispatchFn = runSingleAgent } = deps
  const requestedSources = normalizeRequestedSourceFamilies(task.requested_source_families)

  await reconcileRequestedSources(runDir, featureId, requestedSources)

  const evidenceState = await readJson(join(runDir, 'context', `evidence_state_${featureId}.json`), null)
  if (!evidenceState) return { redispatched: [] }

  const staleSources = selectEvidenceSourcesToRedispatch(evidenceState).filter((f) => requestedSources.includes(f))
  if (staleSources.length === 0) return { redispatched: [] }

  const ts = nowCompactTimestamp()
  for (const sourceFamily of staleSources) {
    await archiveExistingArtifacts(runDir, featureId, sourceFamily, ts)
    const request = buildPhase1Request(sourceFamily, featureId, runDir, run, task)
    const outputFile = join(runDir, getSourceFamilyArtifactPaths(sourceFamily, featureId)[0])
    // No try/catch — under orchestrator dispatch this throws OrchestratorSpawnSignal
    // (relayed by refine.mjs's main guard as SPAWN_MANIFEST); control returns here only
    // after --resume, at which point reconcileRequestedSources above will have already
    // seen the fresh artifact on the NEXT invocation.
    await dispatchFn(`refine-evidence-${sourceFamily}-${featureId}`, getNormalizedTaskText(request), outputFile, { phaseId: 'refine', agentName: agentNameForSourceFamily(sourceFamily) })
  }
  return { redispatched: staleSources }
}
