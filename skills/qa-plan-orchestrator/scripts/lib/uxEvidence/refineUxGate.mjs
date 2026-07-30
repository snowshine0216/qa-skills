// The --refine step-0.5 UX-evidence gate (ADR-0016). Mirrors runPhase0_5's browser leg,
// but a pure capture-arrival recognizer runs FIRST (arrival-before-probe): an operator's
// own-Chrome capture that already landed as a context/ file satisfies the gate without any
// live browser session at all. Only on no-arrival does it fall back to probeUxAccess +
// decidePreflight (ADR 0026 swapped that probe's transport to the agent-driven tiers; the
// gate's shape is unchanged). Never silently degrades: a probe that passes but whose
// re-dispatched capture leg then fails is a halt, never a proceed.
import { readFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { nowCompactTimestamp } from '../workflowState/workflowStateDefaults.mjs'
import { probeUxAccess } from './uxAccessProbe.mjs'
import { decidePreflight } from './uxPreflight.mjs'
import { renderUxPreflightHalt } from './uxPreflightHalt.mjs'
import { recognizeCaptureArrival, hasFigmaPendingMarker, contentHasDeferredSentinel } from './captureArrivalRecognizer.mjs'
import { runSingleAgent } from '../spawnAgents.mjs'
import { UX_PROBE_AGENT_NAME } from '../spawn/agentNames.mjs'
import { buildFigmaRecapturePrompt } from '../promptDrafting/phase1RequestBuilders.mjs'
import { DEFERRED_EVIDENCE_SENTINEL } from './uxEvidenceSentinel.mjs'

// Names the expected context/ capture pattern so a misnamed capture is self-diagnosable
// (origin §10 / AC-6). Interpolates DEFERRED_EVIDENCE_SENTINEL (review Finding 2 / AC-11)
// rather than embedding the raw token as prose — uxEvidenceSentinel.mjs stays the sole
// source of truth for the literal.
const EXPECTED_CAPTURE_LINE = 'EXPECTED_CAPTURE: land a file under context/ whose basename matches /figma/i'
  + ' (e.g. figma_capture_late_<KEY>.md), or re-run the authenticated capture so'
  + ` figma_metadata_<KEY>.md is rewritten with the ${DEFERRED_EVIDENCE_SENTINEL} sentinel removed.`

// I/O: true when context/figma_metadata_<featureId>.md is absent OR still carries the
// deferred-evidence sentinel (i.e. NOT a real, sentinel-free capture). Supplies the
// recognizer's metadataStillProvisional flag and the pass-path capture-failure check.
async function figmaMetadataStillProvisional(runDir, featureId) {
  const path = join(runDir, 'context', `figma_metadata_${featureId}.md`)
  try {
    return contentHasDeferredSentinel(await readFile(path, 'utf8'))
  } catch (err) {
    if (err && err.code === 'ENOENT') return true
    throw err
  }
}

// I/O: re-dispatch the phase-1 Figma evidence leg (non-provisional capture prompt). The
// provisional figma_metadata_<featureId>.md already exists, so runSingleAgent's readiness
// check (readExistingOutputIfReady) would short-circuit dispatch and treat the stale
// provisional file as the capture — archive it OUT of context/ first (to the run-dir root,
// so it is neither re-hashed nor mis-read as arrival) to force a real dispatch. Under
// orchestrator dispatch runSingleAgent throws OrchestratorSpawnSignal (relayed by
// runRefine's main guard as SPAWN_MANIFEST); control returns here only after --resume.
async function defaultDispatchRecapture({ featureId, runDir, task, run }) {
  const figmaOutputPath = join(runDir, 'context', `figma_metadata_${featureId}.md`)
  if (await fileExists(figmaOutputPath)) {
    await rename(figmaOutputPath, join(runDir, `figma_metadata_pre-recapture_${nowCompactTimestamp()}.md`))
  }
  const prompt = buildFigmaRecapturePrompt(featureId, runDir, task, run)
  await runSingleAgent(`refine-figma-${featureId}`, prompt, figmaOutputPath, { phaseId: 'refine', runDir, agentName: UX_PROBE_AGENT_NAME })
}

// I/O (batch-7 step 3: UX gate orchestration, extracted to shrink runRefineUxGate
// under the 50-line function limit — pure structural split, no behavior change).
// The gate's `decision.action === 'pass'` branch: re-dispatch the phase-1 Figma
// leg. Under orchestrator this throws OrchestratorSpawnSignal (relayed as
// SPAWN_MANIFEST) and never returns here — deliberately NO try/catch around
// dispatchRecapture, so that throw propagates through this function and
// through runRefineUxGate unmodified (pinned by
// scripts/test/uxEvidence/refineUxGate.test.mjs's "AC-5: pass → re-dispatch
// propagates OrchestratorSpawnSignal" test). On --resume the recognizer above
// will have already seen the sentinel-free rewrite. If dispatchRecapture DOES
// return (non-orchestrator bridge) and the capture did not land (metadata
// still provisional), that is a capture failure → halt, never a proceed.
async function resolveGatePassBranch({ featureId, runDir, task, run, figmaUrl, dispatchRecapture, metadataStillProvisionalFn }) {
  await dispatchRecapture({ featureId, runDir, task, run })
  if (await metadataStillProvisionalFn(runDir, featureId)) {
    return {
      action: 'halt',
      captureArrived: false,
      haltText: renderUxPreflightHalt({
        phaseId: 'refine',
        figmaUrl,
        probe: null,
        failure: 'capture-failed: the re-dispatched Figma capture did not produce a sentinel-free figma_metadata file',
        extraLines: [EXPECTED_CAPTURE_LINE],
      }),
    }
  }
  return { action: 'proceed', captureArrived: true }
}

// Edge (I/O, injectable deps for unit tests). Returns
//   { action: 'proceed', captureArrived } | { action: 'halt', captureArrived: false, haltText }
// runRefine relays a 'halt' as console.log(haltText) + process.exit(3), and threads
// captureArrived into the commit-phase shouldClearFigmaPending call.
export async function runRefineUxGate({ featureId, runDir, task, run, prevManifest, currManifest }, deps = {}) {
  const {
    probeFn = probeUxAccess,
    decideFn = decidePreflight,
    dispatchRecapture = defaultDispatchRecapture,
    metadataStillProvisionalFn = figmaMetadataStillProvisional,
    allowProvisional = process.env.FQPO_ALLOW_PROVISIONAL_UX === 'true',
  } = deps

  // AC-2: skip entirely when there is no figma-pending marker.
  if (!hasFigmaPendingMarker(task)) return { action: 'proceed', captureArrived: false }

  // Arrival-before-probe: pure recognizer over the manifest diff (no browser).
  const metadataStillProvisional = await metadataStillProvisionalFn(runDir, featureId)
  if (recognizeCaptureArrival({ prevManifest, currManifest, featureId, metadataStillProvisional })) {
    return { action: 'proceed', captureArrived: true }
  }

  // No arrival → the phase-0.5 browser leg (same probe, phase-tagged for the manifest).
  const figmaUrl = String(task.seed_figma_url || '').trim()
  const { probe, failure } = await probeFn(figmaUrl, runDir, featureId, { phaseId: 'refine' })
  const decision = decideFn({ figmaUrl, probe, allowProvisional })

  if (decision.action === 'pass') {
    return resolveGatePassBranch({ featureId, runDir, task, run, figmaUrl, dispatchRecapture, metadataStillProvisionalFn })
  }

  if (decision.action === 'provisional' || decision.action === 'skip') {
    return { action: 'proceed', captureArrived: false }
  }

  // halt (the default no-arrival, unreachable, no-flag outcome)
  return {
    action: 'halt',
    captureArrived: false,
    haltText: renderUxPreflightHalt({ phaseId: 'refine', figmaUrl, probe, failure, extraLines: [EXPECTED_CAPTURE_LINE] }),
  }
}
