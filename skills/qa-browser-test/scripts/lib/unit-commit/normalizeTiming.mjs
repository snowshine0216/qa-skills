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
 * @param {{ startedAt: string|null, completedAt: string|null, priorStartedAt?: string|null,
 *   admittedCompletedAt?: string|null, objectStartAt?: string|null, objectEndAt?: string|null }} opts
 * @returns {{ started_at: string|null, completed_at: string|null, timing_anomaly: boolean }}
 */
const parsed = (value) => {
  const milliseconds = Date.parse(String(value ?? ''))
  return Number.isFinite(milliseconds) ? milliseconds : null
}

const validSpan = (start, end, { positive = false } = {}) => {
  const startMs = parsed(start)
  const endMs = parsed(end)
  return startMs !== null && endMs !== null && (positive ? startMs < endMs : startMs <= endMs)
}

const outcome = ({ start, end, source, anomaly = false, detail = null }) => ({
  started_at: start ?? null,
  completed_at: end ?? null,
  timing_source: source,
  timing_anomaly: anomaly,
  timing_anomaly_detail: detail,
})

function bookedAfterStart(startedAt, objectStartAt) {
  const startMs = parsed(startedAt)
  const objectStartMs = parsed(objectStartAt)
  return startMs !== null && objectStartMs !== null && objectStartMs > startMs
}

function invertedVsObjectEvents({ startedAt, completedAt, objectStartAt, objectEndAt }) {
  const startMs = parsed(startedAt)
  const endMs = parsed(completedAt)
  const eventStart = parsed(objectStartAt)
  const eventEnd = parsed(objectEndAt)
  if ([startMs, endMs, eventStart, eventEnd].some((value) => value === null)) return false
  return (startMs <= endMs) !== (eventStart <= eventEnd)
}

function labelKnownObjectClocks({
  startedAt, completedAt, admittedCompletedAt, objectStartAt, objectEndAt,
}) {
  if (bookedAfterStart(startedAt, objectStartAt)) {
    return outcome({ start: startedAt, end: completedAt, source: 'dispatch_booked_after_start' })
  }
  const admitStamped = admittedCompletedAt != null && completedAt === admittedCompletedAt
  const inverted = invertedVsObjectEvents({ startedAt, completedAt, objectStartAt, objectEndAt })
  if (admitStamped || inverted) {
    return outcome({ start: startedAt, end: completedAt, source: 'orchestrator_admit' })
  }
  return null
}

function executorProblem(startedAt, completedAt) {
  if (!startedAt || !completedAt) {
    return { missing: true, invalid: false, detail: 'executor timestamps are missing; used the orchestrator dispatch/commit envelope' }
  }
  const invalid = parsed(startedAt) === null || parsed(completedAt) === null
  return {
    missing: false,
    invalid,
    detail: invalid
      ? 'executor timestamps are unparseable; used the orchestrator dispatch/commit envelope'
      : 'executor timestamps are inverted; used the orchestrator dispatch/commit envelope',
  }
}

const MISSING_EXECUTOR_CLOCKS = 'contract_violation_missing_executor_clocks'

function missingExecutorClockViolation(startedAt, completedAt) {
  const problem = executorProblem(startedAt, completedAt)
  return problem.missing || problem.invalid ? MISSING_EXECUTOR_CLOCKS : null
}

function withMissingClockContract(startedAt, completedAt, result) {
  return { ...result, timing_contract_violation: missingExecutorClockViolation(startedAt, completedAt) }
}

function resolveNormalizedTiming({
  startedAt, completedAt, priorStartedAt, orchestratorStartedAt, orchestratorCompletedAt,
  admittedCompletedAt = null, objectStartAt = null, objectEndAt = null,
}) {
  const known = labelKnownObjectClocks({ startedAt, completedAt, admittedCompletedAt, objectStartAt, objectEndAt })
  if (known) return known
  if (validSpan(startedAt, completedAt)) {
    return outcome({ start: startedAt, end: completedAt, source: 'executor_span' })
  }

  const problem = executorProblem(startedAt, completedAt)

  if (validSpan(orchestratorStartedAt, orchestratorCompletedAt, { positive: true })) {
    return outcome({
      start: orchestratorStartedAt, end: orchestratorCompletedAt,
      source: 'orchestrator_envelope', anomaly: true, detail: problem.detail,
    })
  }

  const resumeEnd = validSpan(priorStartedAt, completedAt, { positive: true })
    ? completedAt
    : orchestratorCompletedAt
  if (validSpan(priorStartedAt, resumeEnd, { positive: true })) {
    return outcome({
      start: priorStartedAt, end: resumeEnd,
      source: 'prior_attempt_resume', anomaly: true,
      detail: 'current dispatch start is unavailable; used the prior attempt start and current commit end',
    })
  }

  if (problem.missing) {
    return outcome({ start: startedAt, end: completedAt, source: 'unavailable' })
  }
  if (problem.invalid) {
    return outcome({
      start: startedAt, end: completedAt, source: 'invalid_executor_span', anomaly: true,
      detail: 'executor timestamps are unparseable and no valid fallback envelope exists',
    })
  }

  const endDate = new Date(completedAt)
  const resolvedStart = resolveStartedAt(priorStartedAt, endDate, completedAt)
  return outcome({
    start: resolvedStart, end: completedAt,
    source: resolvedStart === priorStartedAt ? 'prior_attempt_resume' : 'clamped_anomaly',
    anomaly: true,
    detail: 'executor timestamps are inverted and no valid orchestrator envelope exists',
  })
}

export function normalizeTiming(opts) {
  return withMissingClockContract(opts.startedAt, opts.completedAt, resolveNormalizedTiming(opts))
}

/** Returns priorStartedAt if it is a valid timestamp <= endDate; otherwise returns completedAt. */
function resolveStartedAt(priorStartedAt, endDate, completedAt) {
  if (!priorStartedAt) return completedAt
  const priorDate = new Date(priorStartedAt)
  if (isNaN(priorDate.getTime())) return completedAt
  return priorDate <= endDate ? priorStartedAt : completedAt
}
