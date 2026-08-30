export function normalizeAttempt(attempt) {
  const value = Number(attempt || 1)
  return Number.isFinite(value) && value > 0 ? value : 1
}

export function keyOf(stage, attempt) {
  return `${stage}::${normalizeAttempt(attempt)}`
}

function normalizeEvents(events = []) {
  return Array.isArray(events) ? events.filter((event) => event && event.stage) : []
}

export function buildOpenEvent({ stage, attempt = 1, timestamp }) {
  return { kind: 'start', stage, attempt: normalizeAttempt(attempt), timestamp, lifecycle: 'open' }
}

export function buildCloseEvent({ stage, attempt = 1, timestamp }) {
  return { kind: 'end', stage, attempt: normalizeAttempt(attempt), timestamp, lifecycle: 'close' }
}

export function buildFailEvent({ stage, attempt = 1, timestamp, error = '' }) {
  return {
    kind: 'end',
    stage,
    attempt: normalizeAttempt(attempt),
    timestamp,
    lifecycle: 'fail',
    status: 'error',
    error,
  }
}

export function buildSkippedEvent({ stage, attempt = 1, timestamp }) {
  return {
    kind: 'end',
    stage,
    attempt: normalizeAttempt(attempt),
    timestamp,
    lifecycle: 'skip',
    status: 'skipped',
  }
}

export function isAttemptOpen(events = [], stage, attempt = 1) {
  const target = keyOf(stage, attempt)
  let open = false
  for (const event of normalizeEvents(events)) {
    if (keyOf(event.stage, event.attempt) !== target) continue
    if (event.kind === 'start') open = true
    if (event.kind === 'end') open = false
  }
  return open
}

export function findOpenAttempt(events = [], stage) {
  const openAttempts = new Set()
  for (const event of normalizeEvents(events)) {
    if (event.stage !== stage) continue
    const attempt = normalizeAttempt(event.attempt)
    if (event.kind === 'start') openAttempts.add(attempt)
    if (event.kind === 'end') openAttempts.delete(attempt)
  }
  return [...openAttempts].sort((left, right) => right - left)[0] || null
}

export function shouldRecordOpen(events = [], stage, attempt = 1) {
  return !isAttemptOpen(events, stage, attempt)
}

export function shouldRecordClose(events = [], stage, attempt = 1) {
  return isAttemptOpen(events, stage, attempt)
}

export function shouldSkipStageRow(stage = {}) {
  return stage.status === 'skipped' || stage.lifecycle === 'skip'
}

function isFailLifecycle(record = {}) {
  return record.lifecycle === 'fail'
}

export function applyStartEvent(existing, event) {
  if (isFailLifecycle(existing)) {
    return { stage: existing.stage, attempt: existing.attempt, started_at: event.timestamp }
  }
  const earlier = !existing.started_at || event.timestamp < existing.started_at
  return earlier ? { ...existing, started_at: event.timestamp } : existing
}

export function applyEndEvent(existing, event) {
  const alreadyClosed = Boolean(existing.ended_at) && !isFailLifecycle(existing)
  if (alreadyClosed) return existing

  if (isFailLifecycle(event)) {
    return {
      ...existing,
      ended_at: event.timestamp,
      lifecycle: 'fail',
      status: event.status || 'error',
      error: event.error,
    }
  }

  return {
    stage: existing.stage,
    attempt: existing.attempt,
    started_at: existing.started_at,
    ended_at: event.timestamp,
    ...(event.lifecycle ? { lifecycle: event.lifecycle } : {}),
  }
}
