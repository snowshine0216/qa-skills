// Phase-4.5 short-circuit gate (batch-6). Extracted out of runPhase4_5.mjs's
// own body — the two "nothing to do here" paths (already past the gate; the
// XF-audit lane switched off) that must return BEFORE draft resolution,
// reservoir retrieval, or auditor dispatch ever run.
import { isPhasePast } from '../workflowState/phaseOrder.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'
import { isXfAuditEnabled, isXfAuditDisabledByCli } from './xfAuditEnv.mjs'

/**
 * Returns true when the caller should return immediately (the gate handled
 * everything itself, including any state save + completion marker); false
 * when phase4_5 should actually run.
 *
 * `log` defaults to console.log — injectable for tests, identical to
 * production when omitted.
 */
export async function shortCircuitXfAudit({ task, state, PHASE_GATE, env = process.env, log = console.log }) {
  const rerunRequested = String(task.return_to_phase || '').trim().toLowerCase() === 'phase4_5'

  if (isPhasePast(task.current_phase, PHASE_GATE) && !rerunRequested) {
    log('PHASE_ALREADY_COMPLETE: phase4_5')
    return true
  }

  // Composite gate: env-flag OR CLI-disabled → short-circuit no-op for XF work.
  // AC-ENV-5 contract (pinned by runPhase4_5.disabled.test.mjs):
  //   * NO XF artifacts (xf_audit.json, xf_audit_summary.json, xf_injections.md)
  //   * NO LLM dispatch
  //   * NO cost-tracker entry (cost_events.jsonl)
  //   * NO draft mutation
  //   YES state.task.current_phase advances to phase_4_5_xf_audit, and state.json
  //   is rewritten — required so the phase pipeline progresses on subsequent phases.
  //   State persistence is pipeline machinery, not an "XF side effect".
  if (!isXfAuditEnabled(env) || isXfAuditDisabledByCli(env)) {
    log(`[phase4.5] disabled (FQPO_XF_AUDIT_ENABLED=${env.FQPO_XF_AUDIT_ENABLED ?? '<unset>'}); skipping`)
    task.current_phase = PHASE_GATE
    task.phase4_5_material_outputs_written = false
    await saveState(state)
    log('PHASE_4_5_COMPLETE')
    return true
  }

  return false
}
