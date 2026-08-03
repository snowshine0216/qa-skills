// Phase 0.5 — UX evidence preflight gate (spec §1). Deterministic script step.
// Runs only when --figma-url was supplied. Browser access is agent-driven and
// tiered (ADR 0026: reuse the operator's logged-in Chrome via the claude-in-chrome
// MCP → else a headed manual-login browser), documented in
// references/ux-evidence-preflight.md; this edge dispatches that probe, then
// applies the pure decision from uxPreflight.mjs. Never silently degrades.
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { loadState, saveState } from './workflowState/runStateIO.mjs'
import { decidePreflight, isCarriedForwardUxEvidence, stampProvisional } from './uxEvidence/uxPreflight.mjs'
import { probeUxAccess } from './uxEvidence/uxAccessProbe.mjs'
import { validateLocalFrameEvidence } from './uxEvidence/localFrameEvidence.mjs'
import { renderUxPreflightHalt } from './uxEvidence/uxPreflightHalt.mjs'
import { recordStep } from './trace/stepTrace.mjs'
import { clearPhaseHalt, persistPhaseHalt } from './workflowState/phaseHaltPersistence.mjs'

const GATE = 'phase_0_5_ux_preflight'
const EVIDENCE_STEP = 'ux_evidence_carried_forward'
const LOCAL_EVIDENCE_STEP = 'ux_evidence_provided_local'

/**
 * I/O: the two signals isCarriedForwardUxEvidence weighs. A missing metadata file
 * reads as 0 bytes rather than an error — its absence IS the answer here, and the
 * number it produces is recorded in the traced step below, never swallowed.
 */
async function readCarriedForwardUxEvidence({ runDir, featureId, run }) {
  const familiesReused = run?.evidence_reuse?.families_reused ?? []
  const metadataPath = join(runDir, 'context', `figma_metadata_${featureId}.md`)
  const metadataBytes = await stat(metadataPath).then((s) => s.size, () => 0)
  return { familiesReused, metadataBytes }
}

/**
 * The carried-forward branch. Records a traced step so the pass is VISIBLE in
 * run_report.json — a gate that stops firing must not do so silently, or the
 * next reader cannot tell "evidence was reused" from "the gate was never wired".
 */
async function completeOnCarriedForwardEvidence({ state, runDir, uxEvidence }) {
  const sourceRunId = state.run?.evidence_reuse?.source_run_id || 'a previous run'
  const reason = `evidence_carried_forward: figma reused from ${sourceRunId}` +
    ` (${uxEvidence.metadataBytes} bytes of figma metadata on disk); live figma access not required`
  state.task.current_phase = GATE
  clearPhaseHalt({ phaseId: 'phase0_5', state })
  await saveState(state)
  await recordStep(runDir, { phaseId: 'phase0_5', name: EVIDENCE_STEP, status: 'ok', reason })
  console.log(`PHASE_0_5_COMPLETE: ${reason}`)
}

export async function runPhase0_5(featureId, runDir) {
  const state = await loadState(featureId, runDir)
  const { task, run } = state
  const figmaUrl = String(task.seed_figma_url || '').trim()

  const localEvidence = await validateLocalFrameEvidence({ featureId, runDir })
  if (localEvidence.manifest && !localEvidence.valid) {
    throw new Error(`invalid provided local Figma evidence: ${localEvidence.reason}`)
  }
  if (localEvidence.valid) {
    task.current_phase = GATE
    task.provisional = (Array.isArray(task.provisional) ? task.provisional : [])
      .filter((entry) => entry?.kind !== 'figma-pending')
    clearPhaseHalt({ phaseId: 'phase0_5', state })
    await saveState(state)
    await recordStep(runDir, {
      phaseId: 'phase0_5', name: LOCAL_EVIDENCE_STEP, status: 'ok', reason: localEvidence.reason,
    })
    console.log(`PHASE_0_5_COMPLETE: ${localEvidence.reason}`)
    return
  }

  if (!figmaUrl) {
    task.current_phase = GATE
    clearPhaseHalt({ phaseId: 'phase0_5', state })
    await saveState(state)
    console.log('PHASE_0_5_SKIPPED: no --figma-url')
    return
  }

  // Short-circuit BEFORE probeUxAccess: the probe dispatches a subagent and
  // throws OrchestratorSpawnSignal to do it, so a run whose figma evidence was
  // already carried forward would otherwise still stop for a dispatch it does
  // not need. decidePreflight encodes the same rule for callers that already
  // hold a probe; both read the one exported predicate.
  const uxEvidence = await readCarriedForwardUxEvidence({ runDir, featureId, run })
  if (isCarriedForwardUxEvidence(uxEvidence)) {
    await completeOnCarriedForwardEvidence({ state, runDir, uxEvidence })
    return
  }

  await runLivePreflight({ featureId, runDir, state, figmaUrl, uxEvidence })
}

async function runLivePreflight({ featureId, runDir, state, figmaUrl, uxEvidence }) {
  const { task } = state
  const allowProvisional = process.env.FQPO_ALLOW_PROVISIONAL_UX === 'true'
  // probeUxAccess resolves every browser-side failure to a { probe: null, failure }
  // value already logged at the source — no outer .catch() here; one used to sit here
  // doing a second, silent, no-log discard. The ONE thing it does throw is
  // OrchestratorSpawnSignal (the probe subagent dispatch), which must propagate to
  // runPhase.mjs's main guard to be relayed as SPAWN_MANIFEST — catching it here would
  // strand the run with no agent ever dispatched.
  const { probe, failure } = await probeUxAccess(figmaUrl, runDir, featureId)
  const decision = decidePreflight({ figmaUrl, probe, allowProvisional, uxEvidence })

  if (decision.action === 'halt') {
    const haltText = renderUxPreflightHalt({ phaseId: 'phase0_5', figmaUrl, probe, failure })
    const error = new Error(haltText)
    await persistPhaseHalt({
      featureId, runDir, phaseId: 'phase0_5', state, error,
      blockingIssues: [failure || 'Figma design is not authenticated'],
      feedback: haltText,
    })
    console.log(haltText)
    process.exit(3)
  }
  if (decision.action === 'provisional') {
    state.task = stampProvisional(task, new Date().toISOString())
    state.task.current_phase = GATE
    clearPhaseHalt({ phaseId: 'phase0_5', state })
    await saveState(state)
    console.log('PHASE_0_5_PROVISIONAL: figma evidence pending (--allow-provisional-ux)')
    return
  }
  task.current_phase = GATE
  clearPhaseHalt({ phaseId: 'phase0_5', state })
  await saveState(state)
  console.log('PHASE_0_5_COMPLETE: figma session authenticated')
}
