import { readFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { clearStall, recordFailedAttempt } from './stallRule.mjs'
import { stallQuestion } from './stallQuestions.mjs'
import { failingCheckpointIds } from './checkpointFailures.mjs'
import { isBlockingCheckpoint, residualAdvanceTransition } from './phase5bResiduals.mjs'

// Stall rule (#958) + residual rule (#961): a review round that returns to 5b
// with the same failing checkpoint set as the previous round stops iterating.
// The audit did not pass, so a recurring set always halts as a Stall first.
// A non-blocking set is published as residual findings (advance) only once the
// operator accepts exactly those checkpoints in RESIDUAL_ACCEPTANCE_FILE and
// re-runs; a set with a blocking (coverage/layering) checkpoint is never
// accepted. A changed set keeps iterating under the existing cap.
export const RESIDUAL_ACCEPTANCE_FILE = 'context/phase5b_residual_acceptance.json'

/** Pure: true only when `accepted` is an array of strings naming every id exactly. */
export function acceptanceCovers(accepted, ids) {
  if (!Array.isArray(accepted) || !accepted.every((entry) => typeof entry === 'string')) return false
  const names = new Set(accepted.map((entry) => entry.trim()))
  return ids.length > 0 && ids.every((id) => names.has(id))
}

async function operatorAccepted(runDir, ids) {
  try {
    return acceptanceCovers(JSON.parse(await readFile(join(runDir, RESIDUAL_ACCEPTANCE_FILE), 'utf8'))?.accepted_checkpoints, ids)
  } catch { return false }
}

// An acceptance answers ONE stall: archive it once used so it cannot release a later recurring set.
const archiveAcceptance = (runDir) => rename(join(runDir, RESIDUAL_ACCEPTANCE_FILE),
  join(runDir, `${RESIDUAL_ACCEPTANCE_FILE.replace(/\.json$/, '')}.used-${Date.now()}.json`))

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
  if (ids.some(isBlockingCheckpoint) || !(await operatorAccepted(runDir, stall.stall.ids))) throw stall
  await archiveAcceptance(runDir)
  await clearStall({ runDir, phaseId: 'phase5b' })
  return residualAdvanceTransition(stall.stall.ids)
}
