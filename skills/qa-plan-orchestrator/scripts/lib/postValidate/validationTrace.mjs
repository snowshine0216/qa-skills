// The gate half of the run trace: one record per validator, plus the run.json
// round entry.
//
// Split from validationRunner.mjs so the runner keeps its single job (run every
// check, write the eval record, halt on failure) and so the reporting path has
// its own contract: it never throws. A validator gate that could break
// post-validation would be worse than the silence it replaces.
import { nowIso } from '../../../../../lib/json-io.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { buildGateRecord } from '../../../../../lib/run-trace/events.mjs'
import { resolveTraceAttempt } from '../workflowState/phaseLifecycle.mjs'
import { buildValidationEntry, recordValidationHistory } from '../workflowState/validationHistory.mjs'

/**
 * Record one post-validation round: a `gate` trace record per validator, and one
 * `validation_history` entry per ROUND (not per validator) in run.json.
 *
 * Both are written to disk here rather than onto the phase's state object,
 * because runValidations THROWS on the failure path — the rounds most worth
 * analysing are exactly the ones that never reach the phase's own saveState.
 */
export async function recordValidationOutcome(runDir, phaseId, validators = []) {
  const list = Array.isArray(validators) ? validators : []
  try {
    const attempt = await resolveTraceAttempt(runDir, phaseId)
    const timestamp = nowIso()
    for (const validator of list) {
      await appendTrace(runDir, buildGateRecord({
        stage: phaseId,
        attempt,
        timestamp,
        gate: validator?.name,
        verdict: validator?.ok ? 'pass' : 'fail',
        violations: validator?.failures,
      }))
    }
    await recordValidationHistory(runDir, buildValidationEntry({ phaseId, attempt, validators: list, timestamp }))
  } catch (error) {
    // Same prefix and same stream as lib/run-trace/writer.mjs's own WARN, so a
    // lost gate record reads identically to a lost trace write in the phase log.
    console.log(`WARN [run-trace] ${runDir}: gate record for ${phaseId} not written (${error.message})`)
  }
}
