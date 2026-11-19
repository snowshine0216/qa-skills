// Which hand-action approvals cover a hand check (SPEC-hand-check "Approvals", Checkpoint D), pure.
// An `Approval` with for: hand-action covers the check when it names the representative's caseId,
// or a call of the same TC (caseKey) of the same profile reviewed within the open-call window
// (0–30 days before the hand date): the owner may approve an earlier open call that this run
// checks as the representative's sibling, or approve before the TC failed again.
import { parseRunId, runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { OPEN_CALL_MAX_DAYS } from '../outcomes/openCalls.mjs'
import { daysBetween } from '../rules/dates.mjs'

const callOf = (caseId) => {
  const runId = typeof caseId === 'string' ? runIdOfCaseId(caseId) : null
  const parsed = runId ? parseRunId(runId) : null
  return parsed ? { profile: parsed.profile, reviewDate: parsed.reviewDate, caseKey: caseId.slice(runId.length + 1) } : null
}

const inWindow = (from, to) => {
  const days = daysBetween(from, to)
  return days !== null && days >= 0 && days <= OPEN_CALL_MAX_DAYS
}

const coversCall = (group, when) => (approvedCaseId) => {
  if (approvedCaseId === group.caseId) return true
  const call = callOf(approvedCaseId)
  const own = callOf(group.caseId)
  return Boolean(call && own) && call.profile === own.profile && call.caseKey === own.caseKey && inWindow(call.reviewDate, when)
}

/**
 * @param {object[]} approvals approvals.jsonl records
 * @param {{ caseId }} group the hand check (select.mjs)
 * @param {string} when the hand date (YYYY-MM-DD)
 */
export const handActionApproved = (approvals, group, when) =>
  approvals.some((a) => a.for === 'hand-action' && coversCall(group, when)(a.caseId))
