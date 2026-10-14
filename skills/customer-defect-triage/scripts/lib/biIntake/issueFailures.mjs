// Per-issue failure policy for BI intake (see references/bi-intake.md).
//
// A bad issue is isolated: it is reported by key, keeps its previous record
// marked stale, and stays tracked so the next hour retries it. Some failures
// still fail the whole hour (fatal classes, too many isolated transport
// failures, a failure with no key, every candidate failing).

/** Alert once a key has failed this many hours in a row. */
export const BI_ISSUE_ALERT_AFTER_HOURS = 3
/** While it keeps failing, re-alert a key at most this often. */
export const BI_ISSUE_REALERT_MS = 24 * 60 * 60 * 1000
/** More isolated transport failures than this many keys fails the hour. */
export const BI_TRANSPORT_FAILURE_MAX_KEYS = 3
/** More isolated transport failures than this share of keys fails the hour. */
export const BI_TRANSPORT_FAILURE_MAX_RATIO = 0.2

export const INGEST_FAILED = 'bi_issue_ingest_failed'
export const TRANSPORT_FAILED = 'bi_issue_transport_failed'
export const INCOMPLETE = 'bi_issue_ingest_incomplete'

export function hourFailure(message, issueFailures) {
  const error = new Error(message)
  error.issueFailures = issueFailures
  return error
}

/** Pure: throw when isolated transport failures exceed the hour's budget. */
export function assertTransportBudget(failures, keyCount) {
  if (failures.length === 0) return
  // A single failure never trips the ratio, so small batches (1-4 keys) stay partial.
  const ratio = failures.length / Math.max(keyCount, 1)
  if (failures.length > BI_TRANSPORT_FAILURE_MAX_KEYS
    || (failures.length >= 2 && ratio > BI_TRANSPORT_FAILURE_MAX_RATIO)) {
    throw hourFailure(`BI hydration failed for ${failures.length} of ${keyCount} keys (limit ${BI_TRANSPORT_FAILURE_MAX_KEYS} keys or ${BI_TRANSPORT_FAILURE_MAX_RATIO * 100}%): ${failures.map((f) => f.issueKey).join(', ')}`, failures)
  }
}

/** Pure: carry the streak (firstFailedAt, consecutiveHours) from the previous hour. */
export function withStreaks(failures, previousFailures = [], now) {
  const prior = new Map(previousFailures.map((failure) => [failure.issueKey, failure]))
  return failures.map((failure) => {
    const before = prior.get(failure.issueKey)
    return { ...failure, firstFailedAt: before?.firstFailedAt ?? now,
      consecutiveHours: (before?.consecutiveHours ?? 0) + 1 }
  })
}

/**
 * Pure: the failures due a health alert this hour. A key is due from hour
 * BI_ISSUE_ALERT_AFTER_HOURS of its streak until an alert is recorded for it,
 * then again BI_ISSUE_REALERT_MS after that alert.
 */
export const alertsDue = (failures, alertedAt = {}, now) => failures
  .filter((failure) => failure.consecutiveHours >= BI_ISSUE_ALERT_AFTER_HOURS)
  .filter((failure) => !alertedAt[failure.issueKey]
    || Date.parse(now) - Date.parse(alertedAt[failure.issueKey]) >= BI_ISSUE_REALERT_MS)

/** Pure: the previous record for a failed key, marked stale since its first failure. */
export function staleRecord(previous, failure, now) {
  const record = previous?.records?.find((r) => r.issueKey === failure.issueKey)
  if (!record) return null
  const staleSince = record.staleSince ?? now
  return { ...record, stale: true, staleSince, row: { ...record.row, stale: true, staleSince } }
}
