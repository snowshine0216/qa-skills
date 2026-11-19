// Which caseIds `approve` accepts for a run (SPEC-handoff "approve"; Checkpoint D 7):
//   - a caseId of the run itself (every target);
//   - for --for hand-action only, also an open POSSIBLE PROD call of an earlier run of the same
//     profile (outcomes/openCallsIo loadOpenCalls: ≤ 30 days, not settled), the calls `hand` on this
//     run may check as the representative's siblings. Its cases (for --cluster) come from its own run.
import { parseRunId, runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { runFolderOf } from '../hand/inputs.mjs'
import { loadOpenCalls } from '../outcomes/openCallsIo.mjs'

/** Pure, before the lock: 'run' | 'earlier' (to check as an open call) | null (refused). */
export const caseScope = (caseId, run, kind) => {
  const callRun = runIdOfCaseId(caseId)
  if (callRun === run.runId) return 'run'
  const sameProfile = callRun !== null && parseRunId(callRun)?.profile === run.profile
  return kind === 'hand-action' && sameProfile ? 'earlier' : null
}

const isOpenProdCall = (caseId) => (c) => c.origin === 'areview' && c.class === 'POSSIBLE PROD' && c.id === caseId

/**
 * The folder whose cases the approval reads, or a refusal body for an earlier caseId that is not open.
 * @returns {Promise<{ casesDir } | { error }>}
 */
export const casesDirFor = async ({ scope, caseId, runDir, run, dataRoot, profile }) => {
  if (scope === 'run') return { casesDir: runDir }
  const open = await loadOpenCalls({ dataRoot, profile, runId: run.runId })
  if (open.calls.some(isOpenProdCall(caseId))) return { casesDir: runFolderOf(runDir, caseId) }
  return { error: { exitCode: 1, error: 'NOT_AN_OPEN_CALL', message: `${caseId} is not an open POSSIBLE PROD call of profile ${run.profile} (≤ 30 days, not settled): hand-action approvals take this run's cases or such a call` } }
}
