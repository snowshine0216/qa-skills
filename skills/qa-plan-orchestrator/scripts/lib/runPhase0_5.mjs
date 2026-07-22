// Phase 0.5 — UX evidence preflight gate (spec §1). Deterministic script step.
// Runs only when --figma-url was supplied. Browser access is agent-driven and
// tiered (ADR 0026: reuse the operator's logged-in Chrome via the claude-in-chrome
// MCP → else a headed manual-login browser), documented in
// references/ux-evidence-preflight.md; this edge dispatches that probe, then
// applies the pure decision from uxPreflight.mjs. Never silently degrades.
import { loadState, saveState } from './workflowState/runStateIO.mjs'
import { decidePreflight, stampProvisional } from './uxEvidence/uxPreflight.mjs'
import { probeUxAccess } from './uxEvidence/uxAccessProbe.mjs'
import { renderUxPreflightHalt } from './uxEvidence/uxPreflightHalt.mjs'

const GATE = 'phase_0_5_ux_preflight'

export async function runPhase0_5(featureId, runDir) {
  const state = await loadState(featureId, runDir)
  const { task } = state
  const figmaUrl = String(task.seed_figma_url || '').trim()

  if (!figmaUrl) {
    task.current_phase = GATE
    await saveState(state)
    console.log('PHASE_0_5_SKIPPED: no --figma-url')
    return
  }

  const allowProvisional = process.env.FQPO_ALLOW_PROVISIONAL_UX === 'true'
  // probeUxAccess resolves every browser-side failure to a { probe: null, failure }
  // value already logged at the source — no outer .catch() here; one used to sit here
  // doing a second, silent, no-log discard. The ONE thing it does throw is
  // OrchestratorSpawnSignal (the probe subagent dispatch), which must propagate to
  // runPhase.mjs's main guard to be relayed as SPAWN_MANIFEST — catching it here would
  // strand the run with no agent ever dispatched.
  const { probe, failure } = await probeUxAccess(figmaUrl, runDir, featureId)
  const decision = decidePreflight({ figmaUrl, probe, allowProvisional })

  if (decision.action === 'halt') {
    console.log(renderUxPreflightHalt({ phaseId: 'phase0_5', figmaUrl, probe, failure }))
    process.exit(3)
  }
  if (decision.action === 'provisional') {
    state.task = stampProvisional(task, new Date().toISOString())
    state.task.current_phase = GATE
    await saveState(state)
    console.log('PHASE_0_5_PROVISIONAL: figma evidence pending (--allow-provisional-ux)')
    return
  }
  task.current_phase = GATE
  await saveState(state)
  console.log('PHASE_0_5_COMPLETE: figma session authenticated')
}
