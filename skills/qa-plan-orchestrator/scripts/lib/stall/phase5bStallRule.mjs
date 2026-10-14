import { clearStall, recordFailedAttempt } from './stallRule.mjs'
import { stallQuestion } from './stallQuestions.mjs'
import { failingCheckpointIds } from './checkpointFailures.mjs'
import { isBlockingCheckpoint, residualAdvanceTransition } from './phase5bResiduals.mjs'

// Stall rule (#958) + residual rule (#961): a review round that returns to 5b
// with the same failing checkpoint set as the previous round stops iterating.
// A non-blocking set is published as residual findings (advance); a set with a
// blocking (coverage/layering) checkpoint is a Stall halt. A changed set keeps
// iterating under the existing cap. Returns the transition to apply.
export async function applyPhase5bStallRule({ runDir, transition, checkpointAuditContent }) {
  if (transition.action !== 'self_loop') {
    await clearStall({ runDir, phaseId: 'phase5b' })
    return transition
  }
  const ids = failingCheckpointIds(checkpointAuditContent)
  const reasonCode = 'PHASE5B_CHECKPOINTS_RECURRING'
  const stall = await recordFailedAttempt({
    runDir, phaseId: 'phase5b', reasonCode, ids,
    question: stallQuestion({ phaseId: 'phase5b', reasonCode }),
  })
  if (!stall) return transition
  if (ids.some(isBlockingCheckpoint)) throw stall
  await clearStall({ runDir, phaseId: 'phase5b' })
  return residualAdvanceTransition(stall.stall.ids)
}
