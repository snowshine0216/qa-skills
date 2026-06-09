/**
 * Pure helper: validate and normalize started_at / completed_at timestamps.
 *
 * If either timestamp is truthy but unparseable (Invalid Date), pass the values
 * through unchanged and set timing_anomaly: true so downstream can detect the
 * bad record.
 * If both timestamps are present and startedAt > completedAt (inversion):
 *   - Use priorStartedAt as started_at when it is a valid timestamp <= completedAt.
 *   - Otherwise clamp started_at to completedAt (zero-duration span).
 *   - Sets timing_anomaly: true.
 * If timestamps are in order (or either is null), pass values through unchanged
 * and set timing_anomaly: false.
 *
 * @param {{ startedAt: string|null, completedAt: string|null, priorStartedAt?: string|null }} opts
 * @returns {{ started_at: string|null, completed_at: string|null, timing_anomaly: boolean }}
 */
export function normalizeTiming({ startedAt, completedAt, priorStartedAt }) {
  if (!startedAt || !completedAt) {
    return { started_at: startedAt ?? null, completed_at: completedAt ?? null, timing_anomaly: false }
  }

  const startDate = new Date(startedAt)
  const endDate = new Date(completedAt)
  if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
    return { started_at: startedAt, completed_at: completedAt, timing_anomaly: true }
  }

  if (startDate <= endDate) {
    return { started_at: startedAt, completed_at: completedAt, timing_anomaly: false }
  }

  const resolvedStart = resolveStartedAt(priorStartedAt, endDate, completedAt)
  return { started_at: resolvedStart, completed_at: completedAt, timing_anomaly: true }
}

/** Returns priorStartedAt if it is a valid timestamp <= endDate; otherwise returns completedAt. */
function resolveStartedAt(priorStartedAt, endDate, completedAt) {
  if (!priorStartedAt) return completedAt
  const priorDate = new Date(priorStartedAt)
  if (isNaN(priorDate.getTime())) return completedAt
  return priorDate <= endDate ? priorStartedAt : completedAt
}
