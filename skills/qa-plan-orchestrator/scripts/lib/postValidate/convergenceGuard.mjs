// I/O half of the non-convergence guard. The rule and the halt text are pure and
// live in ./unsatisfiableLoop.mjs; this module owns the two side effects — reading
// the previous round's signature off the task, and writing this round's back.
//
// Split out of validationRunner.mjs to keep that module under the size ratchet,
// and because "did this loop converge?" is a distinct concern from "what did this
// round fail on?".
import { loadState, saveState } from '../workflowState/runStateIO.mjs'
import { failureSetSignature, isUnsatisfiableRepeat, renderUnsatisfiableLoopHalt } from './unsatisfiableLoop.mjs'

const signatureKey = (phaseId) => `${phaseId}_failure_signature`

/**
 * I/O: throw when this round reproduced the previous one exactly; otherwise
 * remember it and return.
 *
 * A round that reproduced its predecessor is not going to be fixed by archiving
 * its output and re-spawning — the gates that failed read frozen inputs the
 * reviewing subagent cannot touch. The 2026-07-27 pilot would have spent three
 * more ~250K-token rounds proving that.
 */
export async function assertValidationIsConverging({ phaseId, runDir, task, failures }) {
  const key = signatureKey(phaseId)
  if (isUnsatisfiableRepeat({ previousSignature: task?.[key] ?? null, failures })) {
    return renderUnsatisfiableLoopHalt({
      phaseId, attempt: Number(task?.[`${phaseId}_attempts`] || 0), failures,
    })
  }
  await rememberSignature({ runDir, featureId: String(task?.feature_id || '').trim(), key, failures })
  return null
}

// Best-effort: a lost signature costs one extra round, while a throw here would
// fail a run over bookkeeping.
async function rememberSignature({ runDir, featureId, key, failures }) {
  try {
    const state = await loadState(featureId, runDir)
    state.task[key] = failureSetSignature(failures)
    await saveState(state)
  } catch { /* non-fatal by design */ }
}
