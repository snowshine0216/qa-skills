// The pending marker of `run.sh file` (security L10): handoff/jira/<slug>.attempt.json { at, approval, action, key? },
// written right before the one Jira write (the evidence comment, or the create). A crash after that write but before
// the result file leaves the marker without a newer result; the next attempt under the same approval then stops
// (UNSETTLED_ATTEMPT, a failed result naming what to check) instead of commenting or filing twice. The owner checks
// Jira and approves again, which retries. A result at or after the marker settles it.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { writeJsonAtomic } from '../runstate/runFolder.mjs'

export const pendingPath = (caseId) => join('handoff', 'jira', `${slug(caseId)}.attempt.json`)

const newer = (a, b) => a != null && b != null && String(a) > String(b)

/** Pure: does the marker stand (no approval after it, no result at or after it)? */
export const unsettledAttempt = ({ marker, approval, result }) => {
  if (!marker?.at) return false
  if (approval && newer(approval.approvedAt, marker.at)) return false
  return !(result?.at != null && String(result.at) >= String(marker.at))
}

/** Pure: what the owner checks before approving again. */
export const unsettledReason = (marker, { project, tcId }) => {
  const what = marker.action === 'comment' && marker.key
    ? `may have commented on ${marker.key} and left no result: check ${marker.key} for the evidence comment`
    : `may have created a ticket in ${project} and left no result: search ${project} for ${tcId} (label ai-discovered)`
  return `an earlier attempt (${marker.at}) ${what}, then approve again to retry`
}

/** The marker of the case in this run, or null (missing or unreadable). */
export const readPending = async (runDir, caseId) => {
  try {
    const value = JSON.parse(await readFile(join(runDir, pendingPath(caseId)), 'utf8'))
    return value && typeof value === 'object' ? value : null
  } catch {
    return null
  }
}

export const writePending = (runDir, caseId, marker) => writeJsonAtomic(join(runDir, pendingPath(caseId)), marker)
