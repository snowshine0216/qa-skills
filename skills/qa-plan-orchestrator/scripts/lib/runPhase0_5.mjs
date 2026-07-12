// Phase 0.5 — UX evidence preflight gate (spec §1). Deterministic script step,
// no agent. Runs only when --figma-url was supplied. Reuse-first browser access
// (Tier 1 claude-in-chrome MCP → Tier 2 playwright-cli CDP) is documented in
// references/ux-evidence-preflight.md; this edge attempts capture, then applies
// the pure decision from uxPreflight.mjs. Never silently degrades.
import { loadState, saveState } from './workflowState.mjs'
import { decidePreflight, stampProvisional } from './uxPreflight.mjs'
import { captureFigmaProbe } from './figmaCapture.mjs'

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
  // captureFigmaProbe never rejects (every internal failure resolves to a
  // { probe: null, failure } value already logged at the source) — no outer
  // .catch() needed here; one used to sit here doing a second, silent,
  // no-log discard on top of figmaCapture's own (formerly log-less) catches.
  const { probe, failure } = await captureFigmaProbe(figmaUrl, runDir)
  const decision = decidePreflight({ figmaUrl, probe, allowProvisional })

  if (decision.action === 'halt') {
    console.log(haltBlock(figmaUrl, probe, failure))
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

// The REASON line must distinguish a genuine login wall (the probe DID reach a Figma
// page but it showed unauthenticated markers) from a capture failure (the probe never
// reached a page at all — CDP unreachable, playwright-cli missing, a bad/unparseable
// response, ...). Collapsing both to "a login wall was detected" (the pre-fix
// behavior) sent the operator toward re-login forever on failures no amount of
// logging in would fix.
function describeHaltReason(probe, failure) {
  if (probe) {
    return 'a connected/CDP-attached Chrome reached the design but it showed unauthenticated markers (a login wall).'
  }
  if (failure) {
    return `the design was never reached — ${failure}. Neither a connected authenticated Chrome`
      + ' (claude-in-chrome MCP) nor a CDP-attached login (playwright-cli) could be verified.'
  }
  return 'neither a connected authenticated Chrome (claude-in-chrome MCP) nor a CDP-attached'
    + ' login (playwright-cli) reached the design; a login wall was detected.'
}

function haltBlock(figmaUrl, probe, failure) {
  return [
    'HALT_UX_PREFLIGHT',
    'PHASE: phase0_5',
    `FIGMA_URL: ${figmaUrl}`,
    `REASON: ${describeHaltReason(probe, failure)}`,
    'NEXT_ACTION: log into Figma in a reused/CDP Chrome (see',
    '  skills/qa-plan-orchestrator/references/ux-evidence-preflight.md), then re-run with --resume;',
    '  OR re-run with --allow-provisional-ux to finalize a PROVISIONAL plan.',
  ].join('\n')
}
