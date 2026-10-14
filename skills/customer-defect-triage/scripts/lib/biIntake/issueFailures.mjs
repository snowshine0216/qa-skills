// Per-issue failure policy for BI intake (see references/bi-intake.md).
//
// A bad issue is isolated: it is reported by key, keeps its previous record
// marked stale, and stays tracked so the next hour retries it. Some failures
// still fail the whole hour (fatal classes, too many isolated transport
// failures, a failure with no key, every candidate failing).

/** Alert once a key has failed this many hours in a row (and every N hours after). */
export const BI_ISSUE_ALERT_AFTER_HOURS = 3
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
  if (failures.length > BI_TRANSPORT_FAILURE_MAX_KEYS || failures.length / Math.max(keyCount, 1) > BI_TRANSPORT_FAILURE_MAX_RATIO) {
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

/** Pure: the failures that are due a health alert this hour. */
export const alertsDue = (failures) => failures
  .filter((failure) => failure.consecutiveHours >= BI_ISSUE_ALERT_AFTER_HOURS
    && failure.consecutiveHours % BI_ISSUE_ALERT_AFTER_HOURS === 0)

/** Pure: the previous record for a failed key, marked stale since its first failure. */
export function staleRecord(previous, failure, now) {
  const record = previous?.records?.find((r) => r.issueKey === failure.issueKey)
  if (!record) return null
  const staleSince = record.staleSince ?? now
  return { ...record, stale: true, staleSince, row: { ...record.row, stale: true, staleSince } }
}
