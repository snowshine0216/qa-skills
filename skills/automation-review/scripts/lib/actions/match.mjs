// Which approvals, outcomes and attempt results speak for a case (SPEC-actions F3 "Facts"), pure.
// Approvals and outcomes match by caseKey, so a later run that carries the same open call shows the
// same ticket / PR and does not ask again. An approval covers calls of the same profile and TC whose
// review dates lie within the open-call window (OPEN_CALL_MAX_DAYS) before this run's; an outcome
// counts when it was observed within that window before this run (or any time after it).
import { parseRunId, runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { OPEN_CALL_MAX_DAYS } from '../outcomes/openCalls.mjs'
import { daysBetween } from '../rules/dates.mjs'

const callOf = (caseId) => {
  const runId = typeof caseId === 'string' ? runIdOfCaseId(caseId) : null
  const run = runId ? parseRunId(runId) : null
  return run ? { profile: run.profile, reviewDate: run.reviewDate, caseKey: caseId.slice(runId.length + 1) } : null
}

const inWindow = (date, reviewDate) => {
  const days = daysBetween(date, reviewDate)
  return days !== null && days <= OPEN_CALL_MAX_DAYS
}

const byText = (key) => (a, b) => String(a[key]).localeCompare(String(b[key]))

const coversCase = (own) => (a) => {
  const call = callOf(a?.caseId)
  return call !== null && call.profile === own.profile && call.caseKey === own.caseKey && inWindow(call.reviewDate, own.reviewDate)
}

/** The latest Approval { for: kind } covering the case, or null. */
export const latestApproval = (approvals, kase, kind) => {
  const own = callOf(kase.caseId)
  if (own === null) return null
  return approvals.filter((a) => a?.for === kind).filter(coversCase(own)).toSorted(byText('approvedAt')).at(-1) ?? null
}

/** The latest outcome of `event` on the case's TC within the window, or null. */
export const latestOutcome = (outcomes, kase, event) => {
  const own = callOf(kase.caseId)
  if (own === null) return null
  const counts = (o) => o?.event === event && o.caseKey === kase.caseKey && inWindow(String(o.observedAt).slice(0, 10), own.reviewDate)
  return outcomes.filter(counts).toSorted(byText('observedAt')).at(-1) ?? null
}

/**
 * An attempt result that is the last word: no approval newer than it. A result without a time (an
 * unreadable file, or one without `at`) is older than every approval, so approving again retries.
 */
export const resultSince = (result, approval) => {
  if (!result) return false
  if (approval === null) return true
  return result.at != null && String(result.at) >= String(approval.approvedAt)
}
